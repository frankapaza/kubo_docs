import { FindOperator } from 'typeorm';

import { MinimumDocsService } from './minimum-docs.service';

function matches(value: unknown, cond: unknown): boolean {
  if (cond instanceof FindOperator) {
    if (cond.type === 'in') return (cond.value as unknown[]).some((x) => matches(value, x));
    if (cond.type === 'not') return !matches(value, cond.child ?? cond.value);
    throw new Error('operador no simulado: ' + cond.type);
  }
  return typeof cond === 'number' || typeof value === 'number' ? Number(value) === Number(cond) : value === cond;
}

function fakeRepo(rows: any[]) {
  let seq = 100;
  const where = (w: any = {}) => rows.filter((r) => Object.entries(w).every(([k, c]) => matches(r[k], c)));
  return {
    rows,
    find: jest.fn(async (o: any = {}) => where(o.where)),
    findOne: jest.fn(async (o: any) => where(o.where)[0] ?? null),
    save: jest.fn(async (x: any) => {
      const existing = x.id ? rows.find((r) => r.id === x.id) : null;
      if (existing) Object.assign(existing, x, { updatedAt: new Date() });
      else rows.push({ ...x, id: ++seq, updatedAt: new Date() });
      return x;
    }),
    delete: jest.fn(async (w: any) => {
      for (const r of where(w)) rows.splice(rows.indexOf(r), 1);
    }),
  };
}

const PDF = Buffer.from('%PDF-1.7\n' + 'x'.repeat(100));

function make() {
  const docs = fakeRepo([]);
  const workItems = fakeRepo([
    { id: 1, clientId: 3, code: 'RQ-0045', title: 'Exportar a Excel', status: 'PRUEBAS', priority: 'ALTA', descriptionMd: 'Exportar', acceptanceCriteria: ['Descarga'], dueDate: '2026-12-15' },
    { id: 2, clientId: 3, code: 'RQ-0039', title: 'Carga masiva', status: 'CERRADO', priority: 'MEDIA', descriptionMd: null, acceptanceCriteria: null, dueDate: null },
  ]);
  const attachments = fakeRepo([{ id: 9, workItemId: 1, kind: 'ACTA_CONFORMIDAD', status: 'VIGENTE' }]);
  const tickets = fakeRepo([
    { id: 7, clientId: 3, code: 'KB-0210', subject: 'Caída de pagos', status: 'RESUELTO', priority: 'P1', resolvedAt: new Date(), resolutionMd: 'ok', rootCause: 'x', correctiveAction: 'y' },
    { id: 8, clientId: 4, code: 'KB-0300', subject: 'Otro cliente', status: 'RESUELTO', priority: 'P3', resolvedAt: new Date(), resolutionMd: 'ok', rootCause: 'x', correctiveAction: 'y' },
  ]);
  const files = new Map<string, Buffer>();
  const storage = {
    save: jest.fn(async (b: Buffer, k: string) => void files.set(k, b)),
    remove: jest.fn(async (k: string) => void files.delete(k)),
    createReadStream: jest.fn(),
  };
  const svc = new MinimumDocsService(docs as any, workItems as any, attachments as any, tickets as any, storage as any);
  return { svc, docs, files, storage };
}

describe('MinimumDocsService', () => {
  it('requerimiento: deduce especificación, aprobación y acta; lo demás se marca con archivo o nota', async () => {
    const t = make();
    let c = await t.svc.workItemChecklist(1);
    expect(c.missing).toEqual(['Evidencia de pruebas', 'Manual de usuario', 'Solicitud de pase a producción']);
    c = await t.svc.mark('WORK_ITEM', 1, 'EVIDENCIA_PRUEBAS', { status: 'LISTO', file: { buffer: PDF, filename: 'pruebas.pdf' } }, 5);
    c = await t.svc.mark('WORK_ITEM', 1, 'MANUAL_USUARIO', { status: 'NO_APLICA', note: 'No cambia la pantalla' }, 5);
    c = await t.svc.mark('WORK_ITEM', 1, 'PASE_PRODUCCION', { status: 'LISTO', note: 'Ticket de pase en el tablero' }, 5);
    expect(c).toMatchObject({ done: 5, total: 5, missing: [] });
    await expect(t.svc.assertWorkItemClosable(1)).resolves.toBeUndefined();
    expect(c.items.find((i) => i.code === 'EVIDENCIA_PRUEBAS')).toMatchObject({ source: 'MANUAL', filename: 'pruebas.pdf' });
    expect(t.files.size).toBe(1);
  });

  it('validaciones: motivo para «no aplica», evidencia o nota para «listo», nada a mano en lo automático', async () => {
    const t = make();
    await expect(t.svc.mark('WORK_ITEM', 1, 'MANUAL_USUARIO', { status: 'NO_APLICA', note: ' ' }, 5)).rejects.toMatchObject({ status: 400 });
    await expect(t.svc.mark('WORK_ITEM', 1, 'EVIDENCIA_PRUEBAS', { status: 'LISTO' }, 5)).rejects.toMatchObject({ status: 400 });
    await expect(t.svc.mark('TICKET', 7, 'REGISTRO', { status: 'NO_APLICA', note: 'x' }, 5)).rejects.toThrow(/se completa solo/);
    await expect(t.svc.mark('WORK_ITEM', 1, 'NO_EXISTE', { status: 'LISTO', note: 'x' }, 5)).rejects.toMatchObject({ status: 400 });
    await expect(t.svc.mark('WORK_ITEM', 99, 'EVIDENCIA_PRUEBAS', { status: 'LISTO', note: 'x' }, 5)).rejects.toMatchObject({ status: 404 });
    await expect(
      t.svc.mark('WORK_ITEM', 1, 'EVIDENCIA_PRUEBAS', { status: 'LISTO', file: { buffer: Buffer.from('MZ ejecutable'), filename: 'x.pdf' } }, 5),
    ).rejects.toMatchObject({ status: 415 });
  });

  it('volver a pendiente borra la marca y su archivo; reemplazar la evidencia borra la anterior', async () => {
    const t = make();
    await t.svc.mark('WORK_ITEM', 1, 'EVIDENCIA_PRUEBAS', { status: 'LISTO', file: { buffer: PDF, filename: 'a.pdf' } }, 5);
    await t.svc.mark('WORK_ITEM', 1, 'EVIDENCIA_PRUEBAS', { status: 'LISTO', file: { buffer: PDF, filename: 'b.pdf' } }, 5);
    expect(t.files.size).toBe(1);
    const c = await t.svc.reset('WORK_ITEM', 1, 'EVIDENCIA_PRUEBAS');
    expect(c.items.find((i) => i.code === 'EVIDENCIA_PRUEBAS')!.state).toBe('PENDIENTE');
    expect(t.files.size).toBe(0);
  });

  it('ticket P1: el cliente confirma desde el portal; otro cliente no lo alcanza', async () => {
    const t = make();
    let c = await t.svc.ticketChecklist(7);
    expect(c.missing).toEqual(['Evidencia de la corrección', 'Conformidad del cliente', 'Informe del incidente (P1)']);
    c = await t.svc.clientConfirm(7, 3, 44, null);
    expect(c.items.find((i) => i.code === 'CONFORMIDAD_CLIENTE')).toMatchObject({ state: 'LISTO', source: 'CLIENTE' });
    await expect(t.svc.clientConfirm(7, 4, 45, null)).rejects.toMatchObject({ status: 404 });
    await expect(t.svc.assertTicketClosable(7)).rejects.toMatchObject({ status: 409 });
  });

  it('resumen del cliente: solo lo abierto, con su avance', async () => {
    const t = make();
    const list = await t.svc.clientSummary(3);
    expect(list.map((x) => [x.type, x.code, `${x.done}/${x.total}`])).toEqual([
      ['RQ', 'RQ-0045', '3/6'],
      ['TICKET', 'KB-0210', '2/5'],
    ]);
  });
});

describe('MinimumDocsService · revisión', () => {
  it('al reabrir se borran la conformidad y la evidencia (y su archivo)', async () => {
    const t = make();
    await t.svc.mark('TICKET', 7, 'EVIDENCIA_CORRECCION', { status: 'LISTO', file: { buffer: PDF, filename: 'ok.pdf' } }, 5);
    await t.svc.clientConfirm(7, 3, 44, null);
    expect(t.docs.rows).toHaveLength(2);
    await t.svc.onTicketReopened(7);
    expect(t.docs.rows).toHaveLength(0);
    expect(t.files.size).toBe(0);
  });

  it('el portal no alcanza un ticket interno (monitoreo) del mismo cliente', async () => {
    const t = make();
    (t as any).svc['tickets'].rows.push({ id: 9, clientId: 3, origin: 'MONITOREO', status: 'RESUELTO', priority: 'P3', resolvedAt: new Date() });
    await expect(t.svc.clientConfirm(9, 3, 44, null)).rejects.toMatchObject({ status: 404 });
  });
});

describe('MinimumDocsService · conformidad en el portal', () => {
  it('el portal sabe que ya confirmó (el botón no reaparece al recargar); otro cliente no lo ve', async () => {
    const t = make();
    await expect(t.svc.clientConformity(7, 3)).resolves.toMatchObject({ confirmed: false, confirmedAt: null });
    await t.svc.clientConfirm(7, 3, 44, null);
    const r = await t.svc.clientConformity(7, 3);
    expect(r.confirmed).toBe(true);
    await expect(t.svc.clientConformity(7, 4)).rejects.toMatchObject({ status: 404 });
  });

  it('una marca del equipo no cuenta como confirmación del cliente', async () => {
    const t = make();
    await t.svc.mark('TICKET', 7, 'CONFORMIDAD_CLIENTE', { status: 'LISTO', note: 'llamada telefónica' }, 5);
    await expect(t.svc.clientConformity(7, 3)).resolves.toMatchObject({ confirmed: false });
  });

  it('los documentos condicionales se activan con «ocurrió» y motivo; los demás no', async () => {
    const t = make();
    await expect(t.svc.mark('WORK_ITEM', 1, 'SOLICITUD_CAMBIO', { status: 'OCURRIO' }, 5)).rejects.toMatchObject({ status: 400 });
    await expect(t.svc.mark('WORK_ITEM', 1, 'EVIDENCIA_PRUEBAS', { status: 'OCURRIO', note: 'x' }, 5)).rejects.toMatchObject({ status: 400 });
    const c = await t.svc.mark('WORK_ITEM', 1, 'SOLICITUD_CAMBIO', { status: 'OCURRIO', note: 'Se movió la fecha' }, 5);
    expect(c.items.find((i) => i.code === 'SOLICITUD_CAMBIO')).toMatchObject({ state: 'PENDIENTE', detail: 'Se movió la fecha' });
    expect(c.missing).toContain('Solicitud de cambio');
  });
});
