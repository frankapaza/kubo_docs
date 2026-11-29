import { DevExpedienteService } from './dev-expediente.service';
import { DevPrincipal } from './dev-keys.service';

const dev = (over: Partial<DevPrincipal> = {}): DevPrincipal => ({
  keyId: 1,
  userId: 7,
  userName: 'Dev',
  repoId: 3,
  repoFullName: 'kubo/tickets',
  clientSystemId: 2,
  clientId: 4,
  clientName: 'Kubo',
  systemName: 'Tickets',
  projectId: 10,
  userRole: 'DEVELOPER',
  ...over,
});

function make(status = 'BORRADOR') {
  const project = { id: 10, code: 'CE-TICKET', name: 'Tickets', clientId: 4 };
  const deliverable = { id: 5, nomenclature: 'KUBO-CE-TICKET-0005-DOC-ANA V0.1', name: 'Análisis', status, statusLabel: status };
  const sections = [
    { key: 'obj', num: '1', title: 'Objetivo', body: 'viejo', status: 'OK' },
    { key: 'alc', num: '2', title: 'Alcance', body: 'se queda', status: 'OK' },
  ];
  const projects = { findByIdForUser: jest.fn(async () => project) };
  const expediente = { get: jest.fn(), saveDocument: jest.fn(async () => ({})) };
  const docs = {
    getDocument: jest.fn(async () => ({
      deliverable,
      saved: true,
      baseVersion: '0.1',
      documentVersion: '0.1',
      template: { source: 'GLOBAL', name: 'Análisis' },
      sections,
      attachments: [],
      attachmentsEditable: true,
    })),
    addAttachment: jest.fn(async () => ({ id: 99 })),
  };
  const svc = new DevExpedienteService(projects as never, expediente as never, docs as never);
  return { svc, projects, expediente, docs };
}

describe('DevExpedienteService', () => {
  it('sin proyecto vinculado responde 409 y explica dónde vincularlo', async () => {
    const t = make();
    await expect(t.svc.documento(dev({ projectId: null }), 5)).rejects.toMatchObject({ status: 409 });
  });

  it('entra con el acceso de la persona dueña de la clave', async () => {
    const t = make();
    await t.svc.documento(dev(), 5);
    expect(t.projects.findByIdForUser).toHaveBeenCalledWith(10, { id: 7, email: '', role: 'DEVELOPER' });
  });

  it('guarda solo las secciones enviadas, conserva las demás y marca la nota «vía Claude»', async () => {
    const t = make();
    await t.svc.guardar(dev(), 5, { secciones: [{ key: 'obj', body: 'nuevo' }], nota: 'primer borrador' });
    const [, id, merged, base, note, actor] = t.expediente.saveDocument.mock.calls[0] as unknown as [unknown, number, { key: string; body: string }[], string, string, number];
    expect(id).toBe(5);
    expect(merged.map((s) => [s.key, s.body])).toEqual([
      ['obj', 'nuevo'],
      ['alc', 'se queda'],
    ]);
    expect(base).toBe('0.1');
    expect(note).toBe('(vía Claude) primer borrador');
    expect(actor).toBe(7);
  });

  it('rechaza secciones que no existen y cuerpos que no son texto', async () => {
    const t = make();
    await expect(t.svc.guardar(dev(), 5, { secciones: [{ key: 'zzz', body: 'x' }] })).rejects.toMatchObject({ status: 400 });
    await expect(t.svc.guardar(dev(), 5, { secciones: [{ key: 'obj', body: 3 }] })).rejects.toMatchObject({ status: 400 });
    await expect(t.svc.guardar(dev(), 5, { secciones: [] })).rejects.toMatchObject({ status: 400 });
    expect(t.expediente.saveDocument).not.toHaveBeenCalled();
  });

  it.each(['EN_REVISION', 'APROBADO', 'FIRMADO', 'NO_APLICA'])('no redacta un entregable %s', async (status) => {
    const t = make(status);
    await expect(t.svc.guardar(dev(), 5, { secciones: [{ key: 'obj', body: 'x' }] })).rejects.toMatchObject({ status: 409 });
    await expect(t.svc.adjuntarImagen(dev(), 5, { seccion: 'obj', base64: 'aGVsbG8=' })).rejects.toMatchObject({ status: 409 });
  });

  it('adjunta una imagen en base64 (acepta data URL) y rechaza la vacía o la de más de 5 MB', async () => {
    const t = make('PENDIENTE');
    await t.svc.adjuntarImagen(dev(), 5, { seccion: 'obj', leyenda: 'Prueba 1', base64: 'data:image/png;base64,aGVsbG8=' });
    const call = t.docs.addAttachment.mock.calls[0] as unknown as [unknown, number, { sectionKey: string; caption: string }, { buffer: Buffer }, number];
    expect(call[2]).toMatchObject({ sectionKey: 'obj', caption: 'Prueba 1' });
    expect(call[3].buffer.toString()).toBe('hello');
    await expect(t.svc.adjuntarImagen(dev(), 5, { seccion: 'obj', base64: '' })).rejects.toMatchObject({ status: 400 });
    await expect(t.svc.adjuntarImagen(dev(), 5, { seccion: 'obj', base64: 'A'.repeat(7_100_000) })).rejects.toMatchObject({ status: 400 });
  });
});
