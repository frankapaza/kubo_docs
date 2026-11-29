import { MAX_EVENT_AGE_MS, MAX_EVENT_FUTURE_MS, peruDay, resolveEventTime } from './event-time';

const recibido = new Date('2026-11-07T12:00:00.000Z');

describe('resolveEventTime', () => {
  it('conserva un ISO válido dentro de la ventana', () => {
    const r = resolveEventTime('2026-11-07T11:59:30.000Z', recibido);
    expect(r.at.toISOString()).toBe('2026-11-07T11:59:30.000Z');
    expect(r.original).toBeNull();
  });

  it('sustituye por la hora de recepción lo de hace 8 días', () => {
    const raw = '2026-10-30T11:00:00.000Z';
    const r = resolveEventTime(raw, recibido);
    expect(r.at).toEqual(recibido);
    expect(r.original).toBe(raw);
  });

  it('sustituye lo que está 10 minutos en el futuro', () => {
    const raw = '2026-11-07T12:10:00.000Z';
    const r = resolveEventTime(raw, recibido);
    expect(r.at).toEqual(recibido);
    expect(r.original).toBe(raw);
  });

  it('sustituye una cadena que no es fecha', () => {
    const r = resolveEventTime('no-es-fecha', recibido);
    expect(r.at).toEqual(recibido);
    expect(r.original).toBe('no-es-fecha');
  });

  it('sustituye undefined', () => {
    const r = resolveEventTime(undefined, recibido);
    expect(r.at).toEqual(recibido);
    expect(r.original).toBe('undefined');
  });

  it('sin zona explícita no se acepta (dependería de la zona del proceso)', () => {
    const raw = '2026-11-07T11:59:00';
    const r = resolveEventTime(raw, recibido);
    expect(r.at).toEqual(recibido);
    expect(r.original).toBe(raw);
  });

  it('acepta desfases explícitos +00:00 y -05:00', () => {
    expect(resolveEventTime('2026-11-07T11:59:00+00:00', recibido).at.toISOString()).toBe(
      '2026-11-07T11:59:00.000Z',
    );
    const r = resolveEventTime('2026-11-07T06:59:00-05:00', recibido);
    expect(r.at.toISOString()).toBe('2026-11-07T11:59:00.000Z');
    expect(r.original).toBeNull();
  });

  it('el original no parte un par sustituto', () => {
    const r = resolveEventTime('a'.repeat(63) + '😀', recibido);
    expect(r.original).toBe('a'.repeat(63));
  });

  it('los bordes de la ventana son inclusivos', () => {
    const viejo = new Date(recibido.getTime() - MAX_EVENT_AGE_MS).toISOString();
    const futuro = new Date(recibido.getTime() + MAX_EVENT_FUTURE_MS).toISOString();
    expect(resolveEventTime(viejo, recibido).original).toBeNull();
    expect(resolveEventTime(futuro, recibido).original).toBeNull();
  });
});

describe('peruDay', () => {
  it('usa el día civil de Perú, no el de UTC', () => {
    expect(peruDay(new Date('2026-11-08T03:00:00Z'))).toBe('2026-11-07');
    expect(peruDay(new Date('2026-11-08T05:00:00Z'))).toBe('2026-11-08');
  });
});

describe('resolveEventTime · reloj del servidor desfasado (incidente 27/11)', () => {
  const recibido = new Date('2026-11-29T04:27:18Z');

  it('un evento 5 h «atrasado» (hora de Lima marcada como UTC) se guarda a la hora de llegada, con el original', () => {
    const r = resolveEventTime('2026-11-28T23:27:10.000Z', recibido);
    expect(r.at).toEqual(recibido);
    expect(r.original).toBe('2026-11-28T23:27:10.000Z');
  });

  it('la tolerancia hacia atrás queda dentro de lo que Loki sirve desde memoria (3 h)', () => {
    expect(MAX_EVENT_AGE_MS).toBeLessThanOrEqual(3600e3);
  });

  it('un lote con unos minutos de demora (reintento del appender) conserva su hora', () => {
    const r = resolveEventTime('2026-11-29T04:10:00.000Z', recibido);
    expect(r.at.toISOString()).toBe('2026-11-29T04:10:00.000Z');
    expect(r.original).toBeNull();
  });
});

describe('batchClockSkewSeconds', () => {
  const { batchClockSkewSeconds } = jest.requireActual('./event-time') as typeof import('./event-time');
  const recibido = new Date('2026-11-29T04:27:18Z');

  it('mide el atraso del reloj del servidor con la mediana del lote', () => {
    expect(batchClockSkewSeconds(['2026-11-28T23:27:18.000Z', '2026-11-28T23:27:08.000Z', '2026-11-29T04:27:00.000Z'], recibido)).toBe(5 * 3600);
  });

  it('un reloj adelantado da un valor negativo; sin horas válidas, null', () => {
    expect(batchClockSkewSeconds(['2026-11-29T04:37:18Z'], recibido)).toBe(-600);
    expect(batchClockSkewSeconds(['no es fecha', 42, '2026-11-29 04:00'], recibido)).toBeNull();
  });
});
