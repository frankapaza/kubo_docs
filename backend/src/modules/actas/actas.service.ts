import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Acta } from './entities/acta.entity';
import { ActaSignature } from './entities/acta-signature.entity';
import { UpdateActaDto } from './dto/update-acta.dto';
import { ActaTemplateService } from './services/acta-template.service';
import { PdfRendererService } from './services/pdf-renderer.service';
import { ActaAnnexesService } from './services/acta-annexes.service';
import { MeetingNotesService } from '../meetings/meeting-notes.service';
import { MeetingsService } from '../meetings/meetings.service';
import { ParticipantsService } from '../participants/participants.service';
import { AgendaService } from '../agenda/agenda.service';
import { TranscriptionsService } from '../transcriptions/transcriptions.service';
import { ProjectsService } from '../projects/projects.service';
import { LLMService } from '../ai/llm.service';
import { BacklogResult } from '../ai/llm.types';
import { IStorageService, STORAGE_SERVICE } from '../audio/interfaces/storage.interface';
import { IntegrationsService } from '../integrations/integrations.service';
import { JiraService, JiraExportResult } from '../integrations/jira.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { AudioRetentionService } from '../audio/services/audio-retention.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { ExpedienteService, DeliverableView } from '../projects/expediente/expediente.service';
import { approvedVersion, nextWorkingVersion, nomenclature } from '../projects/expediente/deliverable-catalog';
import { ActaHistoryRow } from './services/pdf-renderer.service';
import { isSignatureComplete } from './services/acta-signatures.service';

/** Cómo se lleva el acta al expediente: acta de inicio (la del catálogo) o un acta de reunión nueva. */
export type ActaExpedienteTarget = 'AUTO' | 'ACT_INI' | 'ACT_REU';

const METHOD_LABEL: Record<string, string> = {
  USER: 'con su usuario',
  IN_PERSON: 'en pantalla',
  EMAIL: 'por correo',
  BOTH: 'en pantalla y por correo',
  REMOTE: 'a distancia',
};

@Injectable()
export class ActasService {
  constructor(
    @InjectRepository(Acta) private readonly repo: Repository<Acta>,
    @InjectRepository(ActaSignature)
    private readonly signatures: Repository<ActaSignature>,
    private readonly template: ActaTemplateService,
    private readonly pdf: PdfRendererService,
    private readonly meetings: MeetingsService,
    private readonly participants: ParticipantsService,
    private readonly agenda: AgendaService,
    private readonly transcriptions: TranscriptionsService,
    private readonly projects: ProjectsService,
    private readonly llm: LLMService,
    private readonly integrations: IntegrationsService,
    private readonly jira: JiraService,
    private readonly workspace: WorkspaceService,
    private readonly audioRetention: AudioRetentionService,
    @Inject(STORAGE_SERVICE) private readonly storage: IStorageService,
    private readonly annexes: ActaAnnexesService,
    private readonly meetingNotes: MeetingNotesService,
    private readonly expediente: ExpedienteService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async findByIdOrFail(id: number): Promise<Acta> {
    const a = await this.repo.findOne({ where: { id } });
    if (!a) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Acta no encontrada' });
    return a;
  }

  findByMeeting(meetingId: number): Promise<Acta | null> {
    return this.repo.findOne({ where: { meetingId } });
  }

  async generateFromMeeting(meetingId: number, useAI = true): Promise<Acta> {
    const existing = await this.repo.findOne({ where: { meetingId } });
    if (existing && existing.status !== 'DRAFT') {
      throw new BadRequestException({
        code: 'CONFLICT',
        message: `El acta ya está en estado ${existing.status}`,
      });
    }

    const meeting = await this.meetings.findByIdOrFail(meetingId);
    const [participants, agenda, transcription] = await Promise.all([
      this.participants.listByMeeting(meetingId),
      this.agenda.listByMeeting(meetingId),
      this.transcriptions.findByMeeting(meetingId),
    ]);

    let body: string;
    let contentJson: Record<string, unknown> | null = null;

    if (useAI && transcription?.contentText) {
      const project = await this.projects.findById(Number(meeting.projectId));
      const draft = await this.llm.generateActaDraft({
        projectName: project.name,
        meetingTitle: meeting.title,
        meetingType: meeting.meetingType ?? 'GENERIC',
        scheduledAt: meeting.scheduledAt.toISOString(),
        location: meeting.location,
        participants: participants.map((p) => ({
          fullName: p.fullName,
          role: p.role,
          attended: !!p.attended,
        })),
        agenda: agenda.map((a) => ({ title: a.title, description: a.description ?? null })),
        transcription: transcription.contentText,
        notes: (await this.meetingNotes.list(meetingId)).map((n) => ({ offsetSec: n.offsetSec, kind: n.kind, text: n.text })),
      });
      body = this.template.renderFromAI({ meeting, participants, draft });
      contentJson = draft as unknown as Record<string, unknown>;
    } else {
      body = this.template.render({
        meeting,
        participants,
        agenda,
        transcriptionText: transcription?.contentText ?? null,
      });
    }

    const acta =
      existing ??
      this.repo.create({
        meetingId,
        status: 'DRAFT',
        contentMarkdown: body,
        contentJson,
        generatedFromTranscription: transcription ? 1 : 0,
      });

    acta.contentMarkdown = body;
    acta.contentJson = contentJson;
    acta.generatedFromTranscription = transcription ? 1 : 0;
    const saved = await this.repo.save(acta);
    await this.meetings.setStatus(meetingId, 'ACTA_DRAFT');
    return saved;
  }

  async regenerateFromAI(actaId: number): Promise<Acta> {
    const acta = await this.findByIdOrFail(actaId);
    if (acta.status === 'APPROVED' || acta.status === 'EXPORTED') {
      throw new BadRequestException({
        code: 'CONFLICT',
        message: 'No se puede regenerar un acta aprobada',
      });
    }
    const meeting = await this.meetings.findByIdOrFail(Number(acta.meetingId));
    const [participants, agenda, transcription, project] = await Promise.all([
      this.participants.listByMeeting(Number(acta.meetingId)),
      this.agenda.listByMeeting(Number(acta.meetingId)),
      this.transcriptions.findByMeeting(Number(acta.meetingId)),
      this.projects.findById(Number(meeting.projectId)),
    ]);
    if (!transcription?.contentText) {
      throw new BadRequestException({
        code: 'BAD_REQUEST',
        message: 'No hay transcripción disponible para regenerar',
      });
    }
    const draft = await this.llm.generateActaDraft({
      projectName: project.name,
      meetingTitle: meeting.title,
      meetingType: meeting.meetingType ?? 'GENERIC',
      scheduledAt: meeting.scheduledAt.toISOString(),
      location: meeting.location,
      participants: participants.map((p) => ({
        fullName: p.fullName,
        role: p.role,
        attended: !!p.attended,
      })),
      agenda: agenda.map((a) => ({ title: a.title, description: a.description ?? null })),
      transcription: transcription.contentText,
      notes: (await this.meetingNotes.list(Number(acta.meetingId))).map((n) => ({ offsetSec: n.offsetSec, kind: n.kind, text: n.text })),
    });
    acta.contentMarkdown = this.template.renderFromAI({ meeting, participants, draft });
    acta.contentJson = draft as unknown as Record<string, unknown>;
    acta.version += 1;
    return this.repo.save(acta);
  }

  async generateBacklog(id: number): Promise<BacklogResult> {
    const acta = await this.findByIdOrFail(id);
    if (!acta.contentMarkdown?.trim()) {
      throw new BadRequestException({
        code: 'BAD_REQUEST',
        message: 'El acta no tiene contenido para generar el backlog',
      });
    }

    const systemPrompt = [
      'Eres un experto Product Owner y Scrum Master.',
      'A partir del acta de reunión que recibirás, extrae y genera un product backlog estructurado.',
      'Tu respuesta debe ser ÚNICAMENTE un JSON válido con esta estructura EXACTA:',
      '{',
      '  "epics": [',
      '    {',
      '      "title": "nombre de la épica",',
      '      "description": "descripción breve de la épica",',
      '      "stories": [',
      '        {',
      '          "title": "Como [rol] quiero [acción] para [beneficio]",',
      '          "description": "contexto técnico adicional si aplica, sino vacío",',
      '          "acceptanceCriteria": ["Criterio verificable 1", "Criterio verificable 2"],',
      '          "priority": "Alta|Media|Baja",',
      '          "storyPoints": 3,',
      '          "assignee": "nombre del responsable o null",',
      '          "tasks": [',
      '            { "title": "Tarea técnica concreta", "assignee": "nombre o null" }',
      '          ]',
      '        }',
      '      ]',
      '    }',
      '  ]',
      '}',
      'Reglas estrictas:',
      '- Las historias DEBEN seguir el formato: "Como [rol] quiero [acción] para [beneficio]"',
      '- acceptanceCriteria debe tener al menos 2 criterios concretos y verificables',
      '- storyPoints debe ser Fibonacci: 1, 2, 3, 5, 8, 13. Usa null si no hay suficiente información',
      '- assignee toma el nombre del responsable mencionado en el acta, o null',
      '- Extrae SOLO lo que está en el acta, no inventes funcionalidades',
      '- Agrupa las historias en épicas temáticas coherentes',
      '- No incluyas ningún texto fuera del JSON, sin markdown alrededor',
    ].join('\n');

    const raw = await this.llm.chat(systemPrompt, [
      { role: 'user', content: `ACTA:\n\n${acta.contentMarkdown}` },
    ]);

    const trimmed = raw.trim().replace(/^```json\s*/i, '').replace(/```\s*$/, '');
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new BadGatewayException({
        code: 'LLM_ERROR',
        message: 'El proveedor de IA devolvió un JSON inválido al generar el backlog',
      });
    }

    const p = (parsed ?? {}) as Partial<BacklogResult>;
    return {
      epics: Array.isArray(p.epics)
        ? p.epics.map((e) => ({
            title: String(e?.title ?? ''),
            description: String(e?.description ?? ''),
            stories: Array.isArray(e?.stories)
              ? e.stories.map((s) => ({
                  title: String(s?.title ?? ''),
                  description: String(s?.description ?? ''),
                  acceptanceCriteria: Array.isArray(s?.acceptanceCriteria)
                    ? s.acceptanceCriteria.map(String)
                    : [],
                  priority: (['Alta', 'Media', 'Baja'] as const).includes(s?.priority as never)
                    ? (s.priority as 'Alta' | 'Media' | 'Baja')
                    : 'Media',
                  storyPoints: typeof s?.storyPoints === 'number' ? s.storyPoints : null,
                  assignee: typeof s?.assignee === 'string' ? s.assignee : null,
                  tasks: Array.isArray(s?.tasks)
                    ? s.tasks.map((t) => ({
                        title: String(t?.title ?? ''),
                        assignee: typeof t?.assignee === 'string' ? t.assignee : null,
                      }))
                    : [],
                }))
              : [],
          }))
        : [],
    };
  }

  async exportToJira(
    actaId: number,
    integrationId: number,
    projectKey: string,
    backlog: BacklogResult,
  ): Promise<JiraExportResult> {
    await this.findByIdOrFail(actaId);
    const integration = await this.integrations.findByIdOrFail(integrationId);
    const auth = this.integrations.getJiraAuth(integration);
    return this.jira.exportBacklog(auth, projectKey, backlog);
  }

  async update(id: number, dto: UpdateActaDto): Promise<Acta> {
    const acta = await this.findByIdOrFail(id);
    if (acta.status === 'APPROVED' || acta.status === 'EXPORTED') {
      throw new BadRequestException({
        code: 'CONFLICT',
        message: 'No se puede editar un acta aprobada',
      });
    }
    if (dto.contentMarkdown !== undefined) acta.contentMarkdown = dto.contentMarkdown;
    acta.version += 1;
    return this.repo.save(acta);
  }

  async submitReview(id: number): Promise<Acta> {
    const acta = await this.findByIdOrFail(id);
    if (acta.status !== 'DRAFT') {
      throw new BadRequestException({ code: 'CONFLICT', message: 'Solo se puede enviar a revisión un DRAFT' });
    }
    acta.status = 'IN_REVIEW';
    return this.repo.save(acta);
  }

  async approve(id: number, user: AuthUser): Promise<Acta> {
    const acta = await this.findByIdOrFail(id);
    if (!['DRAFT', 'IN_REVIEW'].includes(acta.status)) {
      throw new BadRequestException({ code: 'CONFLICT', message: 'Estado inválido para aprobar' });
    }
    if (!['ADMIN', 'PRODUCT_OWNER', 'SCRUM_MASTER'].includes(user.role)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Solo ADMIN, Product Owner o Scrum Master pueden aprobar',
      });
    }

    acta.status = 'APPROVED';
    acta.approvedBy = user.id;
    acta.approvedAt = new Date();
    await this.repo.save(acta);
    await this.meetings.setStatus(acta.meetingId, 'ACTA_APPROVED');

    const buffer = await this.renderPdfBuffer(acta);
    const key = `actas/${acta.meetingId}/acta_${acta.id}_v${acta.version}.pdf`;
    await this.storage.save(buffer, key, 'application/pdf');
    acta.exportedPdfKey = key;
    acta.status = 'EXPORTED';
    const saved = await this.repo.save(acta);

    // Hook: política DELETE_AFTER_APPROVAL borra el audio tras aprobar.
    try {
      await this.audioRetention.onActaApproved(Number(acta.meetingId));
    } catch {
      // no rompemos el aprobar si falla la retención
    }

    return saved;
  }

  async getPdfBuffer(id: number): Promise<Buffer> {
    const acta = await this.findByIdOrFail(id);
    return this.renderPdfBuffer(acta);
  }

  /**
   * Lleva un acta aprobada al expediente del proyecto: crea o usa el
   * entregable (acta de inicio o acta de reunión), sube el PDF con su
   * nomenclatura y lo deja aprobado; si todas las firmas están completas,
   * firmado. Llevarla otra vez sube una versión nueva al mismo entregable.
   */
  async sendToExpediente(
    id: number,
    user: AuthUser,
    target: ActaExpedienteTarget = 'AUTO',
  ): Promise<{ deliverable: DeliverableView; nomenclature: string }> {
    if (!['ADMIN', 'PRODUCT_OWNER', 'SCRUM_MASTER'].includes(user.role)) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Solo ADMIN, Product Owner o Scrum Master pueden llevar actas al expediente.' });
    }
    const acta = await this.findByIdOrFail(id);
    if (!['APPROVED', 'EXPORTED'].includes(acta.status)) {
      throw new BadRequestException({ code: 'CONFLICT', message: 'Aprueba el acta antes de llevarla al expediente.' });
    }
    const meeting = await this.meetings.findByIdOrFail(Number(acta.meetingId));
    const project = await this.projects.findByIdForUser(Number(meeting.projectId), user);
    if (!project.workType) {
      throw new BadRequestException({
        code: 'CONFLICT',
        message: 'El proyecto todavía no tiene expediente: elige su tipo de trabajo en Proyectos → Expediente.',
      });
    }

    // El entregable: el ya vinculado, el acta de inicio pendiente o una acta de reunión nueva.
    let deliverable: DeliverableView | null = null;
    if (acta.deliverableId) {
      deliverable = (await this.expediente.get(project)).deliverables.find((d) => d.id === Number(acta.deliverableId)) ?? null;
    }
    if (!deliverable) {
      const exp = await this.expediente.get(project);
      const ini = exp.deliverables.find((d) => d.type === 'ACT-INI' && d.fromCatalog);
      const looksLikeKickoff = /\b(inicio|kick.?off|arranque|lanzamiento)\b/i.test(meeting.title);
      const useIni =
        target === 'ACT_INI' || (target === 'AUTO' && looksLikeKickoff && ini && ['PENDIENTE', 'BORRADOR'].includes(ini.status));
      if (useIni) {
        if (!ini) throw new BadRequestException({ code: 'CONFLICT', message: 'El expediente no tiene acta de inicio.' });
        if (ini.status === 'NO_APLICA') {
          throw new BadRequestException({ code: 'CONFLICT', message: 'El acta de inicio está marcada como «no aplica» en el expediente.' });
        }
        deliverable = ini;
      } else {
        deliverable = await this.expediente.add(project, 'ACT-REU', `Acta de reunión · ${meeting.title}`.slice(0, 180));
      }
    }

    // El PDF lleva la versión que quedará al aprobar (p. ej. V1.0).
    const m = /^(\d+)\.(\d+)$/.exec(deliverable.version ?? '');
    const current = m ? { major: Number(m[1]), minor: Number(m[2]) } : { major: 0, minor: 0 };
    const finalVersion = approvedVersion(nextWorkingVersion(current));
    const label = nomenclature(project.code, deliverable.correlative, deliverable.type, finalVersion);
    const buffer = await this.renderPdfBuffer(acta, label);

    const did = deliverable.id;
    await this.expediente.upload(
      project,
      did,
      { buffer, filename: `${label}.pdf`, note: `Acta de la reunión «${meeting.title}» (Kubo Platform)` },
      user.id,
    );
    await this.expediente.submit(project, did, 'Revisada y aprobada en Kubo Platform como acta de reunión', user.id);
    let view = await this.expediente.approve(project, did, `Acta aprobada en la reunión «${meeting.title}»`, user.id);
    const sigs = await this.signatures.find({ where: { actaId: acta.id } });
    if (sigs.length > 0 && sigs.every((s) => isSignatureComplete(s))) {
      view = await this.expediente.sign(project, did, null, `Firmada por ${sigs.length} participante(s) en Kubo Platform`, user.id);
    }
    acta.deliverableId = did;
    await this.repo.save(acta);
    return { deliverable: view, nomenclature: label };
  }

  /** El historial del acta para su PDF: elaborado, aprobado y firmado. */
  private async actaHistory(acta: Acta, sigs: ActaSignature[]): Promise<ActaHistoryRow[]> {
    const rows: ActaHistoryRow[] = [
      {
        action: 'Elaborado',
        actor: acta.generatedFromTranscription ? 'Asistente IA de Kubo Platform' : 'Equipo Kubo',
        date: acta.createdAt,
        detail: acta.generatedFromTranscription ? 'Borrador a partir de la grabación y las notas' : 'Borrador del acta',
      },
    ];
    if (acta.approvedAt) {
      const approver = acta.approvedBy ? await this.users.findOne({ where: { id: acta.approvedBy } }).catch(() => null) : null;
      rows.push({ action: 'Aprobado', actor: approver?.fullName ?? '—', date: acta.approvedAt, detail: `Versión ${acta.version} del acta` });
    }
    const done = sigs.filter((s) => isSignatureComplete(s));
    for (const s of done) {
      rows.push({
        action: 'Firmado',
        actor: s.signerName,
        date: s.emailConfirmedAt ?? s.signedAt,
        detail: `Firma ${METHOD_LABEL[s.method] ?? ''}`.trim(),
      });
    }
    return rows;
  }

  private async renderPdfBuffer(acta: Acta, nomenclatureLabel?: string): Promise<Buffer> {
    const meeting = await this.meetings.findByIdOrFail(Number(acta.meetingId));
    const [project, sigs, emisor, emisorLogoBuffer] = await Promise.all([
      this.projects.findById(Number(meeting.projectId)).catch(() => null),
      // Con el trazo (columna fuera de los listados) para dibujarlo en el PDF.
      this.signatures
        .createQueryBuilder('s')
        .addSelect('s.signaturePng')
        .where('s.acta_id = :id', { id: acta.id })
        .orderBy('s.signed_at', 'ASC')
        .getMany(),
      this.workspace.get().catch(() => null),
      this.workspace.getLogoBuffer().catch(() => null),
    ]);
    return this.pdf.renderWith({
      acta,
      nomenclature: nomenclatureLabel ?? null,
      history: await this.actaHistory(acta, sigs),
      meetingTitle: meeting.title,
      projectName: project?.name ?? null,
      signatures: sigs,
      annexes: await this.annexes.withImages(Number(acta.id)),
      emisor,
      emisorLogoBuffer,
    });
  }
}
