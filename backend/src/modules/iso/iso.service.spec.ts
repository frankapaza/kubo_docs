import { FindOperator } from 'typeorm';

import { IsoService } from './iso.service';

function matches(value: unknown, cond: unknown): boolean {
  if (cond instanceof FindOperator) {
    if (cond.type === 'in') return (cond.value as unknown[]).some((x) => matches(value, x));
    if (cond.type === 'not') return !matches(value, cond.child ?? cond.value);
    throw new Error('operador no simulado: ' + cond.type);
  }
  return typeof cond === 'number' || typeof value === 'number' ? Number(value) === Number(cond) : value === cond;
}

function repo(rows: any[]) {
  let seq = rows.length;
  const where = (w: any = {}) => rows.filter((r) => Object.entries(w).every(([k, c]) => matches(r[k], c)));
  return {
    rows,
    find: jest.fn(async (o: any = {}) => {
      const list = where(o.where);
      const [[k, dir]] = Object.entries(o.order ?? { id: 'ASC' }) as [string, string][];
      return [...list].sort((a, b) => (dir === 'DESC' ? -1 : 1) * (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0));
    }),
    findOne: jest.fn(async (o: any = {}) => {
      const list = where(o.where);
      const [[k, dir]] = Object.entries(o.order ?? { id: 'ASC' }) as [string, string][];
      return [...list].sort((a, b) => (dir === 'DESC' ? -1 : 1) * (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0))[0] ?? null;
    }),
    count: jest.fn(async (o: any = {}) => where(o.where).length),
    create: jest.fn((x: any) => x),
    save: jest.fn(async (x: any) => {
      if (x.id && rows.find((r) => r.id === x.id)) Object.assign(rows.find((r) => r.id === x.id), x);
      else rows.push(Object.assign(x, { id: ++seq, createdAt: new Date(), updatedAt: new Date(), readAt: x.readAt ?? new Date() }));
      return x;
    }),
    update: jest.fn(async (w: any, patch: any) => {
      const hit = typeof w === 'object' ? where(w) : rows.filter((r) => r.id === w);
      for (const r of hit) Object.assign(r, patch);
      return { affected: hit.length };
    }),
    delete: jest.fn(async (w: any) => {
      for (const r of where(w)) rows.splice(rows.indexOf(r), 1);
    }),
  };
}

function make() {
  const r = {
    procedures: repo([]),
    versions: repo([]),
    reads: repo([]),
    statuses: repo([]),
    evidence: repo([]),
    audits: repo([]),
    ncs: repo([]),
    deliverables: repo([
      { id: 1, projectId: 5, correlative: 1, type: 'ACT-INI', name: 'Acta de inicio', status: 'APROBADO', versionMajor: 1, versionMinor: 0, updatedAt: new Date() },
      { id: 2, projectId: 6, correlative: 1, type: 'ACT-INI', name: 'Acta de inicio', status: 'FIRMADO', versionMajor: 1, versionMinor: 0, updatedAt: new Date() },
      { id: 3, projectId: 5, correlative: 3, type: 'DOC-ANA', name: 'Documento de análisis', status: 'BORRADOR', versionMajor: 0, versionMinor: 1, updatedAt: new Date() },
    ]),
    projects: repo([{ id: 5, code: 'COB', name: 'Cobranza' }, { id: 6, code: 'TCK', name: 'Tickets' }]),
    users: repo([{ id: 9, fullName: 'Ana Pérez', isActive: 1, role: 'ADMIN' }, { id: 10, fullName: 'Luis Rojas', isActive: 1, role: 'DEVELOPER' }]),
  };
  const svc = new IsoService(
    r.procedures as any, r.versions as any, r.reads as any, r.statuses as any, r.evidence as any,
    r.audits as any, r.ncs as any, r.deliverables as any, r.projects as any, r.users as any,
  );
  return { svc, ...r };
}

const STD = 'NTP-ISO/IEC 29110';

describe('IsoService · matriz', () => {
  it('la evidencia del expediente se calcula sola: aprobados en 2 proyectos → cumple; sin nada → no cumple', async () => {
    const t = make();
    const m = await t.svc.matrix(STD);
    const pm1 = m.find((x) => x.clause === 'PM.1')!;
    expect(pm1.autoEvidence).toMatchObject({ count: 2, projects: 2 });
    expect(pm1.suggested).toBe('CUMPLE');
    expect(pm1.autoEvidence.items[0].nomenclature).toMatch(/^KUBO-(COB|TCK)-0001-ACT-INI V1\.0$/);
    // Un análisis en borrador no cuenta como evidencia.
    expect(m.find((x) => x.clause === 'SI.2')!.suggested).toBe('NO_CUMPLE');
  });

  it('estado manual con nota obligatoria para «no cumple» y evidencias enlazadas', async () => {
    const t = make();
    await expect(t.svc.setStatus(STD, 'SI.2', 'NO_CUMPLE', '', 9)).rejects.toMatchObject({ status: 400 });
    await t.svc.setStatus(STD, 'SI.2', 'PARCIAL', 'Falta validar con el cliente', 9);
    await t.svc.addEvidence(STD, 'SI.2', { kind: 'NOTE', note: 'Historias revisadas en la reunión del 12/11' }, 9);
    await expect(t.svc.addEvidence(STD, 'SI.2', { kind: 'DELIVERABLE', deliverableId: 99 }, 9)).rejects.toMatchObject({ status: 404 });
    await expect(t.svc.setStatus(STD, 'ZZ.9', 'CUMPLE', '', 9)).rejects.toMatchObject({ status: 400 });
    const si2 = (await t.svc.matrix(STD)).find((x) => x.clause === 'SI.2')!;
    expect(si2).toMatchObject({ status: 'PARCIAL', statusNote: 'Falta validar con el cliente', suggested: 'PARCIAL' });
    expect(si2.evidence).toHaveLength(1);
  });
});

describe('IsoService · procedimientos', () => {
  it('versión de trabajo → aprobada como 1.0 → «leído» por cada persona; la siguiente es 1.1', async () => {
    const t = make();
    const { id, code } = await t.svc.createProcedure({ title: 'Gestión de incidencias', clause: 'PM.2' }, 9);
    expect(code).toBe('PR-01');
    await expect(t.svc.markRead(id, 10)).rejects.toMatchObject({ status: 409 });
    expect(await t.svc.approve(id, 9)).toMatchObject({ version: '1.0' });
    await t.svc.markRead(id, 10);
    await t.svc.markRead(id, 10);
    let p = await t.svc.getProcedure(id, 10);
    expect(p).toMatchObject({ status: 'VIGENTE', readByMe: true });
    expect(p.current!.version).toBe('1.0');
    expect(p.readers.map((r) => [r.name, !!r.readAt])).toEqual([['Ana Pérez', false], ['Luis Rojas', true]]);
    await t.svc.saveDraft(id, { contentMd: '## 1. Objetivo\n\nNuevo texto', changeNote: 'Se agrega el SLA' }, 9);
    p = await t.svc.getProcedure(id, 10);
    expect(p.draft!.version).toBe('1.1');
    expect(p.current!.version).toBe('1.0');
    await expect(t.svc.approve(id, 9)).resolves.toMatchObject({ version: '2.0' });
    // La versión nueva pide leer otra vez.
    expect((await t.svc.getProcedure(id, 10)).readByMe).toBe(false);
  });
});

describe('IsoService · no conformidades y auditorías', () => {
  it('ciclo completo con causa raíz y verificación de eficacia; cerrada no se modifica', async () => {
    const t = make();
    const { id, code } = await t.svc.createNonconformity({ type: 'MENOR', clause: 'SI.5', description: 'Pruebas sin informe en el proyecto COB' }, 9);
    expect(code).toBe('NC-0001');
    await t.svc.transitionNonconformity(id, 'EN_TRATAMIENTO');
    await expect(t.svc.transitionNonconformity(id, 'VERIFICACION')).rejects.toMatchObject({ status: 400 });
    await t.svc.updateNonconformity(id, { rootCause: 'No había plantilla', action: 'Plantilla INF-PRU obligatoria' });
    await t.svc.transitionNonconformity(id, 'VERIFICACION');
    await t.svc.updateNonconformity(id, { effectivenessNote: 'Los 3 proyectos siguientes tienen informe' });
    await t.svc.transitionNonconformity(id, 'CERRADA');
    await expect(t.svc.updateNonconformity(id, { action: 'x' })).rejects.toMatchObject({ status: 409 });
  });

  it('auditoría con hallazgos y cierre con resumen', async () => {
    const t = make();
    const a = await t.svc.createAudit({ plannedDate: '2026-12-10', scope: 'Procesos PM y SI', auditor: 'Auditor interno' }, 9);
    expect(a.code).toBe('AU-0001');
    await t.svc.createNonconformity({ auditId: a.id, type: 'OBSERVACION', description: 'Actas sin firma del cliente' }, 9);
    const list = await t.svc.listAudits();
    expect(list[0]).toMatchObject({ findings: 1, openFindings: 1 });
    expect((await t.svc.listNonconformities({ auditId: a.id }))[0].origin).toBe('AUDITORIA');
    await t.svc.updateAudit(a.id, { status: 'EJECUTADA' });
    await expect(t.svc.updateAudit(a.id, { status: 'CERRADA' })).rejects.toMatchObject({ status: 400 });
    await t.svc.updateAudit(a.id, { status: 'CERRADA', summary: 'Una observación; sin no conformidades mayores.' });
    await expect(t.svc.createAudit({ plannedDate: '10/12/2026', scope: 'x', auditor: 'y' }, 9)).rejects.toMatchObject({ status: 400 });
  });
});

describe('IsoService · revisión independiente', () => {
  it('auditoría: sigue PLANIFICADA → EJECUTADA → CERRADA, no se cierra sin resumen y cerrada no cambia', async () => {
    const t = make();
    const a = await t.svc.createAudit({ plannedDate: '2026-12-10', scope: 'PM', auditor: 'Interno' }, 9);
    await expect(t.svc.updateAudit(a.id, { status: 'CERRADA', summary: 'x' })).rejects.toMatchObject({ status: 409 });
    await t.svc.updateAudit(a.id, { status: 'EJECUTADA', summary: 'Resumen' });
    // Vaciar el resumen al cerrar no cuela: se valida el valor que se va a guardar.
    await expect(t.svc.updateAudit(a.id, { status: 'CERRADA', summary: '' })).rejects.toMatchObject({ status: 400 });
    await t.svc.updateAudit(a.id, { status: 'CERRADA' });
    await expect(t.svc.updateAudit(a.id, { summary: 'otro' })).rejects.toMatchObject({ status: 409 });
    await expect(t.svc.updateAudit(a.id, { status: 'PLANIFICADA' })).rejects.toMatchObject({ status: 409 });
    expect(t.audits.rows[0].summary).toBe('Resumen');
  });

  it('no conformidad: quien no dirige no toca la eficacia ni el responsable; causa y acción se fijan antes de verificar', async () => {
    const t = make();
    const { id } = await t.svc.createNonconformity({ description: 'x' }, 10);
    await expect(t.svc.updateNonconformity(id, { dueDate: '2026-12-01' }, false)).rejects.toMatchObject({ status: 403 });
    await t.svc.updateNonconformity(id, { rootCause: 'c', action: 'a' }, false);
    await t.svc.transitionNonconformity(id, 'EN_TRATAMIENTO');
    await t.svc.transitionNonconformity(id, 'VERIFICACION');
    await expect(t.svc.updateNonconformity(id, { rootCause: '' }, true)).rejects.toMatchObject({ status: 409 });
    await expect(t.svc.updateNonconformity(id, { effectivenessNote: 'ok' }, false)).rejects.toMatchObject({ status: 403 });
    await t.svc.updateNonconformity(id, { effectivenessNote: 'ok' }, true);
  });

  it('fechas y personas inválidas son 400/404, no 500; hallazgos solo en auditorías abiertas', async () => {
    const t = make();
    await expect(t.svc.createAudit({ plannedDate: '2026-13-45', scope: 'x', auditor: 'y' }, 9)).rejects.toMatchObject({ status: 400 });
    await expect(t.svc.createNonconformity({ description: 'x', dueDate: '2026-02-30' }, 9)).rejects.toMatchObject({ status: 400 });
    await expect(t.svc.createNonconformity({ description: 'x', responsibleUserId: 'abc' }, 9)).rejects.toMatchObject({ status: 400 });
    await expect(t.svc.createNonconformity({ description: 'x', responsibleUserId: 77 }, 9)).rejects.toMatchObject({ status: 404 });
    const a = await t.svc.createAudit({ plannedDate: '2026-12-10', scope: 'x', auditor: 'y' }, 9);
    await expect(t.svc.createNonconformity({ description: 'x', auditId: a.id }, 10, false)).rejects.toMatchObject({ status: 403 });
    await t.svc.updateAudit(a.id, { status: 'EJECUTADA', summary: 's' });
    await t.svc.updateAudit(a.id, { status: 'CERRADA' });
    await expect(t.svc.createNonconformity({ description: 'x', auditId: a.id }, 9, true)).rejects.toMatchObject({ status: 409 });
  });

  it('el código se reintenta si otra persona tomó el mismo al mismo tiempo', async () => {
    const t = make();
    const real = t.ncs.save.getMockImplementation()!;
    t.ncs.save.mockImplementationOnce(async () => {
      t.ncs.rows.push({ id: 50, code: 'NC-0001', status: 'ABIERTA' });
      throw Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' });
    });
    t.ncs.save.mockImplementation(real);
    const n = await t.svc.createNonconformity({ description: 'x' }, 9);
    expect(n.code).toBe('NC-0002');
  });

  it('un procedimiento obsoleto no se vuelve a aprobar; el borrador no se muestra a quien no dirige', async () => {
    const t = make();
    const { id } = await t.svc.createProcedure({ title: 'P' }, 9);
    await t.svc.approve(id, 9);
    await t.svc.saveDraft(id, { contentMd: 'nuevo' }, 9);
    expect((await t.svc.getProcedure(id, 10, false)).draft).toBeNull();
    expect((await t.svc.getProcedure(id, 9, true)).draft).not.toBeNull();
    await t.svc.markObsolete(id);
    await expect(t.svc.approve(id, 9)).rejects.toMatchObject({ status: 409 });
  });

  it('«leído por» cuenta solo al personal activo', async () => {
    const t = make();
    t.users.rows.push({ id: 11, fullName: 'Ex', isActive: 0, role: 'DEVELOPER' });
    const { id } = await t.svc.createProcedure({ title: 'P' }, 9);
    await t.svc.approve(id, 9);
    await t.svc.markRead(id, 11);
    await t.svc.markRead(id, 10);
    const [row] = await t.svc.listProcedures(10);
    expect(row).toMatchObject({ reads: 1, staff: 2 });
  });
});
