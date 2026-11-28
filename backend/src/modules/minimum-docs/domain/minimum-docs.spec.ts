import { assertComplete, ticketChecklist, workItemChecklist } from './minimum-docs';

const wi = (over: Record<string, unknown> = {}) => ({
  descriptionMd: 'Exportar a Excel',
  acceptanceCriteria: ['Descarga el archivo', 'Incluye filtros'],
  hasSpecDoc: false,
  accepted: true,
  dueDate: '2026-12-15',
  hasManualDoc: false,
  hasActaDoc: false,
  ...over,
});
const tk = (over: Record<string, unknown> = {}) => ({
  priority: 'P3',
  status: 'RESUELTO',
  resolvedAt: new Date('2026-11-27T10:00:00Z'),
  resolutionMd: 'Se corrigió el filtro',
  rootCause: 'Zona horaria',
  correctiveAction: 'Fechas en hora de Lima',
  ...over,
});
const row = (code: string, status: 'LISTO' | 'NO_APLICA', over: Record<string, unknown> = {}) => ({
  code,
  status,
  note: status === 'NO_APLICA' ? 'No cambia la pantalla' : 'Ver captura',
  filename: null,
  byClient: false,
  updatedAt: new Date(),
  ...over,
});

describe('documentos mínimos de un requerimiento', () => {
  it('especificación y aprobación se deducen; el resto falta', () => {
    const c = workItemChecklist(wi() as any, []);
    expect(c.items.map((i) => [i.code, i.state])).toEqual([
      ['ESPECIFICACION', 'LISTO'],
      ['APROBACION', 'LISTO'],
      ['EVIDENCIA_PRUEBAS', 'PENDIENTE'],
      ['MANUAL_USUARIO', 'PENDIENTE'],
      ['PASE_PRODUCCION', 'PENDIENTE'],
      ['ACTA_CONFORMIDAD', 'PENDIENTE'],
    ]);
    expect(c).toMatchObject({ done: 2, total: 6 });
  });

  it('sin criterios o sin fecha comprometida, no se deducen', () => {
    const c = workItemChecklist(wi({ acceptanceCriteria: [' '], dueDate: null }) as any, []);
    expect(c.items.slice(0, 2).map((i) => i.state)).toEqual(['PENDIENTE', 'PENDIENTE']);
  });

  it('«no aplica» sale del total; con todo listo se puede cerrar', () => {
    const rows = [row('EVIDENCIA_PRUEBAS', 'LISTO'), row('MANUAL_USUARIO', 'NO_APLICA'), row('PASE_PRODUCCION', 'LISTO')];
    const c = workItemChecklist(wi({ hasActaDoc: true }) as any, rows as any);
    expect(c).toMatchObject({ done: 5, total: 5, missing: [] });
    expect(() => assertComplete('el requerimiento', c)).not.toThrow();
  });

  it('el bloqueo dice qué falta', () => {
    const c = workItemChecklist(wi() as any, []);
    expect(() => assertComplete('el requerimiento', c)).toThrow(
      /No se puede cerrar el requerimiento: falta evidencia de pruebas, manual de usuario, solicitud de pase a producción, acta de conformidad/,
    );
  });
});

describe('documentos mínimos de un ticket', () => {
  const now = new Date('2026-11-28T10:00:00Z');

  it('registro e informe de solución se deducen; la conformidad aún no es tácita', () => {
    const c = ticketChecklist(tk() as any, [], now);
    expect(c.items.map((i) => [i.code, i.state])).toEqual([
      ['REGISTRO', 'LISTO'],
      ['INFORME_SOLUCION', 'LISTO'],
      ['EVIDENCIA_CORRECCION', 'PENDIENTE'],
      ['CONFORMIDAD_CLIENTE', 'PENDIENTE'],
    ]);
  });

  it('a los 3 días en resuelto la conformidad es tácita; la del portal cuenta como del cliente', () => {
    const later = new Date('2026-11-30T10:00:00Z');
    expect(ticketChecklist(tk() as any, [], later).items[3]).toMatchObject({ state: 'LISTO', source: 'AUTO' });
    const c = ticketChecklist(tk() as any, [row('CONFORMIDAD_CLIENTE', 'LISTO', { byClient: true, note: 'Conforme' })] as any, now);
    expect(c.items[3]).toMatchObject({ state: 'LISTO', source: 'CLIENTE', detail: 'Conforme' });
  });

  it('un P1 pide además el informe del incidente', () => {
    const c = ticketChecklist(tk({ priority: 'P1' }) as any, [], now);
    expect(c.items.map((i) => i.code)).toContain('INFORME_INCIDENTE');
    expect(c.total).toBe(5);
  });

  it('lo automático no admite «no aplica» ni se puede forzar a mano', () => {
    const c = ticketChecklist(tk({ rootCause: null }) as any, [row('INFORME_SOLUCION', 'NO_APLICA'), row('REGISTRO', 'NO_APLICA')] as any, now);
    expect(c.items[1]).toMatchObject({ state: 'PENDIENTE', canMarkNotApplicable: false });
    expect(c.items[0]).toMatchObject({ state: 'LISTO' });
  });
});

describe('ticket reabierto', () => {
  it('una conformidad dada antes de la resolución vigente no cuenta', () => {
    const resolvedAt = new Date('2026-11-28T09:00:00Z');
    const old = row('CONFORMIDAD_CLIENTE', 'LISTO', { byClient: true, updatedAt: new Date('2026-11-20T09:00:00Z') });
    const c = ticketChecklist(tk({ resolvedAt }) as any, [old] as any, new Date('2026-11-28T10:00:00Z'));
    expect(c.items.find((i) => i.code === 'CONFORMIDAD_CLIENTE')!.state).toBe('PENDIENTE');
    const fresh = row('CONFORMIDAD_CLIENTE', 'LISTO', { byClient: true, updatedAt: new Date('2026-11-28T09:30:00Z') });
    expect(ticketChecklist(tk({ resolvedAt }) as any, [fresh] as any, new Date('2026-11-28T10:00:00Z')).items[3].state).toBe('LISTO');
  });
});
