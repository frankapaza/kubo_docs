import { BadRequestException, ConflictException } from '@nestjs/common';

/**
 * Calidad (ISO), dominio puro. Las normas y sus requisitos viven aquí: agregar
 * otra norma (ISO 9001, ISO 27001) es agregar su lista. Empieza con
 * NTP-ISO/IEC 29110 (perfil básico): Gestión del proyecto (PM) e
 * Implementación de software (SI).
 */

export interface IsoRequirement {
  clause: string;
  process: string;
  title: string;
  description: string;
  /** Tipos de entregable del expediente que sirven de evidencia (aprobados o firmados). */
  evidenceTypes: string[];
}

export interface IsoStandard {
  code: string;
  name: string;
  requirements: IsoRequirement[];
}

export const NTP_29110: IsoStandard = {
  code: 'NTP-ISO/IEC 29110',
  name: 'NTP-ISO/IEC 29110 · Perfil básico (entidades muy pequeñas)',
  requirements: [
    { clause: 'PM.1', process: 'Gestión del proyecto', title: 'Planificación del proyecto', description: 'Plan del proyecto con alcance, tareas, cronograma, recursos, riesgos y estrategia de control de versiones, revisado y aceptado.', evidenceTypes: ['ACT-INI', 'PLA-PRO', 'CRO-PRO'] },
    { clause: 'PM.2', process: 'Gestión del proyecto', title: 'Ejecución del plan del proyecto', description: 'Avance registrado, reuniones de revisión con el cliente y solicitudes de cambio evaluadas.', evidenceTypes: ['ACT-REU', 'INF-GES', 'SOL-CAM'] },
    { clause: 'PM.3', process: 'Gestión del proyecto', title: 'Evaluación y control del proyecto', description: 'Evaluación del avance frente al plan, acciones correctivas y su seguimiento.', evidenceTypes: ['INF-GES', 'ACT-REU'] },
    { clause: 'PM.4', process: 'Gestión del proyecto', title: 'Cierre del proyecto', description: 'Entrega formal con la aceptación del cliente.', evidenceTypes: ['ACT-USU', 'ACT-CIE'] },
    { clause: 'SI.1', process: 'Implementación de software', title: 'Inicio de la implementación', description: 'Revisión del plan del proyecto con el equipo y preparación del ambiente.', evidenceTypes: ['PLA-PRO', 'ACT-INI'] },
    { clause: 'SI.2', process: 'Implementación de software', title: 'Análisis de requisitos', description: 'Especificación de requisitos acordada con el cliente, verificada y validada.', evidenceTypes: ['DOC-ANA', 'HIS-USU', 'ACT-APRO'] },
    { clause: 'SI.3', process: 'Implementación de software', title: 'Arquitectura y diseño detallado', description: 'Diseño de la arquitectura y de los componentes, trazable a los requisitos.', evidenceTypes: ['ARQ-TIC', 'DOC-SER'] },
    { clause: 'SI.4', process: 'Implementación de software', title: 'Construcción', description: 'Componentes construidos y probados unitariamente según el diseño.', evidenceTypes: ['EVD-PUN'] },
    { clause: 'SI.5', process: 'Implementación de software', title: 'Integración y pruebas', description: 'Pruebas de integración y del sistema, con informe y trazabilidad requisito → prueba.', evidenceTypes: ['PRU-FUN', 'INF-PRU', 'MAT-TRA'] },
    { clause: 'SI.6', process: 'Implementación de software', title: 'Entrega del producto', description: 'Producto entregado con manuales, configuración y aceptación.', evidenceTypes: ['MAN-USU', 'MAN-DES', 'SOL-PAP', 'ACT-TRA'] },
  ],
};

export const STANDARDS: IsoStandard[] = [NTP_29110];

export function standardOrFail(code: string): IsoStandard {
  const s = STANDARDS.find((x) => x.code === code);
  if (!s) throw new BadRequestException({ code: 'BAD_INPUT', message: `Norma desconocida: «${code}».` });
  return s;
}

export function requirementOrFail(standard: IsoStandard, clause: string): IsoRequirement {
  const r = standard.requirements.find((x) => x.clause === clause);
  if (!r) throw new BadRequestException({ code: 'BAD_INPUT', message: `«${clause}» no es un requisito de ${standard.code}.` });
  return r;
}

export const REQUIREMENT_STATUSES = ['CUMPLE', 'PARCIAL', 'NO_CUMPLE', 'NO_APLICA'] as const;
export type RequirementStatus = (typeof REQUIREMENT_STATUSES)[number];

/** Lo que sugiere la evidencia automática: aprobados en más de un proyecto → cumple; en uno → parcial. */
export function suggestedStatus(approvedCount: number, projectCount: number, manualEvidence: number): RequirementStatus {
  if (approvedCount > 0 && projectCount >= 2) return 'CUMPLE';
  if (approvedCount > 0 || manualEvidence > 0) return 'PARCIAL';
  return 'NO_CUMPLE';
}

// ------------------------------------------------------------ no conformidades

export const NC_STATUSES = ['ABIERTA', 'EN_TRATAMIENTO', 'VERIFICACION', 'CERRADA'] as const;
export type NcStatus = (typeof NC_STATUSES)[number];
export const NC_TYPES = ['MAYOR', 'MENOR', 'OBSERVACION', 'MEJORA'] as const;
export const NC_ORIGINS = ['AUDITORIA', 'INTERNA', 'CLIENTE'] as const;

const NC_FLOW: Record<NcStatus, NcStatus[]> = {
  ABIERTA: ['EN_TRATAMIENTO'],
  EN_TRATAMIENTO: ['VERIFICACION'],
  // Si la acción no fue eficaz, vuelve a tratamiento.
  VERIFICACION: ['CERRADA', 'EN_TRATAMIENTO'],
  CERRADA: [],
};

export const NC_STATUS_LABELS: Record<NcStatus, string> = {
  ABIERTA: 'Abierta',
  EN_TRATAMIENTO: 'En tratamiento',
  VERIFICACION: 'En verificación',
  CERRADA: 'Cerrada',
};

/**
 * Reglas del ciclo (ISO 9001 10.2): tratarla exige causa raíz y acción;
 * cerrarla exige verificar la eficacia.
 */
export function assertNcTransition(
  from: NcStatus,
  to: NcStatus,
  nc: { rootCause: string | null; action: string | null; effectivenessNote: string | null },
): void {
  if (!NC_FLOW[from].includes(to)) {
    throw new ConflictException({
      code: 'INVALID_STATE',
      message: `Una no conformidad «${NC_STATUS_LABELS[from]}» no pasa a «${NC_STATUS_LABELS[to]}».`,
    });
  }
  const filled = (s: string | null) => !!s && s.trim().length > 0;
  if (to === 'VERIFICACION' && (!filled(nc.rootCause) || !filled(nc.action))) {
    throw new BadRequestException({ code: 'BAD_INPUT', message: 'Registra la causa raíz y la acción correctiva antes de pasar a verificación.' });
  }
  if (to === 'CERRADA' && !filled(nc.effectivenessNote)) {
    throw new BadRequestException({ code: 'BAD_INPUT', message: 'Escribe la verificación de eficacia: cómo se comprobó que la acción funcionó.' });
  }
}

export const AUDIT_STATUSES = ['PLANIFICADA', 'EJECUTADA', 'CERRADA'] as const;
export type AuditStatus = (typeof AUDIT_STATUSES)[number];

export function nextCode(prefix: string, last: string | null | undefined, width = 4): string {
  const n = Number(/(\d+)$/.exec(last ?? '')?.[1] ?? 0) + 1;
  return `${prefix}-${String(n).padStart(width, '0')}`;
}
