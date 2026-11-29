import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { In, Not, Repository } from 'typeorm';

import { IStorageService, STORAGE_SERVICE } from '../audio/interfaces/storage.interface';
import { sanitizeFilename, toHeaderFilename } from '../ticket-messages/ticket-attachments.service';
import { Ticket, isInternalTicketOrigin } from '../tickets/entities/ticket.entity';
import { DOC_EXTENSIONS, assertDocAcceptable } from '../work-items/domain/work-item-docs';
import { WorkItemAttachment } from '../work-items/entities/work-item-attachment.entity';
import { WorkItem } from '../work-items/entities/work-item.entity';
import {
  Checklist,
  MarkRow,
  SubjectType,
  RESET_ON_REOPEN,
  assertComplete,
  definitionFor,
  ticketChecklist,
  workItemChecklist,
} from './domain/minimum-docs';
import { MinimumDocument } from './entities/minimum-document.entity';

export interface SubjectSummary {
  type: 'RQ' | 'TICKET';
  id: number;
  code: string | null;
  title: string;
  status: string;
  priority: string | null;
  done: number;
  total: number;
  missing: string[];
}

const NOT_ACCEPTED = ['SOLICITADO', 'FALTA_INFO', 'RECHAZADO'];
const WI_CLOSED = ['CERRADO', 'CANCELADO', 'RECHAZADO'];

/**
 * Documentos mínimos de requerimientos y tickets: la lista, lo que se marca a
 * mano (con archivo o nota, o «no aplica» con motivo), la conformidad del
 * cliente desde el portal y el bloqueo de cierre que usan el tablero y las
 * transiciones de tickets.
 */
@Injectable()
export class MinimumDocsService {
  private readonly logger = new Logger(MinimumDocsService.name);

  constructor(
    @InjectRepository(MinimumDocument) private readonly repo: Repository<MinimumDocument>,
    @InjectRepository(WorkItem) private readonly workItems: Repository<WorkItem>,
    @InjectRepository(WorkItemAttachment) private readonly attachments: Repository<WorkItemAttachment>,
    @InjectRepository(Ticket) private readonly tickets: Repository<Ticket>,
    @Inject(STORAGE_SERVICE) private readonly storage: IStorageService,
  ) {}

  // ------------------------------------------------------------ listas

  async workItemChecklist(id: number): Promise<Checklist> {
    const wi = await this.workItems.findOne({ where: { id } });
    if (!wi) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Requerimiento no encontrado.' });
    const [rows, kinds] = await Promise.all([this.rowsOf('WORK_ITEM', [id]), this.vigentKinds([id])]);
    return this.wiChecklist(wi, rows.get(id) ?? [], kinds.get(id) ?? new Set());
  }

  async ticketChecklist(id: number): Promise<Checklist> {
    const t = await this.tickets.findOne({ where: { id } });
    if (!t) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Ticket no encontrado.' });
    const rows = await this.rowsOf('TICKET', [id]);
    return this.tkChecklist(t, rows.get(id) ?? []);
  }

  /** El bloqueo de cierre de un requerimiento (lo llama el tablero al mover a CERRADO). */
  async assertWorkItemClosable(id: number): Promise<void> {
    assertComplete('el requerimiento', await this.workItemChecklist(id));
  }

  /** El bloqueo de cierre de un ticket (lo llaman las transiciones al pasar de RESUELTO a CERRADO). */
  async assertTicketClosable(id: number): Promise<void> {
    assertComplete('el ticket', await this.ticketChecklist(id));
  }

  // ------------------------------------------------------------ marcar

  async mark(
    subject: SubjectType,
    id: number,
    code: string,
    input: { status: string; note?: string | null; file?: { buffer: Buffer; filename: string } | null },
    actorUserId: number,
  ): Promise<Checklist> {
    const priority = await this.assertSubject(subject, id);
    const def = definitionFor(subject, code, priority);
    if (!def) throw new BadRequestException({ code: 'BAD_INPUT', message: `Documento desconocido: «${code}».` });
    if (def.autoOnly) {
      throw new BadRequestException({ code: 'BAD_INPUT', message: `«${def.name}» se completa solo; no se marca a mano.` });
    }
    const status = input.status === 'NO_APLICA' ? 'NO_APLICA' : input.status === 'LISTO' ? 'LISTO' : input.status === 'OCURRIO' ? 'OCURRIO' : null;
    if (!status) throw new BadRequestException({ code: 'BAD_INPUT', message: 'El estado debe ser LISTO, NO_APLICA u OCURRIO.' });
    if (status === 'OCURRIO' && !def.when) {
      throw new BadRequestException({ code: 'BAD_INPUT', message: `«${def.name}» siempre se exige; no hace falta activarlo.` });
    }
    const note = input.note?.trim().slice(0, 1000) || null;
    if (status === 'OCURRIO' && !note) {
      throw new BadRequestException({ code: 'BAD_INPUT', message: 'Escribe qué ocurrió (por ejemplo, qué cambió y cuándo).' });
    }
    if (status === 'NO_APLICA' && !note) {
      throw new BadRequestException({ code: 'BAD_INPUT', message: 'Escribe por qué no aplica.' });
    }
    if (status === 'LISTO' && !note && !input.file) {
      throw new BadRequestException({ code: 'BAD_INPUT', message: 'Adjunta la evidencia o escribe dónde está.' });
    }

    let stored: { key: string; filename: string; mimeType: string; size: number } | null = null;
    if (input.file && status === 'LISTO') {
      const mimeType = assertDocAcceptable(input.file.buffer);
      const key = `minimum-docs/${subject.toLowerCase()}/${Number(id)}/${randomUUID()}.${DOC_EXTENSIONS[mimeType]}`;
      try {
        await this.storage.save(input.file.buffer, key, mimeType);
      } catch (cause) {
        this.logger.error(`No se pudo escribir «${key}».`, cause as Error);
        throw new InternalServerErrorException({ code: 'STORAGE_ERROR', message: 'No se pudo guardar el archivo.' });
      }
      stored = { key, filename: sanitizeFilename(input.file.filename).slice(0, 255), mimeType, size: input.file.buffer.length };
    }

    const previous = await this.repo.findOne({ where: { subjectType: subject, subjectId: id, code } });
    /** El archivo anterior, leído antes de grabar (se borra si se reemplaza). */
    const previousKey = previous?.storageKey ?? null;
    try {
      await this.saveRow({
        ...(previous ?? {}),
        subjectType: subject,
        subjectId: id,
        code,
        status,
        note,
        storageKey: stored?.key ?? null,
        filename: stored?.filename ?? null,
        mimeType: stored?.mimeType ?? null,
        sizeBytes: stored?.size ?? null,
        updatedByUserId: actorUserId,
        updatedByClientUserId: null,
      });
    } catch (e) {
      if (stored) await this.storage.remove(stored.key).catch(() => undefined);
      throw e;
    }
    if (previousKey && previousKey !== stored?.key) {
      await this.storage.remove(previousKey).catch((e) => this.logger.error(`No se pudo borrar «${previousKey}».`, e as Error));
    }
    return subject === 'WORK_ITEM' ? this.workItemChecklist(id) : this.ticketChecklist(id);
  }

  /** Vuelve a «pendiente» (o a lo que se deduzca solo). */
  async reset(subject: SubjectType, id: number, code: string): Promise<Checklist> {
    await this.assertSubject(subject, id);
    const row = await this.repo.findOne({ where: { subjectType: subject, subjectId: id, code } });
    if (row) {
      await this.repo.delete({ id: row.id });
      if (row.storageKey) await this.storage.remove(row.storageKey).catch(() => undefined);
    }
    return subject === 'WORK_ITEM' ? this.workItemChecklist(id) : this.ticketChecklist(id);
  }

  async download(subject: SubjectType, id: number, code: string) {
    const row = await this.repo.findOne({ where: { subjectType: subject, subjectId: id, code } });
    if (!row?.storageKey || !row.filename || !row.mimeType) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Ese documento no tiene archivo.' });
    }
    const stream = this.storage.createReadStream(row.storageKey);
    stream.on('error', (cause: Error) => this.logger.error(`No se pudo leer «${row.storageKey}».`, cause));
    return { stream, filename: row.filename, headerFilename: toHeaderFilename(row.filename), mimeType: row.mimeType, size: Number(row.sizeBytes ?? 0) };
  }

  /** Al reabrir un ticket, la conformidad y la evidencia de la solución anterior dejan de valer. */
  async onTicketReopened(ticketId: number): Promise<void> {
    const rows = await this.repo.find({ where: { subjectType: 'TICKET', subjectId: ticketId, code: In(RESET_ON_REOPEN) } });
    for (const r of rows) {
      await this.repo.delete({ id: r.id });
      if (r.storageKey) await this.storage.remove(r.storageKey).catch(() => undefined);
    }
  }

  /** El cliente confirma desde el portal que el ticket quedó resuelto. */
  async clientConfirm(ticketId: number, clientId: number, clientUserId: number, note?: string | null): Promise<Checklist> {
    const t = await this.tickets.findOne({ where: { id: ticketId } });
    // Otro cliente no distingue «no existe» de «no es tuyo».
    if (!t || Number(t.clientId) !== Number(clientId) || isInternalTicketOrigin((t as { origin?: string }).origin)) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Ticket no encontrado.' });
    }
    if (t.status !== 'RESUELTO') {
      throw new ConflictException({ code: 'INVALID_STATE', message: 'Solo se confirma un ticket resuelto.' });
    }
    const previous = await this.repo.findOne({ where: { subjectType: 'TICKET', subjectId: ticketId, code: 'CONFORMIDAD_CLIENTE' } });
    await this.saveRow({
      ...(previous ?? {}),
      subjectType: 'TICKET' as const,
      subjectId: ticketId,
      code: 'CONFORMIDAD_CLIENTE',
      status: 'LISTO' as const,
      note: (note?.trim() || 'Conforme: el cliente confirmó la solución en el portal.').slice(0, 1000),
      storageKey: null,
      filename: null,
      mimeType: null,
      sizeBytes: null,
      updatedByUserId: null,
      updatedByClientUserId: clientUserId,
    });
    return this.ticketChecklist(ticketId);
  }

  /**
   * Si el cliente ya confirmó la resolución vigente (para que el portal no
   * vuelva a ofrecer el botón al recargar). Una conformidad anterior a una
   * reapertura no cuenta.
   */
  async clientConformity(ticketId: number, clientId: number): Promise<{ confirmed: boolean; confirmedAt: Date | null }> {
    const t = await this.tickets.findOne({ where: { id: ticketId } });
    if (!t || Number(t.clientId) !== Number(clientId) || isInternalTicketOrigin((t as { origin?: string }).origin)) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Ticket no encontrado.' });
    }
    const row = await this.repo.findOne({ where: { subjectType: 'TICKET', subjectId: ticketId, code: 'CONFORMIDAD_CLIENTE' } });
    const resolvedAt = (t as { resolvedAt?: Date | null }).resolvedAt ?? null;
    const valid =
      !!row &&
      row.status === 'LISTO' &&
      row.updatedByClientUserId != null &&
      (resolvedAt == null || new Date(row.updatedAt).getTime() >= new Date(resolvedAt).getTime());
    return { confirmed: valid, confirmedAt: valid ? row!.updatedAt : null };
  }

  /** Requerimientos y tickets abiertos de un cliente con su avance de documentos (pestaña del expediente). */
  async clientSummary(clientId: number): Promise<SubjectSummary[]> {
    const [wis, tks] = await Promise.all([
      this.workItems.find({ where: { clientId, status: Not(In(WI_CLOSED)) }, order: { id: 'DESC' }, take: 100 }),
      this.tickets.find({ where: { clientId, status: Not('CERRADO') } as never, order: { id: 'DESC' }, take: 100 }),
    ]);
    const wiIds = wis.map((w) => Number(w.id));
    const tkIds = tks.map((t) => Number(t.id));
    const [wiRows, tkRows, kinds] = await Promise.all([this.rowsOf('WORK_ITEM', wiIds), this.rowsOf('TICKET', tkIds), this.vigentKinds(wiIds)]);
    const out: SubjectSummary[] = [];
    for (const w of wis) {
      const c = this.wiChecklist(w, wiRows.get(Number(w.id)) ?? [], kinds.get(Number(w.id)) ?? new Set());
      out.push({ type: 'RQ', id: Number(w.id), code: w.code, title: w.title, status: w.status, priority: w.priority, done: c.done, total: c.total, missing: c.missing });
    }
    for (const t of tks) {
      const c = this.tkChecklist(t, tkRows.get(Number(t.id)) ?? []);
      out.push({ type: 'TICKET', id: Number(t.id), code: t.code, title: t.subject ?? `Ticket ${t.id}`, status: t.status, priority: t.priority, done: c.done, total: c.total, missing: c.missing });
    }
    return out;
  }

  // ------------------------------------------------------------ apoyo

  /** Guarda la marca; si otro pedido la creó a la vez (clave única), la actualiza en vez de fallar. */
  private async saveRow(row: Partial<MinimumDocument>): Promise<void> {
    try {
      await this.repo.save(row);
    } catch (e) {
      const dup = (e as { code?: string; driverError?: { code?: string } }).code === 'ER_DUP_ENTRY' ||
        (e as { driverError?: { code?: string } }).driverError?.code === 'ER_DUP_ENTRY';
      if (!dup || row.id) throw e;
      const existing = await this.repo.findOne({ where: { subjectType: row.subjectType, subjectId: row.subjectId, code: row.code } });
      if (!existing) throw e;
      await this.repo.save({ ...existing, ...row, id: existing.id });
    }
  }

  private wiChecklist(wi: WorkItem, rows: MarkRow[], kinds: Set<string>): Checklist {
    return workItemChecklist(
      {
        descriptionMd: wi.descriptionMd,
        acceptanceCriteria: wi.acceptanceCriteria,
        hasSpecDoc: kinds.has('ESPECIFICACION'),
        accepted: !NOT_ACCEPTED.includes(wi.status),
        dueDate: wi.dueDate,
        hasManualDoc: kinds.has('MANUAL_USUARIO'),
        hasActaDoc: kinds.has('ACTA_CONFORMIDAD'),
      },
      rows,
    );
  }

  private tkChecklist(t: Ticket, rows: MarkRow[]): Checklist {
    return ticketChecklist(
      {
        priority: t.priority,
        status: t.status,
        resolvedAt: t.resolvedAt,
        resolutionMd: t.resolutionMd,
        rootCause: t.rootCause,
        correctiveAction: t.correctiveAction,
      },
      rows,
    );
  }

  private async rowsOf(subject: SubjectType, ids: number[]): Promise<Map<number, MarkRow[]>> {
    const out = new Map<number, MarkRow[]>();
    if (!ids.length) return out;
    const rows = await this.repo.find({ where: { subjectType: subject, subjectId: In(ids) } });
    for (const r of rows) {
      const list = out.get(Number(r.subjectId)) ?? [];
      list.push({
        code: r.code,
        status: r.status,
        note: r.note,
        filename: r.filename,
        byClient: r.updatedByClientUserId != null,
        updatedAt: r.updatedAt,
      });
      out.set(Number(r.subjectId), list);
    }
    return out;
  }

  /** Los tipos de documento vigentes adjuntos a cada requerimiento. */
  private async vigentKinds(ids: number[]): Promise<Map<number, Set<string>>> {
    const out = new Map<number, Set<string>>();
    if (!ids.length) return out;
    const rows = await this.attachments.find({
      where: { workItemId: In(ids), status: 'VIGENTE' },
      select: { id: true, workItemId: true, kind: true },
    });
    for (const r of rows) {
      const set = out.get(Number(r.workItemId)) ?? new Set<string>();
      set.add(r.kind);
      out.set(Number(r.workItemId), set);
    }
    return out;
  }

  /** Que el requerimiento o ticket exista; devuelve la prioridad del ticket (decide si es P1). */
  private async assertSubject(subject: SubjectType, id: number): Promise<string | undefined> {
    if (subject === 'WORK_ITEM') {
      if (!(await this.workItems.findOne({ where: { id } }))) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Requerimiento no encontrado.' });
      return undefined;
    }
    const t = await this.tickets.findOne({ where: { id } });
    if (!t) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Ticket no encontrado.' });
    return t.priority;
  }
}
