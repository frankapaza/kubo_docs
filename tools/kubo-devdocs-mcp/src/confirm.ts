/**
 * Confirmación de la persona antes de una acción que cambia algo para otros:
 * responder al cliente, asignar a otra persona, pasar a Espera del cliente o
 * Derivado (spec 2026-11-27-mcp-acciones-confirmadas en el repo de DevDocs).
 *
 * Usa la elicitación MCP: el servidor pide al cliente (Claude Code) que muestre
 * un cuadro a la persona. El modelo no puede contestarlo por ella. Si el
 * cliente no soporta elicitación, la acción no se ejecuta.
 */
export type Confirmacion = 'confirmado' | 'rechazado' | 'sin_soporte';
export type Confirmer = (resumen: string) => Promise<Confirmacion>;

/** Lo mínimo del `Server` del SDK que se usa (inyectable en pruebas). */
export interface ElicitingServer {
  getClientCapabilities(): { elicitation?: unknown } | undefined;
  elicitInput(params: {
    message: string;
    requestedSchema: {
      type: 'object';
      properties: Record<string, { type: 'boolean'; title: string; description?: string; default?: boolean }>;
      required?: string[];
    };
  }, options?: { timeout?: number }): Promise<{ action: string; content?: Record<string, unknown> }>;
}

/** Tiempo para leer el resumen y decidir; pasado este, la acción no se hace. */
export const CONFIRM_TIMEOUT_MS = 10 * 60_000;

export function elicitConfirmer(server: ElicitingServer): Confirmer {
  return async (resumen) => {
    if (!server.getClientCapabilities()?.elicitation) return 'sin_soporte';
    const r = await server.elicitInput({
      message: `Claude quiere hacer esto en DevDocs en tu nombre:\n\n${resumen}\n\nMarca la casilla y acepta solo si estás de acuerdo.`,
      requestedSchema: {
        type: 'object',
        properties: {
          confirmar: { type: 'boolean', title: 'Confirmo esta acción', default: false },
        },
        required: ['confirmar'],
      },
    }, { timeout: CONFIRM_TIMEOUT_MS });
    return r.action === 'accept' && r.content?.confirmar === true ? 'confirmado' : 'rechazado';
  };
}

/** Ejecuta `run` solo si la persona confirma; si no, explica por qué no se hizo nada. */
export async function confirmThen(confirm: Confirmer, resumen: string, run: () => Promise<string>): Promise<string> {
  const c = await confirm(resumen);
  if (c === 'confirmado') return run();
  if (c === 'sin_soporte') {
    return 'No se hizo nada: este cliente MCP no puede mostrar el cuadro de confirmación que exige esta acción. Hazlo en DevDocs o usa Claude Code actualizado.';
  }
  return 'No se hizo nada: la persona no confirmó la acción.';
}
