import { BadRequestException, ConflictException, GoneException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'crypto';
import { IsNull, Repository } from 'typeorm';

import { formatPeruDateTime } from '../../../common/peru-date-time';
import { emailButton, escapeEmailHtml } from '../../email/email-layout';
import { EmailService } from '../../email/email.service';
import { Project } from '../entities/project.entity';
import { nomenclature } from './deliverable-catalog';
import { PdfSignature, SIGNABLE_TYPES, sameVersion, signaturesForPdf } from './deliverable-signatures.domain';
import { DeliverableSignature } from './entities/deliverable-signature.entity';
import { ProjectDeliverable } from './entities/project-deliverable.entity';
import { ExpedienteService } from './expediente.service';
import { isDecodablePng } from './image-check';

/** Un trazo de firma pesa unas decenas de KB; más que esto no es una firma. */
export const MAX_SIGNATURE_BYTES = 300 * 1024;
export const REMOTE_SIGN_DAYS = 7;
const PNG_MAGIC = '89504e470d0a1a0a';

const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

export function decodeSignaturePng(dataUrl: unknown): Buffer {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? '').trim());
  const buf = m ? Buffer.from(m[1], 'base64') : Buffer.alloc(0);
  if (!buf.length || buf.subarray(0, 8).toString('hex') !== PNG_MAGIC || !isDecodablePng(buf)) {
    throw new BadRequestException({ code: 'BAD_INPUT', message: 'Falta el trazo de la firma.' });
  }
  if (buf.length > MAX_SIGNATURE_BYTES) {
    throw new BadRequestException({ code: 'BAD_INPUT', message: 'El trazo de la firma es demasiado grande.' });
  }
  return buf;
}

export interface SignatureView {
  id: number;
  signerName: string;
  signerRole: string | null;
  signerDocument: string | null;
  signerEmail: string | null;
  method: 'IN_PERSON' | 'REMOTE';
  status: 'FIRMADA' | 'PENDIENTE' | 'VENCIDA';
  version: string;
  signedAt: Date | null;
  expiresAt: Date | null;
}

/**
 * Firmas del acta de capacitación y del acta de aprobación de prototipos:
 * presencial (trazo en el iPad) o a distancia (enlace de un solo uso por
 * correo). Se firma la versión aprobada; una versión nueva pide firmar otra vez.
 */
@Injectable()
export class DeliverableSignaturesService {
  constructor(
    @InjectRepository(DeliverableSignature) private readonly repo: Repository<DeliverableSignature>,
    @InjectRepository(ProjectDeliverable) private readonly deliverables: Repository<ProjectDeliverable>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    private readonly expediente: ExpedienteService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
  ) {}

  async list(project: Project, deliverableId: number) {
    const d = await this.expediente.deliverableOf(project, deliverableId);
    const rows = await this.repo.find({ where: { deliverableId: d.id }, order: { id: 'ASC' } });
    const now = Date.now();
    return {
      signable: SIGNABLE_TYPES.includes(d.type),
      canSign: SIGNABLE_TYPES.includes(d.type) && d.status === 'APROBADO',
      status: d.status,
      version: `${d.versionMajor}.${d.versionMinor}`,
      signatures: rows
        .filter((r) => sameVersion(r, d))
        .map((r) => this.view(r, now)),
    };
  }

  async signInPerson(
    project: Project,
    deliverableId: number,
    input: { signerName?: string; signerRole?: string; signerDocument?: string; signaturePng?: string },
    actorUserId: number,
  ) {
    const d = await this.signable(project, deliverableId);
    const name = text(input.signerName, 180);
    if (!name) throw new BadRequestException({ code: 'BAD_INPUT', message: 'Falta el nombre de quien firma.' });
    const png = decodeSignaturePng(input.signaturePng);
    const signedAt = new Date();
    await this.repo.save(
      this.repo.create({
        deliverableId: d.id,
        versionMajor: d.versionMajor,
        versionMinor: d.versionMinor,
        signerName: name,
        signerRole: text(input.signerRole, 120) || null,
        signerDocument: text(input.signerDocument, 40) || null,
        signerEmail: null,
        method: 'IN_PERSON',
        signaturePng: png,
        signatureHash: this.hash(d, name, png, signedAt),
        tokenHash: null,
        tokenExpiresAt: null,
        signedAt,
        ipAddress: null,
        createdBy: actorUserId,
      }),
    );
    return this.list(project, deliverableId);
  }

  async requestRemote(
    project: Project,
    deliverableId: number,
    input: { signerName?: string; signerRole?: string; signerEmail?: string },
    actorUserId: number,
  ) {
    const d = await this.signable(project, deliverableId);
    const name = text(input.signerName, 180);
    const email = text(input.signerEmail, 180).toLowerCase();
    if (!name) throw new BadRequestException({ code: 'BAD_INPUT', message: 'Falta el nombre de quien firma.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException({ code: 'BAD_INPUT', message: 'El correo no es válido.' });
    const token = randomBytes(32).toString('base64url');
    const expires = new Date(Date.now() + REMOTE_SIGN_DAYS * 86_400_000);
    const saved = await this.repo.save(
      this.repo.create({
        deliverableId: d.id,
        versionMajor: d.versionMajor,
        versionMinor: d.versionMinor,
        signerName: name,
        signerRole: text(input.signerRole, 120) || null,
        signerDocument: null,
        signerEmail: email,
        method: 'REMOTE',
        signaturePng: null,
        signatureHash: null,
        tokenHash: sha256(token),
        tokenExpiresAt: expires,
        signedAt: null,
        ipAddress: null,
        createdBy: actorUserId,
      }),
    );
    try {
      await this.sendRequest(project, d, name, email, token, expires);
    } catch (e) {
      // Sin correo no queda una firma pendiente de un enlace que nadie recibió.
      await this.repo.delete({ id: saved.id });
      throw e;
    }
    return this.list(project, deliverableId);
  }

  async cancel(project: Project, deliverableId: number, signatureId: number) {
    const d = await this.expediente.deliverableOf(project, deliverableId);
    const row = await this.repo.findOne({ where: { id: signatureId, deliverableId: d.id } });
    if (!row) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Firma no encontrada.' });
    if (row.signedAt) throw new ConflictException({ code: 'INVALID_STATE', message: 'Una firma ya registrada no se borra.' });
    await this.repo.delete({ id: row.id });
    return this.list(project, deliverableId);
  }

  // ------------------------------------------------------------ enlace público

  async previewByToken(token: string) {
    const { row, d, project } = await this.byToken(token);
    return {
      signerName: row.signerName,
      signerRole: row.signerRole,
      deliverable: d.name,
      nomenclature: nomenclature(project.code, Number(d.correlative), d.type, { major: d.versionMajor, minor: d.versionMinor }),
      projectName: project.name,
      expiresAt: row.tokenExpiresAt,
    };
  }

  async pdfByToken(token: string) {
    const { d, project } = await this.byToken(token);
    return this.expediente.renderDocumentPdf(project, Number(d.id), { forExternalSigner: true });
  }

  async signByToken(token: string, input: { signaturePng?: string; signerDocument?: string }, ip: string | null) {
    const { row, d } = await this.byToken(token);
    const png = decodeSignaturePng(input.signaturePng);
    const signedAt = new Date();
    // Solo si el enlace sigue sin usar: dos envíos a la vez no firman dos veces.
    const res = await this.repo.update(
      { id: row.id, signedAt: IsNull(), versionMajor: d.versionMajor, versionMinor: d.versionMinor },
      {
        signaturePng: png,
        signerDocument: text(input.signerDocument, 40) || null,
        signatureHash: this.hash(d, row.signerName, png, signedAt),
        signedAt,
        ipAddress: ip ? ip.slice(0, 64) : null,
        tokenHash: null,
      },
    );
    if (!res.affected) throw new GoneException({ code: 'GONE', message: 'Este enlace ya se usó.' });
    return { ok: true, signerName: row.signerName, signedAt };
  }

  /** Firmas registradas de la versión vigente, con su trazo, para el PDF. */
  forPdf(deliverable: ProjectDeliverable): Promise<PdfSignature[]> {
    return signaturesForPdf(this.repo, deliverable);
  }

  // ------------------------------------------------------------ apoyo

  private async signable(project: Project, deliverableId: number): Promise<ProjectDeliverable> {
    const d = await this.expediente.deliverableOf(project, deliverableId);
    if (!SIGNABLE_TYPES.includes(d.type)) {
      throw new BadRequestException({ code: 'BAD_INPUT', message: 'Solo el acta de capacitación y el acta de aprobación de prototipos se firman aquí.' });
    }
    if (d.status !== 'APROBADO') {
      throw new ConflictException({ code: 'INVALID_STATE', message: 'Las firmas se recogen cuando el documento está aprobado.' });
    }
    await this.assertOnlineDocument(project, Number(d.id));
    return d;
  }

  /** Se firma el documento redactado en la plataforma (el que lleva el PDF), no un archivo subido después. */
  private async assertOnlineDocument(project: Project, deliverableId: number) {
    const doc = await this.expediente.loadDocument(project, deliverableId);
    if (!doc.sections || doc.deliverable.current !== 'DOCUMENT') {
      throw new ConflictException({
        code: 'INVALID_STATE',
        message: 'Las firmas se registran sobre el documento redactado en la plataforma; lo vigente es un archivo subido. Redáctalo en el editor o márcalo firmado con el archivo.',
      });
    }
  }

  private async byToken(token: string) {
    const t = String(token ?? '');
    const row = t.length >= 20 ? await this.repo.findOne({ where: { tokenHash: sha256(t) } }) : null;
    if (!row || row.signedAt) throw new NotFoundException({ code: 'NOT_FOUND', message: 'El enlace no es válido o ya se usó.' });
    if (row.tokenExpiresAt && row.tokenExpiresAt.getTime() < Date.now()) {
      throw new GoneException({ code: 'GONE', message: 'El enlace venció. Pida a Kubo que le envíe uno nuevo.' });
    }
    const d = await this.deliverables.findOne({ where: { id: row.deliverableId } });
    if (!d || !sameVersion(row, d) || d.status !== 'APROBADO') {
      throw new GoneException({ code: 'GONE', message: 'El documento cambió desde que se envió el enlace. Pida a Kubo que le envíe uno nuevo.' });
    }
    const project = await this.projects.findOne({ where: { id: d.projectId } });
    if (!project) throw new NotFoundException({ code: 'NOT_FOUND', message: 'El enlace no es válido o ya se usó.' });
    try {
      await this.assertOnlineDocument(project, Number(d.id));
    } catch {
      throw new GoneException({ code: 'GONE', message: 'El documento cambió desde que se envió el enlace. Pida a Kubo que le envíe uno nuevo.' });
    }
    return { row, d, project };
  }

  private hash(d: ProjectDeliverable, name: string, png: Buffer, at: Date) {
    return sha256([d.id, `${d.versionMajor}.${d.versionMinor}`, name, sha256(png), at.toISOString()].join('|'));
  }

  private view(r: DeliverableSignature, now: number): SignatureView {
    const expired = !r.signedAt && !!r.tokenExpiresAt && r.tokenExpiresAt.getTime() < now;
    return {
      id: Number(r.id),
      signerName: r.signerName,
      signerRole: r.signerRole,
      signerDocument: r.signerDocument,
      signerEmail: r.signerEmail,
      method: r.method,
      status: r.signedAt ? 'FIRMADA' : expired ? 'VENCIDA' : 'PENDIENTE',
      version: `${r.versionMajor}.${r.versionMinor}`,
      signedAt: r.signedAt,
      expiresAt: r.tokenExpiresAt,
    };
  }

  private async sendRequest(project: Project, d: ProjectDeliverable, name: string, to: string, token: string, expires: Date) {
    const base = ((this.config.get<string>('FRONTEND_URL') || '').trim() || 'http://localhost:5173').replace(/\/+$/, '');
    const link = `${base}/firmar-entregable/${token}`;
    const vence = formatPeruDateTime(expires);
    await this.email.send({
      to,
      subject: `Solicitud de firma: ${d.name}`,
      text:
        `Estimado(a) ${name}:\n\nLe solicitamos revisar y firmar el documento «${d.name}» del proyecto ${project.name}:\n${link}\n\n` +
        `El enlace es válido hasta el ${vence} (hora de Lima) y solo se puede usar una vez.\n\nSaludos cordiales,\nEquipo Kubo`,
      html:
        `<p style="margin:0 0 12px">Estimado(a) <strong>${escapeEmailHtml(name)}</strong>:</p>` +
        `<p style="margin:0 0 6px">Le solicitamos revisar y <strong>firmar</strong> el documento <strong>«${escapeEmailHtml(d.name)}»</strong> del proyecto ${escapeEmailHtml(project.name)}. Puede firmar con el dedo, el mouse o un lápiz digital desde su dispositivo.</p>` +
        emailButton(link, 'Revisar y firmar el documento') +
        `<p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#7a8794">Si el botón no funciona, copie este enlace en su navegador:<br/><span style="color:#053777;word-break:break-all">${escapeEmailHtml(link)}</span></p>` +
        `<p style="margin:0;font-size:12px;color:#7a8794">El enlace es válido hasta el ${escapeEmailHtml(vence)} (hora de Lima) y solo se puede usar una vez.</p>` +
        `<p style="margin:16px 0 0">Saludos cordiales,<br/><strong>Equipo Kubo</strong></p>`,
    });
  }
}
