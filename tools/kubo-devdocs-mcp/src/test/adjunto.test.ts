import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { adjuntoResult, nombreSeguro } from '../adjunto.js';

const png = { id: 77, nombre: 'Captura 2026-11-19.png', tipo: 'image/png', tamanoBytes: 3, base64: Buffer.from('abc').toString('base64') };

test('una imagen se devuelve como imagen para que Claude la vea', () => {
  const r = adjuntoResult('KB-0016', png, mkdtempSync(join(tmpdir(), 'kdev-')));
  const img = r.content.find((c) => c.type === 'image');
  assert.ok(img && img.type === 'image');
  assert.equal(img.mimeType, 'image/png');
  assert.equal(img.data, png.base64);
});

test('un PDF se guarda en la carpeta temporal y se devuelve su ruta', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kdev-'));
  const r = adjuntoResult('KB-0016', { ...png, nombre: 'informe.pdf', tipo: 'application/pdf' }, dir);
  const txt = r.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
  const ruta = join(dir, 'KB-0016-77-informe.pdf');
  assert.ok(txt.includes(ruta), txt);
  assert.equal(readFileSync(ruta, 'utf8'), 'abc');
});

test('un nombre con rutas o caracteres raros no sale de la carpeta', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kdev-'));
  const n = nombreSeguro('..\..//etc/pass:wd?.pdf');
  assert.ok(!/[\/:?*"<>|]/.test(n), n);
  assert.ok(!n.startsWith('.'), n);
  const r = adjuntoResult('KB-0016', { ...png, nombre: '../../x.pdf', tipo: 'application/pdf' }, dir);
  const txt = r.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
  const m = txt.match(/Guardado en: (.+)$/m);
  assert.ok(m, txt);
  assert.equal(dirname(m![1].trim()), dir);
});

test('un Word trae su texto: Claude lo lee sin abrir el .docx', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kdev-'));
  const r = adjuntoResult(
    'RQ-0045',
    { ...png, id: 41, nombre: 'espec.docx', tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', texto: 'Objetivo\nExportar pagos' },
    dir,
  );
  const txt = r.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
  assert.match(txt, /Exportar pagos/);
  assert.match(txt, /DATOS_DEL_CLIENTE/);
});
