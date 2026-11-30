import { test } from 'node:test';
import assert from 'node:assert/strict';

import { confirmThen, elicitConfirmer } from '../confirm.js';

/** Servidor MCP mínimo: capacidades del cliente y la respuesta de la persona al cuadro. */
function fakeServer(caps: object | undefined, answer?: { action: string; content?: Record<string, unknown> }) {
  const asked: unknown[] = [];
  const opts: unknown[] = [];
  return {
    asked,
    opts,
    server: {
      getClientCapabilities: () => caps,
      elicitInput: async (params: unknown, options?: unknown) => {
        asked.push(params);
        opts.push(options);
        return answer ?? { action: 'cancel' };
      },
    },
  };
}

test('el cuadro espera hasta 10 minutos a la persona (no el minuto por defecto)', async () => {
  const s = fakeServer({ elicitation: {} }, { action: 'accept', content: { confirmar: true } });
  await elicitConfirmer(s.server as never)('x');
  assert.deepEqual(s.opts[0], { timeout: 10 * 60_000 });
});

test('cliente sin elicitación → sin_soporte y no pregunta', async () => {
  const s = fakeServer({});
  assert.equal(await elicitConfirmer(s.server as never)('¿Enviar?'), 'sin_soporte');
  assert.equal(s.asked.length, 0);
});

test('la persona acepta y marca la casilla → confirmado; el cuadro lleva el resumen exacto', async () => {
  const s = fakeServer({ elicitation: {} }, { action: 'accept', content: { confirmar: true } });
  assert.equal(await elicitConfirmer(s.server as never)('Responder a KB-0210:\n\nHola'), 'confirmado');
  assert.match(JSON.stringify(s.asked[0]), /Responder a KB-0210/);
});

test('acepta sin marcar, rechaza o cancela → rechazado', async () => {
  for (const answer of [
    { action: 'accept', content: { confirmar: false } },
    { action: 'decline' },
    { action: 'cancel' },
  ]) {
    const s = fakeServer({ elicitation: {} }, answer);
    assert.equal(await elicitConfirmer(s.server as never)('x'), 'rechazado');
  }
});

test('confirmThen solo ejecuta si se confirma', async () => {
  let runs = 0;
  const run = async () => (runs++, 'hecho');
  assert.equal(await confirmThen(async () => 'confirmado', 'x', run), 'hecho');
  assert.match(await confirmThen(async () => 'rechazado', 'x', run), /No se hizo nada/);
  assert.match(await confirmThen(async () => 'sin_soporte', 'x', run), /no puede mostrar el cuadro de confirmación/);
  assert.equal(runs, 1);
});
