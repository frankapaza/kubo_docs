import { FindOperator } from 'typeorm';

import { MonitorProbe } from './entities/monitor-probe.entity';
import { MonitorRouteTrace } from './entities/monitor-route-trace.entity';
import { MonitorService } from './entities/monitor-service.entity';
import { ROUTE_TRACE_SECONDS, RouteTracesService, engineSupportsTraces, sanitizeHops, traceTargetOf } from './route-traces.service';

function matches(value: unknown, cond: unknown): boolean {
  if (cond instanceof FindOperator) {
    if (cond.type === 'in') return (cond.value as unknown[]).some((x) => matches(value, x));
    if (cond.type === 'lessThan') return value != null && (value as Date).getTime() < (cond.value as Date).getTime();
    if (cond.type === 'moreThan') return value != null && (value as Date).getTime() > (cond.value as Date).getTime();
    if (cond.type === 'isNull') return value == null;
    if (cond.type === 'not') return !matches(value, (cond as any).child ?? cond.value);
    throw new Error('operador no simulado: ' + cond.type);
  }
  return typeof cond === 'number' || typeof value === 'number' ? Number(value) === Number(cond) : value === cond;
}

function repo(rows: any[]) {
  let seq = rows.length;
  const one = (w: any) => rows.filter((r) => Object.entries(w).every(([k, c]) => matches(r[k], c)));
  const where = (w: any = {}) => (Array.isArray(w) ? rows.filter((r) => w.some((x: any) => one(x).includes(r))) : one(w));
  return {
    rows,
    find: jest.fn(async (o: any = {}) => where(o.where).slice(0, o.take ?? 1e9)),
    findOne: jest.fn(async (o: any = {}) => where(o.where)[0] ?? null),
    count: jest.fn(async (o: any = {}) => where(o.where).length),
    create: jest.fn((x: any) => x),
    save: jest.fn(async (x: any) => {
      rows.push(Object.assign(x, { id: ++seq }));
      return x;
    }),
    insert: jest.fn(async (x: any) => {
      rows.push({ ...x, id: ++seq });
      return { identifiers: [{ id: seq }] };
    }),
    update: jest.fn(async (w: any, patch: any) => {
      const hit = typeof w === 'object' ? where(w) : rows.filter((r) => r.id === w);
      for (const r of hit) Object.assign(r, patch);
      return { affected: hit.length };
    }),
  };
}

const HOPS = [
  { hop: 1, ip: '172.16.100.1', host: '172.16.100.1', sent: 300, recv: 300, bestMs: 1, avgMs: 5, worstMs: 272, lastMs: 161 },
  { hop: 2, ip: null, host: null, sent: 300, recv: 0, bestMs: 0, avgMs: 0, worstMs: 0, lastMs: 0 },
  { hop: 3, ip: '144.91.0.10', host: 'vmi2571371.contaboserver.net', sent: 300, recv: 297, bestMs: 117, avgMs: 273, worstMs: 1573, lastMs: 647 },
];

function make() {
  const traces = repo([]);
  const services = repo([{ id: 5, target: 'https://vmi2571371.contaboserver.net/api' }]);
  const probes = repo([{ id: 1, code: 'oficina-01', kind: 'OFFICE', version: 'engine-0.2.0' }]);
  const incidents = repo([]);
  const evidence = { upload: jest.fn(async () => ({ id: 77 })) };
  const svc = new RouteTracesService(traces as any, services as any, probes as any, incidents as any, evidence as any);
  return { svc, traces, services, probes, incidents, evidence };
}

describe('traceTargetOf / sanitizeHops', () => {
  it('el destino es el host del servicio, sin esquema, ruta ni puerto', () => {
    expect(traceTargetOf({ target: 'https://app.cliente.pe:8443/login' })).toBe('app.cliente.pe');
    expect(traceTargetOf({ target: '10.0.0.5:1433' })).toBe('10.0.0.5');
    expect(traceTargetOf({ target: 'db.cliente.pe' })).toBe('db.cliente.pe');
  });

  it('acota lo que manda la sonda: tope de saltos, números válidos y recibidos ≤ enviados', () => {
    const out = sanitizeHops([{ hop: 1, ip: '1.1.1.1', sent: 10, recv: 99, bestMs: -3, avgMs: 'x' }, ...Array(40).fill({})]);
    expect(out).toHaveLength(30);
    expect(out[0]).toMatchObject({ hop: 1, ip: '1.1.1.1', host: '1.1.1.1', sent: 10, recv: 10, bestMs: 0, avgMs: 0 });
    expect(sanitizeHops('no es lista')).toEqual([]);
  });
});

describe('RouteTracesService', () => {
  it('pedido manual: va a la sonda de oficina con 5 minutos; no se piden dos a la vez para el mismo servicio', async () => {
    const t = make();
    const r = await t.svc.requestManual(5, 9);
    expect(r).toMatchObject({ status: 'PENDIENTE', trigger: 'MANUAL', target: 'vmi2571371.contaboserver.net', durationSec: ROUTE_TRACE_SECONDS });
    await expect(t.svc.requestManual(5, 9)).rejects.toMatchObject({ status: 409 });
    await expect(t.svc.requestManual(99, 9)).rejects.toMatchObject({ status: 404 });
  });

  it('sin sonda de oficina no se puede pedir', async () => {
    const t = make();
    t.probes.rows.length = 0;
    await expect(t.svc.requestManual(5, 9)).rejects.toMatchObject({ status: 409 });
  });

  it('la sonda la toma una sola vez en el sync y devuelve el resultado; el detalle trae el texto para el proveedor', async () => {
    const t = make();
    const { id } = await t.svc.requestManual(5, 9);
    const probe = t.probes.rows[0] as MonitorProbe;
    expect(await t.svc.take(probe)).toEqual([{ id, target: 'vmi2571371.contaboserver.net', durationSec: 300 }]);
    expect(await t.svc.take(probe)).toEqual([]);
    await t.svc.accept(probe, id, { hops: HOPS, resolvedIp: '144.91.0.10', startedAt: '2026-11-29T15:00:00Z', finishedAt: '2026-11-29T15:05:00Z' });
    const d = await t.svc.detail(id);
    expect(d).toMatchObject({ status: 'LISTO', hopCount: 3, worstLossPct: 1, probeCode: 'oficina-01' });
    expect(d.text).toContain('|                   No response from host -  100 |  300 |    0 |');
    expect(d.text).toContain('KUBO Monitor · sonda oficina-01');
    // Un segundo resultado (reintento de la sonda) no pisa el primero.
    await t.svc.accept(probe, id, { hops: [] });
    expect((await t.svc.detail(id)).status).toBe('LISTO');
    // Una manual no se adjunta a ningún incidente.
    expect(t.evidence.upload).not.toHaveBeenCalled();
  });

  it('otra sonda no puede devolver un resultado ajeno', async () => {
    const t = make();
    const { id } = await t.svc.requestManual(5, 9);
    await expect(t.svc.accept({ id: 2 } as MonitorProbe, id, { hops: HOPS })).rejects.toMatchObject({ status: 404 });
  });

  it('sin saltos queda FALLIDO con el motivo', async () => {
    const t = make();
    const { id } = await t.svc.requestManual(5, 9);
    const probe = t.probes.rows[0] as MonitorProbe;
    await t.svc.take(probe);
    await t.svc.accept(probe, id, { hops: [], error: 'No se pudo resolver x (DNS).' });
    expect(await t.svc.detail(id)).toMatchObject({ status: 'FALLIDO', error: 'No se pudo resolver x (DNS).', text: null });
  });

  it('si la sonda no devuelve nada a tiempo, se da por fallida y se puede pedir otra', async () => {
    const t = make();
    const old = new Date('2026-11-29T10:00:00Z');
    await t.svc.requestManual(5, 9, old);
    const later = new Date(old.getTime() + 25 * 60_000);
    const list = await t.svc.listForService(5, later);
    expect(list[0]).toMatchObject({ status: 'FALLIDO', error: expect.stringMatching(/no tomó el pedido/) });
    await expect(t.svc.requestManual(5, 9, later)).resolves.toMatchObject({ status: 'PENDIENTE' });
  });

  it('una medición de incidente, al terminar, queda también como evidencia (.txt) del incidente', async () => {
    const t = make();
    t.traces.rows.push({ id: 50, probeId: 1, serviceId: 5, incidentId: 300, trigger: 'INCIDENT', target: 'vmi2571371.contaboserver.net', durationSec: 300, status: 'EN_CURSO', requestedAt: new Date(), takenAt: new Date(), hops: null });
    await t.svc.accept(t.probes.rows[0] as MonitorProbe, 50, { hops: HOPS, startedAt: '2026-11-29T15:00:00Z', finishedAt: '2026-11-29T15:05:00Z' });
    const call = (t.evidence.upload.mock.calls[0] as unknown) as [number, { originalname: string; buffer: Buffer }, { origin: string }];
    expect(call[0]).toBe(300);
    expect(call[1].originalname).toMatch(/^ruta-vmi2571371\.contaboserver\.net-.*\.txt$/);
    expect(call[1].buffer.toString()).toContain('MTR statistics');
    expect(call[2].origin).toBe('OFICINA');
    expect(t.traces.rows[0].evidenceId).toBe(77);
  });
});

describe('RouteTracesService · revisión', () => {
  it('solo un motor 0.2.0 o posterior recibe mediciones (uno anterior las ignoraría)', () => {
    expect(engineSupportsTraces('engine-0.2.0')).toBe(true);
    expect(engineSupportsTraces('engine-1.0.0')).toBe(true);
    expect(engineSupportsTraces('engine-0.1.9')).toBe(false);
    expect(engineSupportsTraces(null)).toBe(false);
  });

  it('a la sonda se le entrega de a UNA; la siguiente, cuando termina la anterior; nada a un motor viejo', async () => {
    const t = make();
    t.services.rows.push({ id: 6, target: 'db.cliente.pe' });
    const a = await t.svc.requestManual(5, 9);
    const b = await t.svc.requestManual(6, 9);
    const probe = t.probes.rows[0] as MonitorProbe;
    expect(await t.svc.take({ ...probe, version: 'engine-0.1.0' } as MonitorProbe)).toEqual([]);
    expect((await t.svc.take(probe)).map((x) => x.id)).toEqual([a.id]);
    expect(await t.svc.take(probe)).toEqual([]);
    await t.svc.accept(probe, a.id, { hops: HOPS });
    expect((await t.svc.take(probe)).map((x) => x.id)).toEqual([b.id]);
  });

  it('vencimiento: un pedido no tomado en 10 min falla; uno en curso se cuenta desde que la sonda lo tomó', async () => {
    const t = make();
    const t0 = new Date('2026-11-29T10:00:00Z');
    const { id } = await t.svc.requestManual(5, 9, t0);
    const probe = t.probes.rows[0] as MonitorProbe;
    // La sonda vuelve a los 9 min y la toma: no está vencida.
    await t.svc.take(probe, new Date(t0.getTime() + 9 * 60_000));
    // A los 25 min del pedido (16 de tomada) sigue en curso y el resultado se acepta.
    expect((await t.svc.listForService(5, new Date(t0.getTime() + 25 * 60_000)))[0].status).toBe('EN_CURSO');
    await t.svc.accept(probe, id, { hops: HOPS });
    expect((await t.svc.detail(id)).status).toBe('LISTO');
    const other = await t.svc.requestManual(5, 9, t0);
    expect((await t.svc.listForService(5, new Date(t0.getTime() + 11 * 60_000))).find((x) => x.id === other.id)).toMatchObject({ status: 'FALLIDO', error: expect.stringMatching(/no tomó el pedido/) });
  });

  it('cada minuto pide una medición por destino para los incidentes nuevos de caída o ruta (no lentitud)', async () => {
    const t = make();
    const now = new Date('2026-11-29T10:00:00Z');
    t.services.rows.push({ id: 6, target: 'https://vmi2571371.contaboserver.net/otra' }, { id: 7, target: 'db.cliente.pe' }, { id: 8, target: 'lento.cliente.pe' });
    t.incidents.rows.push(
      { id: 100, serviceId: 5, kind: 'DOWN', recoveredAt: null, confirmedAt: new Date(now.getTime() - 60_000) },
      { id: 101, serviceId: 6, kind: 'DOWN', recoveredAt: null, confirmedAt: new Date(now.getTime() - 60_000) },
      { id: 102, serviceId: 7, kind: 'ROUTE', recoveredAt: null, confirmedAt: new Date(now.getTime() - 60_000) },
      { id: 103, serviceId: 8, kind: 'DEGRADED', recoveredAt: null, confirmedAt: new Date(now.getTime() - 60_000) },
      { id: 104, serviceId: null, kind: 'DOWN', recoveredAt: null, confirmedAt: new Date(now.getTime() - 60_000) },
    );
    expect(await t.svc.requestForNewIncidents(now)).toBe(2);
    expect(t.traces.rows.map((r) => [r.incidentId, r.target])).toEqual([
      [100, 'vmi2571371.contaboserver.net'],
      [102, 'db.cliente.pe'],
    ]);
    // Al minuto siguiente no se repite.
    expect(await t.svc.requestForNewIncidents(new Date(now.getTime() + 60_000))).toBe(0);
  });

  it('pedida desde un incidente queda ligada a él (y su lista incluye las de su servicio durante la caída)', async () => {
    const t = make();
    t.incidents.rows.push({ id: 300, serviceId: 5, kind: 'DOWN', recoveredAt: null, firstFailureAt: new Date(Date.now() - 600_000), confirmedAt: new Date() });
    const r = await t.svc.requestManual(5, 9, new Date(), 300);
    expect(r.incidentId).toBe(300);
    t.traces.rows.push({ id: 90, probeId: 1, serviceId: 5, incidentId: null, trigger: 'MANUAL', target: 'x', durationSec: 300, status: 'LISTO', requestedAt: new Date(), hops: [] });
    expect((await t.svc.listForIncident(300)).map((x) => x.id).sort()).toEqual([r.id, 90].sort());
  });
});
