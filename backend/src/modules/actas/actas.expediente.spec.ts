import { ActasService } from './actas.service';

/** «Llevar al expediente»: entregable correcto, nomenclatura en el PDF, aprobado y firmado. */
function make(opts: { title?: string; status?: string; workType?: string | null; sigs?: any[]; linked?: number | null; iniStatus?: string } = {}) {
  const acta: any = {
    id: 3,
    meetingId: 10,
    status: opts.status ?? 'EXPORTED',
    version: 2,
    approvedAt: new Date('2026-11-20T10:00:00Z'),
    approvedBy: 9,
    createdAt: new Date('2026-11-19T10:00:00Z'),
    generatedFromTranscription: 1,
    deliverableId: opts.linked ?? null,
  };
  const repo = { findOne: jest.fn(async () => acta), save: jest.fn(async (x: any) => x) };
  const signatures = {
    find: jest.fn(async () => opts.sigs ?? []),
    createQueryBuilder: () => ({ addSelect: () => ({ where: () => ({ orderBy: () => ({ getMany: async () => opts.sigs ?? [] }) }) }) }),
  };
  const pdf = { renderWith: jest.fn(async () => Buffer.from('%PDF-1.7 acta')) };
  const meetings = { findByIdOrFail: jest.fn(async () => ({ id: 10, projectId: 5, title: opts.title ?? 'Seguimiento semanal' })) };
  const project: any = { id: 5, code: 'COB', name: 'Cobranza', workType: opts.workType === undefined ? 'AGIL' : opts.workType };
  const projects = { findByIdForUser: jest.fn(async () => project), findById: jest.fn(async () => project) };
  const ini = { id: 1, type: 'ACT-INI', fromCatalog: true, status: opts.iniStatus ?? 'PENDIENTE', version: null, correlative: 1 };
  const reu = { id: 21, type: 'ACT-REU', fromCatalog: false, status: 'PENDIENTE', version: null, correlative: 21 };
  const expediente = {
    get: jest.fn(async () => ({ deliverables: [ini, { ...reu, id: 30, correlative: 30, version: '1.0', status: 'FIRMADO' }] })),
    add: jest.fn(async () => reu),
    upload: jest.fn(async () => ({})),
    submit: jest.fn(async () => ({})),
    approve: jest.fn(async (_p: any, id: number) => ({ id, status: 'APROBADO' })),
    sign: jest.fn(async (_p: any, id: number) => ({ id, status: 'FIRMADO' })),
  };
  const users = { findOne: jest.fn(async () => ({ id: 9, fullName: 'Ana Pérez' })) };
  const workspace = { get: jest.fn(async () => null), getLogoBuffer: jest.fn(async () => null) };
  const annexes = { withImages: jest.fn(async () => []) };
  const none = {} as any;
  const svc = new (ActasService as any)(
    repo, signatures, none, pdf, meetings, none, none, none, projects, none, none, none, workspace, none, none, annexes, none, expediente, users,
  ) as ActasService;
  return { svc, acta, expediente, pdf, project };
}

const LEAD: any = { id: 9, role: 'PRODUCT_OWNER' };

describe('ActasService · llevar al expediente', () => {
  it('una reunión cualquiera crea un acta de reunión, con nomenclatura V1.0 en el PDF, y la deja aprobada', async () => {
    const t = make();
    const r = await t.svc.sendToExpediente(3, LEAD);
    expect(t.expediente.add).toHaveBeenCalledWith(t.project, 'ACT-REU', 'Acta de reunión · Seguimiento semanal');
    expect(r.nomenclature).toBe('KUBO-COB-0021-ACT-REU V1.0');
    const ctx = (t.pdf.renderWith.mock.calls[0] as any)[0];
    expect(ctx.nomenclature).toBe('KUBO-COB-0021-ACT-REU V1.0');
    expect(ctx.history.map((h: any) => [h.action, h.actor])).toEqual([
      ['Elaborado', 'Asistente IA de Kubo Platform'],
      ['Aprobado', 'Ana Pérez'],
    ]);
    expect((t.expediente.upload.mock.calls[0] as any)[2].filename).toBe('KUBO-COB-0021-ACT-REU V1.0.pdf');
    expect(t.expediente.approve).toHaveBeenCalled();
    expect(t.expediente.sign).not.toHaveBeenCalled();
    expect(t.acta.deliverableId).toBe(21);
  });

  it('una reunión de inicio usa el acta de inicio del catálogo; con todas las firmas, queda firmada', async () => {
    const sigs = [
      { method: 'IN_PERSON', signerName: 'Luis', signedAt: new Date(), emailConfirmedAt: null },
      { method: 'EMAIL', signerName: 'Rosa', signedAt: new Date(), emailConfirmedAt: new Date() },
    ];
    const t = make({ title: 'Reunión de inicio del proyecto', sigs });
    const r = await t.svc.sendToExpediente(3, LEAD);
    expect(t.expediente.add).not.toHaveBeenCalled();
    expect(r.nomenclature).toBe('KUBO-COB-0001-ACT-INI V1.0');
    expect(t.expediente.sign).toHaveBeenCalled();
    const ctx = (t.pdf.renderWith.mock.calls[0] as any)[0];
    expect(ctx.history.filter((h: any) => h.action === 'Firmado').map((h: any) => h.actor)).toEqual(['Luis', 'Rosa']);
  });

  it('una firma por correo sin confirmar no deja el entregable como firmado', async () => {
    const t = make({ sigs: [{ method: 'EMAIL', signerName: 'Rosa', signedAt: new Date(), emailConfirmedAt: null }] });
    await t.svc.sendToExpediente(3, LEAD);
    expect(t.expediente.sign).not.toHaveBeenCalled();
  });

  it('llevarla otra vez sube la siguiente versión al mismo entregable', async () => {
    const t = make({ linked: 30 });
    const r = await t.svc.sendToExpediente(3, LEAD);
    expect(t.expediente.add).not.toHaveBeenCalled();
    expect(r.nomenclature).toBe('KUBO-COB-0030-ACT-REU V2.0');
  });

  it('pide acta aprobada, expediente iniciado y un rol que dirija el proyecto', async () => {
    await expect(make({ status: 'DRAFT' }).svc.sendToExpediente(3, LEAD)).rejects.toMatchObject({ status: 400 });
    await expect(make({ workType: null }).svc.sendToExpediente(3, LEAD)).rejects.toThrow(/tipo de trabajo/);
    await expect(make().svc.sendToExpediente(3, { id: 2, role: 'DEVELOPER' } as any)).rejects.toMatchObject({ status: 403 });
    await expect(make({ iniStatus: 'NO_APLICA' }).svc.sendToExpediente(3, LEAD, 'ACT_INI')).rejects.toThrow(/no aplica/);
  });
});
