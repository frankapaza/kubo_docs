/**
 * El expediente del proyecto vinculado al repo de la clave: tipos de
 * `/api/v1/dev/expediente/*`, su formato para el modelo y la lectura de
 * imágenes locales para adjuntarlas como evidencia.
 */
import { readFileSync, statSync } from 'node:fs';
import { basename, extname } from 'node:path';

import { block, neutralize } from './format.js';

/** Texto que escriben personas (nombres, leyendas): se neutraliza y va entre comillas, nunca como instrucción. */
const q = (s: string | null | undefined) => `«${neutralize(String(s ?? '')).replace(/[\r\n]+/g, ' ')}»`;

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
    `Proyecto ${e.proyecto.codigo} · ${q(e.proyecto.nombre)}${e.proyecto.tipoDeTrabajo ? ` (${e.proyecto.tipoDeTrabajo})` : ''}`,
    '',
    'Entregables (#id · nomenclatura · estado). ✎ = Claude puede redactarlo; los demás están en revisión, aprobados, firmados o no aplican.',
  ];
  let fase = '';
  for (const d of e.entregables) {
    if (d.fase !== fase) {
      fase = d.fase;
      lines.push('', `## ${fase}`);
    }
    lines.push(`- #${d.id} ${d.redactable ? '✎ ' : ''}${d.tipo} · ${q(d.nombre)} · ${d.estadoTexto}${d.obligatorio ? '' : ' (opcional)'}`);
  }
  lines.push('', 'Usa ver_entregable con el #id para leer sus secciones antes de redactar.');
  return lines.join('\n');
}

export function formatEntregable(d: EntregableView): string {
  const lines = [
    `#${d.id} ${q(d.nombre)}`,
    `Estado: ${d.estadoTexto}${d.redactable ? ' · se puede redactar' : ' · NO se puede redactar desde aquí'} · baseVersion: ${d.baseVersion ?? '0.0'} · plantilla: ${q(d.plantilla)}`,
    d.guardadoEnPlataforma ? '' : 'Aún no se redactó: las secciones traen la guía de la plantilla («[Completar] …»).',
    '',
    'Secciones (key entre corchetes; redactar_entregable usa esa key):',
  ].filter((l, i) => l !== '' || i !== 2);
  for (const s of d.secciones) {
    lines.push('', `### ${neutralize(s.num)}. key=${q(s.key)}`, ...block([s.title, '', s.body.trim() || '(vacía)']));
  }
  if (d.imagenes.length) {
    lines.push('', 'Imágenes adjuntas:');
    for (const i of d.imagenes) lines.push(`- #${i.id} en key=${q(i.seccion)} ${i.ubicacion}${i.leyenda ? `: ${q(i.leyenda)}` : ''}`);
  }
  return lines.join('\n');
}

const IMAGE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Lee una imagen local (PNG o JPG, hasta 5 MB). Comprueba la firma del
 * contenido antes de enviar nada: un archivo que no es imagen no sale del equipo.
 */
export function readImage(path: string): { bytes: Buffer; mime: string; nombre: string } {
  const mime = IMAGE_TYPES[extname(path).toLowerCase()];
  if (!mime) throw new Error('Solo se adjuntan imágenes PNG o JPG.');
  let size: number;
  try {
    size = statSync(path).size;
  } catch {
    throw new Error(`No encuentro el archivo ${path}.`);
  }
  if (size > MAX_IMAGE_BYTES) throw new Error('La imagen supera 5 MB.');
  const bytes = readFileSync(path);
  const isPng = bytes.subarray(0, 8).equals(PNG_SIGNATURE);
  const isJpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!(mime === 'image/png' ? isPng : isJpeg)) throw new Error('El archivo no es una imagen PNG o JPG válida (su contenido no coincide con la extensión).');
  return { bytes, mime, nombre: basename(path) };
}
