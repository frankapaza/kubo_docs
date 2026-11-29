import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DevDocsApi } from '../api.js';
import { formatEntregable, formatExpediente, readImage } from '../expediente.js';

const CLAVE = 'kdev_' + 'a'.repeat(43);
type Call = { url: string; init: RequestInit };
function fakeFetch(status: number, body: unknown, calls: Call[] = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
}

test('guardar un entregable hace PUT con las secciones y la baseVersion', async () => {
  const calls: Call[] = [];
  const api = new DevDocsApi('https://docs.kuboti.com', CLAVE, fakeFetch(200, { nomenclatura: 'X', estadoTexto: 'Borrador' }, calls));
  await api.guardarEntregable(5, { secciones: [{ key: 'obj', body: 'hola' }], baseVersion: '0.1', nota: 'n' });
  assert.equal(calls[0].url, 'https://docs.kuboti.com/api/v1/dev/expediente/5');
  assert.equal(calls[0].init.method, 'PUT');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { secciones: [{ key: 'obj', body: 'hola' }], baseVersion: '0.1', nota: 'n' });
});

test('el 404 del expediente usa el mensaje del servidor, no el de tickets', async () => {
  const api = new DevDocsApi('https://docs.kuboti.com', CLAVE, fakeFetch(404, { message: 'Entregable no encontrado' }));
  await assert.rejects(api.entregable(9), /Entregable no encontrado/);
});

test('el 409 sin proyecto vinculado llega tal cual al modelo', async () => {
  const api = new DevDocsApi('https://docs.kuboti.com', CLAVE, fakeFetch(409, { message: 'no está vinculado a un proyecto' }));
  await assert.rejects(api.expediente(), /no está vinculado a un proyecto/);
});

test('el expediente se agrupa por fase y marca lo redactable', () => {
  const txt = formatExpediente({
    proyecto: { id: 1, codigo: 'CE-TICKET', nombre: 'Tickets', tipoDeTrabajo: null },
    resumen: {},
    entregables: [
      { id: 1, nomenclatura: 'A', tipo: 'ACT-INI', nombre: 'Acta de inicio', fase: 'Inicio', obligatorio: true, estado: 'FIRMADO', estadoTexto: 'Firmado', version: '1.0', redactable: false },
      { id: 2, nomenclatura: 'B', tipo: 'DOC-ANA', nombre: 'Análisis', fase: 'Análisis', obligatorio: true, estado: 'PENDIENTE', estadoTexto: 'Pendiente', version: null, redactable: true },
    ],
  });
  assert.match(txt, /## Inicio\n- #1 ACT-INI/);
  assert.match(txt, /- #2 ✎ DOC-ANA/);
});

test('un entregable muestra cada sección con su key', () => {
  const txt = formatEntregable({
    id: 2, nomenclatura: 'B', nombre: 'Análisis', estado: 'PENDIENTE', estadoTexto: 'Pendiente', redactable: true, guardadoEnPlataforma: false,
    baseVersion: null, plantilla: 'Análisis',
    secciones: [{ key: 'obj', num: '1', title: 'Objetivo', body: '[Completar] objetivo', estado: 'EMPTY' }],
    imagenes: [],
  });
  assert.match(txt, /### 1\. \[obj\]\n<<<DATOS_DEL_CLIENTE/);
  assert.match(txt, /Aún no se redactó/);
});

test('readImage acepta PNG y rechaza otros tipos', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kdev-img-'));
  const png = join(dir, 'prueba.png');
  writeFileSync(png, Buffer.from('abc'));
  assert.equal(readImage(png).base64, Buffer.from('abc').toString('base64'));
  const txt = join(dir, 'x.txt');
  writeFileSync(txt, 'x');
  assert.throws(() => readImage(txt), /PNG, JPG o WebP/);
  assert.throws(() => readImage(join(dir, 'no.png')), /No encuentro/);
});
