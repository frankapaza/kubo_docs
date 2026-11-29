import { FindOperator } from 'typeorm';

import { DeliverableSignaturesService, decodeSignaturePng } from './deliverable-signatures.service';

// PNG 1×1 válido.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function matches(value: unknown, cond: unknown): boolean {
  if (cond instanceof FindOperator) {
    if (cond.type === 'isNull') return value == null;
    if (cond.type === 'not') return !matches(value, cond.child ?? cond.value);
    throw new Error('operador no simulado: ' + cond.type);
  }
  return typeof cond === 'number' || typeof value === 'number' ? Number(value) === Number(cond) : value === cond;
}

function make(deliverable: Record<string, unknown> = {}) {
  const rows: any[] = [];
  let seq = 0;
  const where = (w: any = {}) => rows.filter((r) => Object.entries(w).every(([k, c]) => matches(r[k], c)));
  const repo = {
    rows,
    find: jest.fn(async (o: any = {}) => where(o.where)),
    findOne: jest.fn(async (o: any = {}) => where(o.where)[0] ?? null),
    create: jest.fn((x: any) => x),
    save: jest.fn(async (x: any) => {
      rows.push(Object.assign(x, { id: ++seq, createdAt: new Date() }));
      return x;
    }),
    update: jest.fn(async (w: any, patch: any) => {
      const hit = where(w);
      for (const r of hit) Object.assign(r, patch);
      return { affected: hit.length };
    }),
    delete: jest.fn(async (w: any) => {
      for (const r of where(w)) rows.splice(rows.indexOf(r), 1);
    }),
  };
  const d = { id: 7, projectId: 3, correlative: 5, type: 'ACT-CAP', name: 'Acta de capacitación', status: 'APROBADO', versionMajor: 1, versionMinor: 0, ...deliverable };
  const project = { id: 3, code: 'CE-TICKET', name: 'Tickets' };
  const expediente = {
    deliverableOf: jest.fn(async () => d),
    loadDocument: jest.fn(async () => ({ deliverable: { current: 'DOCUMENT' }, sections: [{ key: 'a' }] })),
    renderDocumentPdf: jest.fn(async () => ({ buffer: Buffer.from('%PDF'), filename: 'x.pdf' })),
  };
  const email = { send: jest.fn(async () => undefined) };
  const svc = new DeliverableSignaturesService(
    repo as never,
    { findOne: jest.fn(async () => d) } as never,
    { findOne: jest.fn(async () => project) } as never,
    expediente as never,
    email as never,
    { get: () => 'https://docs.kuboti.com' } as never,
  );
  return { svc, repo, d, project, email };
}

const token = (t: ReturnType<typeof make>) => {
  const html = (t.email.send.mock.calls.at(-1) as unknown as [{ html: string }])[0].html;
  return /firmar-entregable\/([\w-]+)/.exec(html)![1];
};

describe('DeliverableSignaturesService', () => {
  it('rechaza un trazo que no es PNG', () => {
    expect(() => decodeSignaturePng('data:image/png;base64,aGVsbG8=')).toThrow();
    expect(decodeSignaturePng(PNG).length).toBeGreaterThan(0);
  });

  it('solo capacitación y prototipos, y solo con el documento aprobado', async () => {
    await expect(make({ type: 'DOC-ANA' }).svc.signInPerson({} as never, 7, { signerName: 'A', signaturePng: PNG }, 9)).rejects.toMatchObject({ status: 400 });
    await expect(make({ status: 'BORRADOR' }).svc.signInPerson({} as never, 7, { signerName: 'A', signaturePng: PNG }, 9)).rejects.toMatchObject({ status: 409 });
  });

  it('firma presencial queda registrada en la versión aprobada', async () => {
    const t = make();
    const r = await t.svc.signInPerson({} as never, 7, { signerName: 'Ana Pérez', signerRole: 'Usuaria', signaturePng: PNG }, 9);
    expect(r.signatures).toMatchObject([{ signerName: 'Ana Pérez', method: 'IN_PERSON', status: 'FIRMADA', version: '1.0' }]);
    expect(t.repo.rows[0].signatureHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('firma a distancia: correo de «usted», enlace de un solo uso', async () => {
    const t = make({ type: 'ACT-APRO', name: 'Acta de aprobación de prototipos' });
    await t.svc.requestRemote({ ...t.project } as never, 7, { signerName: 'Luis Rojas', signerEmail: 'luis@cliente.pe' }, 9);
    const sent = (t.email.send.mock.calls[0] as unknown as [{ subject: string; html: string }])[0];
    expect(sent.subject).toBe('Solicitud de firma: Acta de aprobación de prototipos');
    expect(sent.html).toMatch(/Le solicitamos/);
    const tk = token(t);
    expect(await t.svc.previewByToken(tk)).toMatchObject({ signerName: 'Luis Rojas', nomenclature: 'KUBO-CE-TICKET-0005-ACT-CAP V1.0'.replace('ACT-CAP', 'ACT-APRO') });
    await t.svc.signByToken(tk, { signaturePng: PNG, signerDocument: '12345678' }, '1.2.3.4');
    expect(t.repo.rows[0]).toMatchObject({ signerDocument: '12345678', ipAddress: '1.2.3.4', tokenHash: null });
    await expect(t.svc.signByToken(tk, { signaturePng: PNG }, null)).rejects.toMatchObject({ status: 404 });
  });

  it('si no sale el correo no queda una firma pendiente; correo inválido es 400', async () => {
    const t = make();
    t.email.send.mockRejectedValueOnce(new Error('smtp'));
    await expect(t.svc.requestRemote({} as never, 7, { signerName: 'X', signerEmail: 'x@y.pe' }, 9)).rejects.toThrow('smtp');
    expect(t.repo.rows).toHaveLength(0);
    await expect(t.svc.requestRemote({} as never, 7, { signerName: 'X', signerEmail: 'no-es-correo' }, 9)).rejects.toMatchObject({ status: 400 });
  });

  it('un enlace vencido o de una versión anterior ya no sirve', async () => {
    const t = make();
    await t.svc.requestRemote({} as never, 7, { signerName: 'X', signerEmail: 'x@y.pe' }, 9);
    const tk = token(t);
    t.repo.rows[0].tokenExpiresAt = new Date(Date.now() - 1000);
    await expect(t.svc.previewByToken(tk)).rejects.toMatchObject({ status: 410 });
    t.repo.rows[0].tokenExpiresAt = new Date(Date.now() + 86_400_000);
    t.d.versionMinor = 1;
    await expect(t.svc.signByToken(tk, { signaturePng: PNG }, null)).rejects.toMatchObject({ status: 410 });
  });

  it('una firma registrada no se borra; una pendiente sí', async () => {
    const t = make();
    await t.svc.signInPerson({} as never, 7, { signerName: 'A', signaturePng: PNG }, 9);
    await t.svc.requestRemote({} as never, 7, { signerName: 'B', signerEmail: 'b@y.pe' }, 9);
    await expect(t.svc.cancel({} as never, 7, 1)).rejects.toMatchObject({ status: 409 });
    const r = await t.svc.cancel({} as never, 7, 2);
    expect(r.signatures).toHaveLength(1);
  });
});

describe('DeliverableSignaturesService · revisión', () => {
  it('solo se firma el documento redactado en la plataforma (no un archivo subido después)', async () => {
    const t = make();
    (t as any).svc['expediente'].loadDocument = jest.fn(async () => ({ deliverable: { current: 'FILE' }, sections: [{ key: 'a' }] }));
    await expect(t.svc.signInPerson({} as never, 7, { signerName: 'A', signaturePng: PNG }, 9)).rejects.toMatchObject({ status: 409 });
    (t as any).svc['expediente'].loadDocument = jest.fn(async () => ({ deliverable: { current: 'DOCUMENT' }, sections: null }));
    await expect(t.svc.signInPerson({} as never, 7, { signerName: 'A', signaturePng: PNG }, 9)).rejects.toMatchObject({ status: 409 });
  });

  it('el PDF del enlace público no muestra las firmas ni las notas internas de otros', async () => {
    const t = make();
    await t.svc.requestRemote({} as never, 7, { signerName: 'X', signerEmail: 'x@y.pe' }, 9);
    const tk = token(t);
    await t.svc.pdfByToken(tk);
    expect((t as any).svc['expediente'].renderDocumentPdf).toHaveBeenCalledWith(expect.anything(), 7, { forExternalSigner: true });
  });
});
