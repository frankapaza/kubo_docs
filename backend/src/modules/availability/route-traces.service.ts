import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, LessThan, Repository } from 'typeorm';

import { AvailabilityEvidenceService } from './availability-evidence.service';
import { formatWinMtr, fmtLima } from './domain/route-trace-format';
import { MonitorProbe } from './entities/monitor-probe.entity';
import { MonitorRouteTrace, RouteTraceStatus, StoredRouteHop } from './entities/monitor-route-trace.entity';
import { MonitorService } from './entities/monitor-service.entity';

/** 5 minutos: ~300 envíos por salto, como el WinMTR que piden los proveedores. */
export const ROUTE_TRACE_SECONDS = 300;
/** Si la sonda no devuelve el resultado en este margen tras la duración, se da por fallida. */
const STALE_MARGIN_MS = 15 * 60_000;
const MAX_HOPS = 30;

export interface RouteTraceSummary {
  id: number;
  serviceId: number;
  incidentId: number | null;
  trigger: 'INCIDENT' | 'MANUAL';
  target: string;
  status: RouteTraceStatus;
  requestedAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  durationSec: number;
  error: string | null;
  /** Peor pérdida de un salto que sí respondió (para la lista). */
  worstLossPct: number | null;
  hopCount: number;
}

export interface RouteTraceDetail extends RouteTraceSummary {
  probeCode: string;
  resolvedIp: string | null;
  hops: StoredRouteHop[];
  /** El texto tipo WinMTR, listo para pegar en el correo al proveedor. */
  text: string | null;
}

/** Lo que devuelve la sonda. */
export interface RouteTraceResultInput {
  resolvedIp?: string | null;
  startedAt?: string;
  finishedAt?: string;
  hops?: unknown;
  error?: string | null;
}

/** Destino de la medición: el host del servicio (sin esquema ni ruta). */
export function traceTargetOf(service: Pick<MonitorService, 'target'>): string {
  const t = String(service.target ?? '').trim();
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) return new URL(t).hostname;
  } catch {
    /* no es URL */
  }
  return t.replace(/\/.*$/, '').replace(/:\d+$/, '');
}

function lossPct(h: Pick<StoredRouteHop, 'sent' | 'recv'>): number {
  return h.sent ? Math.round((100 * (h.sent - h.recv)) / h.sent) : 0;
}

const int = (v: unknown, max = 1_000_000) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0;
};
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Valida y acota lo que manda la sonda: nunca se guarda nada que no sea una tabla de saltos. */
export function sanitizeHops(raw: unknown): StoredRouteHop[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_HOPS).map((h, i) => {
    const o = (h ?? {}) as Record<string, unknown>;
    const ip = text(o.ip, 45) || null;
    return {
      hop: int(o.hop, 64) || i + 1,
      ip,
      host: ip ? text(o.host, 255) || ip : null,
      sent: int(o.sent, 100_000),
      recv: Math.min(int(o.recv, 100_000), int(o.sent, 100_000)),
      bestMs: int(o.bestMs, 600_000),
      avgMs: int(o.avgMs, 600_000),
      worstMs: int(o.worstMs, 600_000),
      lastMs: int(o.lastMs, 600_000),
    };
  });
}

/**
 * Pide una medición automática para un incidente nuevo, dentro de la misma
 * transacción que lo abre. Nunca impide abrir el incidente: si algo falla, se
 * registra y sigue. Sin sonda de oficina o con otra medición en curso para el
 * servicio, no pide nada.
 */
export async function requestIncidentTrace(m: EntityManager, incidentId: number, serviceId: number | null | undefined, now: Date): Promise<void> {
  if (!serviceId) return;
  try {
    const repo = m.getRepository(MonitorRouteTrace);
    const office = await m.getRepository(MonitorProbe).findOne({ where: { kind: 'OFFICE' }, order: { id: 'ASC' } });
    if (!office) return;
    const service = await m.getRepository(MonitorService).findOne({ where: { id: serviceId } });
    if (!service) return;
    const busy = await repo.count({ where: { serviceId, status: In(['PENDIENTE', 'EN_CURSO']) } });
    if (busy) return;
    await repo.insert({
      probeId: Number(office.id),
      serviceId,
      incidentId,
      trigger: 'INCIDENT',
      target: traceTargetOf(service).slice(0, 500),
      durationSec: ROUTE_TRACE_SECONDS,
      status: 'PENDIENTE',
      requestedBy: null,
      requestedAt: now,
    });
  } catch (e) {
    new Logger('RouteTraces').warn(`No se pudo pedir la medición de ruta del incidente ${incidentId}: ${(e as Error).message}`);
  }
}

/**
 * Mediciones de ruta tipo WinMTR desde la sonda de la oficina: pedido manual
 * o automático (al abrirse un incidente), entrega a la sonda en el `sync`,
 * resultado, y el texto para el proveedor.
 */
@Injectable()
export class RouteTracesService {
  private readonly logger = new Logger(RouteTracesService.name);

  constructor(
    @InjectRepository(MonitorRouteTrace) private readonly traces: Repository<MonitorRouteTrace>,
    @InjectRepository(MonitorService) private readonly services: Repository<MonitorService>,
    @InjectRepository(MonitorProbe) private readonly probes: Repository<MonitorProbe>,
    private readonly evidence: AvailabilityEvidenceService,
  ) {}

  async requestManual(serviceId: number, userId: number, now = new Date()): Promise<RouteTraceSummary> {
    const service = await this.services.findOne({ where: { id: serviceId } });
    if (!service) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Servicio no encontrado.' });
    const office = await this.probes.findOne({ where: { kind: 'OFFICE' }, order: { id: 'ASC' } });
    if (!office) throw new ConflictException({ code: 'SIN_SONDA', message: 'No hay una sonda de oficina registrada para medir la ruta.' });
    const target = traceTargetOf(service);
    if (!target) throw new BadRequestException({ code: 'BAD_INPUT', message: 'El servicio no tiene un destino que medir.' });
    await this.expireStale(now);
    const busy = await this.traces.findOne({ where: { serviceId, status: In(['PENDIENTE', 'EN_CURSO']) } });
    if (busy) {
      throw new ConflictException({ code: 'EN_CURSO', message: 'Ya hay una medición de ruta en curso para este servicio. Espera a que termine (unos 5 minutos).' });
    }
    const saved = await this.traces.save(
      this.traces.create({
        probeId: Number(office.id),
        serviceId,
        incidentId: null,
        trigger: 'MANUAL',
        target: target.slice(0, 500),
        durationSec: ROUTE_TRACE_SECONDS,
        status: 'PENDIENTE',
        requestedBy: userId,
        requestedAt: now,
      }),
    );
    return this.summary(saved);
  }

  /** Lo pendiente de la sonda, marcado EN_CURSO: cada medición sale una sola vez. */
  async take(probe: MonitorProbe, now = new Date()): Promise<{ id: number; target: string; durationSec: number }[]> {
    const probeId = Number(probe.id);
    const pending = await this.traces.find({ where: { probeId, status: 'PENDIENTE' }, order: { id: 'ASC' }, take: 5 });
    const out: { id: number; target: string; durationSec: number }[] = [];
    for (const t of pending) {
      const res = await this.traces.update({ id: t.id, status: 'PENDIENTE' }, { status: 'EN_CURSO', takenAt: now });
      if (res.affected) out.push({ id: Number(t.id), target: t.target, durationSec: Number(t.durationSec) });
    }
    return out;
  }

  /** Resultado de la sonda. Solo la sonda a la que se entregó y solo una vez. */
  async accept(probe: MonitorProbe, id: number, input: RouteTraceResultInput, now = new Date()): Promise<{ ok: true }> {
    const t = await this.traces.findOne({ where: { id, probeId: Number(probe.id) } });
    if (!t) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Medición no encontrada.' });
    if (t.status !== 'EN_CURSO') return { ok: true };
    const hops = sanitizeHops(input.hops);
    const error = text(input.error, 500) || (hops.length ? null : 'La sonda no devolvió saltos.');
    const started = input.startedAt ? new Date(input.startedAt) : null;
    const finished = input.finishedAt ? new Date(input.finishedAt) : now;
    const res = await this.traces.update(
      { id: t.id, status: 'EN_CURSO' },
      {
        status: hops.length ? 'LISTO' : 'FALLIDO',
        hops: hops.length ? hops : null,
        error,
        resolvedIp: text(input.resolvedIp, 45) || null,
        startedAt: started && !Number.isNaN(started.getTime()) ? started : t.takenAt,
        finishedAt: Number.isNaN(finished.getTime()) ? now : finished,
      },
    );
    if (res.affected && hops.length && t.incidentId) await this.attachToIncident(Number(t.id));
    return { ok: true };
  }

  async listForService(serviceId: number, now = new Date()): Promise<RouteTraceSummary[]> {
    await this.expireStale(now);
    const rows = await this.traces.find({ where: { serviceId }, order: { id: 'DESC' }, take: 20 });
    return rows.map((r) => this.summary(r));
  }

  async listForIncident(incidentId: number, now = new Date()): Promise<RouteTraceSummary[]> {
    await this.expireStale(now);
    const rows = await this.traces.find({ where: { incidentId }, order: { id: 'DESC' }, take: 20 });
    return rows.map((r) => this.summary(r));
  }

  async detail(id: number, now = new Date()): Promise<RouteTraceDetail> {
    await this.expireStale(now);
    const t = await this.traces.findOne({ where: { id } });
    if (!t) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Medición no encontrada.' });
    const probe = await this.probes.findOne({ where: { id: t.probeId } });
    const hops = t.hops ?? [];
    return {
      ...this.summary(t),
      probeCode: probe?.code ?? 'oficina',
      resolvedIp: t.resolvedIp,
      hops,
      text: hops.length
        ? formatWinMtr({ hops, probeCode: probe?.code ?? 'oficina', target: t.target, resolvedIp: t.resolvedIp, startedAt: t.startedAt, finishedAt: t.finishedAt })
        : null,
    };
  }

  /** La sonda no devolvió nada a tiempo (se reinició, perdió la red): se da por fallida. */
  private async expireStale(now: Date): Promise<void> {
    const limit = new Date(now.getTime() - (ROUTE_TRACE_SECONDS * 1000 + STALE_MARGIN_MS));
    await this.traces.update(
      { status: In(['PENDIENTE', 'EN_CURSO']), requestedAt: LessThan(limit) },
      { status: 'FALLIDO', error: 'La sonda de la oficina no devolvió el resultado a tiempo (¿apagada o sin red?).', finishedAt: now },
    );
  }

  /** Al terminar una medición de un incidente, su texto queda también como evidencia del incidente. */
  private async attachToIncident(id: number): Promise<void> {
    try {
      const d = await this.detail(id);
      if (!d.text || !d.incidentId) return;
      const buf = Buffer.from(d.text, 'utf8');
      const stamp = d.startedAt ? fmtLima(d.startedAt).replace(/[/: ]/g, '-') : String(id);
      const ev = await this.evidence.upload(
        d.incidentId,
        { originalname: `ruta-${d.target}-${stamp}.txt`.replace(/[^\w.\-]/g, '_'), buffer: buf, size: buf.length },
        { origin: 'OFICINA', notes: `Medición de ruta automática desde la sonda ${d.probeCode} (formato WinMTR, para el proveedor).`, capturedAt: (d.startedAt ?? new Date()).toISOString() } as never,
        null as unknown as number,
      );
      await this.traces.update({ id }, { evidenceId: ev.id });
    } catch (e) {
      this.logger.warn(`No se pudo adjuntar la medición ${id} como evidencia: ${(e as Error).message}`);
    }
  }

  private summary(t: MonitorRouteTrace): RouteTraceSummary {
    const responding = (t.hops ?? []).filter((h) => h.ip);
    return {
      id: Number(t.id),
      serviceId: Number(t.serviceId),
      incidentId: t.incidentId == null ? null : Number(t.incidentId),
      trigger: t.trigger,
      target: t.target,
      status: t.status,
      requestedAt: t.requestedAt,
      startedAt: t.startedAt,
      finishedAt: t.finishedAt,
      durationSec: Number(t.durationSec),
      error: t.error,
      worstLossPct: responding.length ? Math.max(...responding.map(lossPct)) : null,
      hopCount: (t.hops ?? []).length,
    };
  }
}

