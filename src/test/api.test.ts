import { test } from 'node:test';
import assert from 'node:assert/strict';

import { DevDocsApi } from '../api.js';

type Call = { url: string; init: RequestInit };

function fakeFetch(status: number, body: unknown, calls: Call[] = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
}

const CLAVE = 'kdev_' + 'a'.repeat(43);

test('URL con barra final no duplica // y manda la clave en la cabecera', async () => {
  const calls: Call[] = [];
  const api = new DevDocsApi('https://docs.kuboti.com/', CLAVE, fakeFetch(200, { cliente: 'X' }, calls));
  await api.contexto();
  assert.equal(calls[0].url, 'https://docs.kuboti.com/api/v1/dev/contexto');
  assert.equal((calls[0].init.headers as Record<string, string>)['X-Kubo-Dev-Key'], CLAVE);
});

test('401 → mensaje de clave inválida o revocada', async () => {
  const api = new DevDocsApi('https://docs.kuboti.com', CLAVE, fakeFetch(401, { message: 'x' }));
  await assert.rejects(api.pendientes(), /Clave inválida o revocada/);
});

test('404 → no existe en este cliente/sistema', async () => {
  const api = new DevDocsApi('https://docs.kuboti.com', CLAVE, fakeFetch(404, { message: 'x' }));
  await assert.rejects(api.item('KB-0001'), /no existe en este cliente/i);
});

test('409 → el mensaje del servidor', async () => {
  const api = new DevDocsApi('https://docs.kuboti.com', CLAVE, fakeFetch(409, { message: 'Este ítem no está asignado a ti' }));
  await assert.rejects(api.estado('KB-0001', 'EN_ATENCION'), /no está asignado a ti/);
});

test('el código va escapado en la ruta', async () => {
  const calls: Call[] = [];
  const api = new DevDocsApi('https://docs.kuboti.com', CLAVE, fakeFetch(200, {}, calls));
  await api.nota('KB-0001/../x', 'hola');
  assert.equal(calls[0].url, 'https://docs.kuboti.com/api/v1/dev/items/KB-0001%2F..%2Fx/nota');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { texto: 'hola' });
});

test('sin clave falla al construir con un mensaje claro', () => {
  assert.throws(() => new DevDocsApi('https://docs.kuboti.com', ''), /DEVDOCS_DEV_KEY/);
});

test('adjunto pide /items/:code/adjuntos/:id', async () => {
  const calls: Call[] = [];
  const api = new DevDocsApi('https://docs.kuboti.com', CLAVE, fakeFetch(200, { id: 7 }, calls));
  await api.adjunto('KB-0016', 7);
  assert.equal(calls[0].url, 'https://docs.kuboti.com/api/v1/dev/items/KB-0016/adjuntos/7');
});

test('tomar, resolver y borrador van por POST a su ruta con su cuerpo', async () => {
  const calls: Call[] = [];
  const api = new DevDocsApi('https://docs.kuboti.com', CLAVE, fakeFetch(200, { ok: true }, calls));
  await api.tomar('KB-0016');
  await api.resolver('KB-0016', { solucion: 's', causaRaiz: 'c', accionCorrectiva: 'a' });
  await api.borrador('KB-0016', 'Hola');
  assert.deepEqual(
    calls.map((c) => [c.init.method, c.url.replace('https://docs.kuboti.com/api/v1/dev', '')]),
    [['POST', '/items/KB-0016/tomar'], ['POST', '/items/KB-0016/resolver'], ['POST', '/items/KB-0016/borrador']],
  );
  assert.deepEqual(JSON.parse(String(calls[1].init.body)), { solucion: 's', causaRaiz: 'c', accionCorrectiva: 'a' });
  assert.deepEqual(JSON.parse(String(calls[2].init.body)), { texto: 'Hola' });
});

test('entregar va por POST con evidencia y manual', async () => {
  const calls: Call[] = [];
  const api = new DevDocsApi('https://docs.kuboti.com', CLAVE, fakeFetch(200, { codigo: 'RQ-0045', estado: 'PRUEBAS', manualId: 3 }, calls));
  const r = await api.entregar('RQ-0045', { solucion: 's', comoProbar: 'p', manual: '# m' });
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].url, 'https://docs.kuboti.com/api/v1/dev/items/RQ-0045/entregar');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { solucion: 's', comoProbar: 'p', manual: '# m' });
  assert.equal(r.manualId, 3);
});

test('persona(q) consulta a quién se asignaría, con q codificado', async () => {
  const calls: Call[] = [];
  const api = new DevDocsApi('https://docs.kuboti.com', CLAVE, fakeFetch(200, { ok: true, nombre: 'Luis Gómez', correo: 'luis@kubo.pe' }, calls));
  assert.deepEqual(await api.persona('luis gómez&x=1'), { ok: true, nombre: 'Luis Gómez', correo: 'luis@kubo.pe' });
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].url, 'https://docs.kuboti.com/api/v1/dev/personas?q=' + encodeURIComponent('luis gómez&x=1'));
});

test('estado con motivo, asignar y responder llaman a sus rutas con el cuerpo esperado', async () => {
  const calls: Call[] = [];
  const api = new DevDocsApi('https://docs.kuboti.com', CLAVE, fakeFetch(200, { codigo: 'KB-0210', estado: 'X', asignadoA: 'Luis', ok: true }, calls));
  await api.estado('KB-0210', 'ESPERA_CLIENTE', 'Falta archivo');
  await api.asignar('KB-0210', 'luis@kubo.pe');
  await api.responder('KB-0210', 'Hola');
  await api.estado('KB-0210', 'EN_ATENCION');
  assert.deepEqual(calls.map((c) => [c.url.replace('https://docs.kuboti.com/api/v1/dev', ''), JSON.parse(String(c.init.body))]), [
    ['/items/KB-0210/estado', { estado: 'ESPERA_CLIENTE', motivo: 'Falta archivo' }],
    ['/items/KB-0210/asignar', { persona: 'luis@kubo.pe' }],
    ['/items/KB-0210/responder', { texto: 'Hola' }],
    ['/items/KB-0210/estado', { estado: 'EN_ATENCION' }],
  ]);
});
