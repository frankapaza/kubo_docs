/**
 * El expediente del proyecto vinculado al repo de la clave: tipos de
 * `/api/v1/dev/expediente/*`, su formato para el modelo y la lectura de
 * imágenes locales para adjuntarlas como evidencia.
 */
import { readFileSync, statSync } from 'node:fs';
import { extname } from 'node:path';

import { block } from './format.js';

export interface EntregableResumen {
  id: number;
  nomenclatura: string;
  tipo: string;
  nombre: string;
  fase: string;
  obligatorio: boolean;
  estado: string;
  estadoTexto: string;
  version: string | null;
  redactable: boolean;
}

export interface ExpedienteView {
  proyecto: { id: number; codigo: string; nombre: string; tipoDeTrabajo: string | null };
  resumen: Record<string, unknown>;
  entregables: EntregableResumen[];
}

export interface EntregableView {
  id: number;
  nomenclatura: string;
  nombre: string;
  estado: string;
  estadoTexto: string;
  redactable: boolean;
  guardadoEnPlataforma: boolean;
  baseVersion: string | null;
  plantilla: string;
  secciones: Array<{ key: string; num: string; title: string; body: string; estado: string }>;
  imagenes: Array<{ id: number; seccion: string; ubicacion: string; leyenda: string | null }>;
}

export function formatExpediente(e: ExpedienteView): string {
  const lines = [
    `Proyecto ${e.proyecto.codigo} · ${e.proyecto.nombre}${e.proyecto.tipoDeTrabajo ? ` (${e.proyecto.tipoDeTrabajo})` : ''}`,
    '',
    'Entregables (#id · nomenclatura · estado). ✎ = Claude puede redactarlo; los demás están en revisión, aprobados, firmados o no aplican.',
  ];
  let fase = '';
  for (const d of e.entregables) {
    if (d.fase !== fase) {
      fase = d.fase;
      lines.push('', `## ${fase}`);
    }
    lines.push(`- #${d.id} ${d.redactable ? '✎ ' : ''}${d.tipo} · ${d.nomenclatura} · ${d.estadoTexto}${d.obligatorio ? '' : ' (opcional)'}`);
  }
  lines.push('', 'Usa ver_entregable con el #id para leer sus secciones antes de redactar.');
  return lines.join('\n');
}

export function formatEntregable(d: EntregableView): string {
  const lines = [
    `#${d.id} ${d.nombre} · ${d.nomenclatura}`,
    `Estado: ${d.estadoTexto}${d.redactable ? ' · se puede redactar' : ' · NO se puede redactar desde aquí'} · baseVersion: ${d.baseVersion ?? '(nueva)'} · plantilla: ${d.plantilla}`,
    d.guardadoEnPlataforma ? '' : 'Aún no se redactó: las secciones traen la guía de la plantilla («[Completar] …»).',
    '',
    'Secciones (key entre corchetes; redactar_entregable usa esa key):',
  ].filter((l, i) => l !== '' || i !== 2);
  for (const s of d.secciones) {
    lines.push('', `### ${s.num}. [${s.key}]`, ...block([s.title, '', s.body.trim() || '(vacía)']));
  }
  if (d.imagenes.length) {
    lines.push('', 'Imágenes adjuntas:');
    for (const i of d.imagenes) lines.push(`- #${i.id} en [${i.seccion}] ${i.ubicacion}${i.leyenda ? `: ${i.leyenda}` : ''}`);
  }
  return lines.join('\n');
}

const IMAGE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Lee una imagen local (PNG, JPG o WebP, hasta 5 MB) y la devuelve en base64. */
export function readImage(path: string): { base64: string; mime: string; bytes: number } {
  const mime = IMAGE_TYPES[extname(path).toLowerCase()];
  if (!mime) throw new Error('Solo se adjuntan imágenes PNG, JPG o WebP.');
  let size: number;
  try {
    size = statSync(path).size;
  } catch {
    throw new Error(`No encuentro el archivo ${path}.`);
  }
  if (size > MAX_IMAGE_BYTES) throw new Error('La imagen supera 5 MB.');
  return { base64: readFileSync(path).toString('base64'), mime, bytes: size };
}
