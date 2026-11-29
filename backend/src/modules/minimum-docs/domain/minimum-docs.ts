import { ConflictException } from '@nestjs/common';

/**
 * Documentos mínimos (aprobado por el usuario): un requerimiento o un ticket
 * no se cierra sin ellos, salvo «no aplica» con motivo. Algunos se deducen
 * solos de lo que ya está en el sistema; los demás los marca una persona con
 * un archivo o una nota. Dominio puro: sin base de datos.
 */

export type SubjectType = 'WORK_ITEM' | 'TICKET';
/** SI_OCURRE: documento condicional que nadie activó; no cuenta para el cierre. */
export type DocState = 'LISTO' | 'PENDIENTE' | 'NO_APLICA' | 'SI_OCURRE';

export interface DocDefinition {
  code: string;
  name: string;
  /** Cómo se cumple: se muestra al lado del documento. */
  how: string;
  /** Se deduce solo y no admite «no aplica» (p. ej. el registro del incidente). */
  autoOnly?: boolean;
  /** Condicional: solo se exige si ocurre (una persona lo activa con «Ocurrió» y el motivo). */
  when?: string;
}

export const WORK_ITEM_DOCS: DocDefinition[] = [
  { code: 'ESPECIFICACION', name: 'Especificación y criterios de aceptación', how: 'Descripción y criterios de aceptación del requerimiento' },
  { code: 'APROBACION', name: 'Aprobación con fecha comprometida', how: 'Se cumple al aceptar el requerimiento con su fecha' },
  { code: 'EVIDENCIA_PRUEBAS', name: 'Evidencia de pruebas', how: 'Capturas, casos o resultados de las pruebas' },
  { code: 'MANUAL_USUARIO', name: 'Manual de usuario', how: 'Solo si cambia lo que ve el usuario' },
  { code: 'PASE_PRODUCCION', name: 'Solicitud de pase a producción', how: 'Qué se despliega, cuándo y cómo volver atrás' },
  { code: 'ACTA_CONFORMIDAD', name: 'Acta de conformidad', how: 'Firmada por el cliente' },
  {
    code: 'SOLICITUD_CAMBIO',
    name: 'Solicitud de cambio',
    how: 'Qué cambió, quién lo pidió, quién lo aprobó y su impacto en plazo o costo',
    when: 'Solo si cambió el alcance, la fecha comprometida o los criterios después de aceptar',
  },
  {
    code: 'MATRIZ_TRAZABILIDAD',
    name: 'Matriz de trazabilidad',
    how: 'Cada criterio de aceptación con su caso de prueba y su resultado',
    when: 'Solo si el requerimiento abarca varios módulos o sistemas',
  },
];

export const TICKET_DOCS: DocDefinition[] = [
  { code: 'REGISTRO', name: 'Registro del incidente', how: 'Automático al crear el ticket', autoOnly: true },
  { code: 'INFORME_SOLUCION', name: 'Informe de solución', how: 'Solución, causa raíz y acción correctiva (al resolver)', autoOnly: true },
  { code: 'EVIDENCIA_CORRECCION', name: 'Evidencia de la corrección', how: 'Captura o prueba que muestra que funciona' },
  { code: 'CONFORMIDAD_CLIENTE', name: 'Conformidad del cliente', how: 'El cliente confirma en el portal; si no responde en 3 días, es tácita' },
];

/** Solo para tickets P1. */
export const P1_DOCS: DocDefinition[] = [
  { code: 'INFORME_INCIDENTE', name: 'Informe del incidente (P1)', how: 'Línea de tiempo, impacto, acciones y comunicación al cliente' },
];

/** Días en RESUELTO sin respuesta del cliente para que la conformidad sea tácita. */
export const TACIT_CONFORMITY_DAYS = 3;

export interface WorkItemFacts {
  descriptionMd: string | null;
  acceptanceCriteria: string[] | null;
  hasSpecDoc: boolean;
  /** Aceptado (no está pendiente de aceptación ni rechazado) y con fecha comprometida. */
  accepted: boolean;
  dueDate: string | null;
  hasManualDoc: boolean;
  hasActaDoc: boolean;
}

export interface TicketFacts {
  priority: string;
  status: string;
  resolvedAt: Date | null;
  resolutionMd: string | null;
  rootCause: string | null;
  correctiveAction: string | null;
}

export interface MarkRow {
  code: string;
  /** OCURRIO: se activó un documento condicional (queda pendiente hasta marcarlo listo). */
  status: 'LISTO' | 'NO_APLICA' | 'OCURRIO';
  note: string | null;
  filename: string | null;
  byClient: boolean;
  updatedAt: Date;
}

export interface DocItem {
  code: string;
  name: string;
  how: string;
  state: DocState;
  /** AUTO: se dedujo; MANUAL: lo marcó una persona; CLIENTE: lo confirmó el cliente. */
  source: 'AUTO' | 'MANUAL' | 'CLIENTE' | null;
  detail: string | null;
  filename: string | null;
  canMarkNotApplicable: boolean;
  /** Cuándo se exige, si es condicional. */
  when: string | null;
}

export interface Checklist {
  items: DocItem[];
  done: number;
  total: number;
  missing: string[];
}

const filled = (s: string | null | undefined) => !!s && s.trim().length > 0;

function autoWorkItem(code: string, f: WorkItemFacts): string | null {
  switch (code) {
    case 'ESPECIFICACION':
      return (f.acceptanceCriteria?.filter(filled).length ?? 0) > 0 && (filled(f.descriptionMd) || f.hasSpecDoc)
        ? 'Descripción y criterios de aceptación registrados'
        : null;
    case 'APROBACION':
      return f.accepted && f.dueDate ? `Aceptado con fecha comprometida ${f.dueDate}` : null;
    case 'MANUAL_USUARIO':
      return f.hasManualDoc ? 'Manual de usuario adjunto y vigente' : null;
    case 'ACTA_CONFORMIDAD':
      return f.hasActaDoc ? 'Acta de conformidad firmada' : null;
    default:
      return null;
  }
}

function autoTicket(code: string, f: TicketFacts, now: Date): string | null {
  switch (code) {
    case 'REGISTRO':
      return 'Registrado en el sistema';
    case 'INFORME_SOLUCION':
      return filled(f.resolutionMd) && filled(f.rootCause) && filled(f.correctiveAction) ? 'Solución, causa raíz y acción correctiva registradas' : null;
    case 'CONFORMIDAD_CLIENTE':
      if (f.status === 'RESUELTO' && f.resolvedAt && now.getTime() - new Date(f.resolvedAt).getTime() >= TACIT_CONFORMITY_DAYS * 86400000) {
        return `Conformidad tácita: ${TACIT_CONFORMITY_DAYS} días sin observaciones del cliente`;
      }
      return null;
    default:
      return null;
  }
}

function evaluate(defs: DocDefinition[], rows: MarkRow[], auto: (code: string) => string | null): Checklist {
  const byCode = new Map(rows.map((r) => [r.code, r]));
  return evaluateWith(defs, byCode, auto);
}

function evaluateWith(defs: DocDefinition[], byCode: Map<string, MarkRow>, auto: (code: string) => string | null): Checklist {
  const items = defs.map<DocItem>((d) => {
    const a = auto(d.code);
    const r = byCode.get(d.code);
    const base = { code: d.code, name: d.name, how: d.how, canMarkNotApplicable: !d.autoOnly, filename: null as string | null, when: d.when ?? null };
    if (a) return { ...base, state: 'LISTO', source: 'AUTO', detail: a };
    if (r?.status === 'LISTO' && !d.autoOnly) {
      return { ...base, state: 'LISTO', source: r.byClient ? 'CLIENTE' : 'MANUAL', detail: r.note, filename: r.filename };
    }
    if (r?.status === 'NO_APLICA' && !d.autoOnly) return { ...base, state: 'NO_APLICA', source: 'MANUAL', detail: r.note };
    if (d.when && r?.status !== 'OCURRIO') return { ...base, state: 'SI_OCURRE', source: null, detail: null };
    return { ...base, state: 'PENDIENTE', source: null, detail: d.when ? r?.note ?? null : null };
  });
  const required = items.filter((i) => i.state !== 'NO_APLICA' && i.state !== 'SI_OCURRE');
  return {
    items,
    done: required.filter((i) => i.state === 'LISTO').length,
    total: required.length,
    missing: items.filter((i) => i.state === 'PENDIENTE').map((i) => i.name),
  };
}

export function workItemChecklist(facts: WorkItemFacts, rows: MarkRow[]): Checklist {
  return evaluate(WORK_ITEM_DOCS, rows, (c) => autoWorkItem(c, facts));
}

export function ticketDefinitions(priority: string): DocDefinition[] {
  return priority === 'P1' ? [...TICKET_DOCS, ...P1_DOCS] : TICKET_DOCS;
}

export function ticketChecklist(facts: TicketFacts, rows: MarkRow[], now = new Date()): Checklist {
  // La conformidad del cliente vale para la resolución vigente: una dada antes de reabrir no cuenta.
  const valid = rows.filter(
    (r) => r.code !== 'CONFORMIDAD_CLIENTE' || (facts.resolvedAt != null && new Date(r.updatedAt).getTime() >= new Date(facts.resolvedAt).getTime()),
  );
  return evaluate(ticketDefinitions(facts.priority), valid, (c) => autoTicket(c, facts, now));
}

/** Lo que se invalida al reabrir un ticket: se vuelve a pedir tras la nueva solución. */
export const RESET_ON_REOPEN = ['CONFORMIDAD_CLIENTE', 'EVIDENCIA_CORRECCION'];

export function definitionFor(subject: SubjectType, code: string, priority?: string): DocDefinition | undefined {
  const defs = subject === 'WORK_ITEM' ? WORK_ITEM_DOCS : ticketDefinitions(priority ?? 'P1');
  return defs.find((d) => d.code === code);
}

/** El bloqueo de cierre: 409 con lo que falta. */
export function assertComplete(kind: 'el requerimiento' | 'el ticket', checklist: Checklist): void {
  if (checklist.missing.length === 0) return;
  throw new ConflictException({
    code: 'MINIMUM_DOCS_MISSING',
    message: `No se puede cerrar ${kind}: falta ${checklist.missing.map((m) => m.toLowerCase()).join(', ')}. Complétalos o márcalos «no aplica» con su motivo.`,
    missing: checklist.missing,
  });
}
