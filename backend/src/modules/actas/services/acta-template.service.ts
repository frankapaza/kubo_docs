import { formatPeruDateTime } from '../../../common/peru-date-time';
import { Injectable } from '@nestjs/common';
import { Meeting } from '../../meetings/entities/meeting.entity';
import { Participant } from '../../participants/entities/participant.entity';
import { AgendaItem } from '../../agenda/entities/agenda-item.entity';
import { ActaDraftJson } from '../../ai/llm.types';

/**
 * El acta de reunión en Markdown, con la estructura de la metodología (la misma
 * que el acta de reunión del expediente): datos, objetivo, resumen,
 * participantes, temas tratados, desarrollo, acuerdos, compromisos y próxima
 * reunión. Las firmas las agrega el PDF. Lo que falta queda como «[Completar] …».
 */
@Injectable()
export class ActaTemplateService {
  renderFromAI(input: { meeting: Meeting; participants: Participant[]; draft: ActaDraftJson }): string {
    const { meeting, participants, draft } = input;
    const lines = header(meeting);

    lines.push('## 1. Objetivo de la reunión');
    lines.push(draft.objetivo?.trim() || '[Completar] objetivo de la reunión.');
    lines.push('');

    lines.push('## 2. Resumen ejecutivo');
    lines.push(draft.resumen?.trim() || '[Completar] resumen de la reunión.');
    lines.push('');

    lines.push('## 3. Participantes');
    lines.push(...participantsTable(participants));
    lines.push('');

    lines.push('## 4. Temas tratados');
    if (draft.agenda.length === 0) lines.push('[Completar] temas tratados.');
    else draft.agenda.forEach((a, i) => lines.push(`${i + 1}. ${a}`));
    lines.push('');

    lines.push('## 5. Desarrollo');
    lines.push(draft.desarrollo?.trim() || '[Completar] desarrollo de la reunión.');
    lines.push('');

    lines.push('## 6. Acuerdos');
    if (draft.acuerdos.length === 0) {
      lines.push('No se registraron acuerdos.');
    } else {
      lines.push('| # | Acuerdo |', '| --- | --- |');
      draft.acuerdos.forEach((a, i) => lines.push(`| ${i + 1} | ${cell(a)} |`));
    }
    lines.push('');

    lines.push('## 7. Compromisos');
    lines.push(...commitmentsTable(draft.tareas));
    lines.push('');

    lines.push('## 8. Próxima reunión');
    const next = draft.proximaReunion;
    if (next && (next.fecha || next.temas.length)) {
      lines.push(`**Fecha:** ${next.fecha ?? '[Completar]'}`);
      if (next.temas.length) {
        lines.push('', '**Temas:**');
        next.temas.forEach((t) => lines.push(`- ${t}`));
      }
    } else {
      lines.push('[Completar] fecha, hora y temas de la próxima reunión, o «No se programó».');
    }
    lines.push('');

    return lines.join('\n');
  }

  /** Sin IA: la estructura con la agenda y la transcripción como anexo (no se vuelca en «Desarrollo»). */
  render(input: { meeting: Meeting; participants: Participant[]; agenda: AgendaItem[]; transcriptionText: string | null }): string {
    const { meeting, participants, agenda, transcriptionText } = input;
    const lines = header(meeting);

    lines.push('## 1. Objetivo de la reunión');
    lines.push('[Completar] objetivo de la reunión.');
    lines.push('');

    lines.push('## 2. Participantes');
    lines.push(...participantsTable(participants));
    lines.push('');

    lines.push('## 3. Temas tratados');
    if (agenda.length === 0) {
      lines.push('[Completar] temas tratados.');
    } else {
      agenda.forEach((a, i) => lines.push(`${i + 1}. **${a.title}**${a.description ? ` — ${a.description}` : ''}`));
    }
    lines.push('');

    lines.push('## 4. Desarrollo');
    lines.push(
      transcriptionText
        ? '[Completar] resumen de lo conversado (la transcripción completa va como anexo).'
        : '[Completar] desarrollo de la reunión.',
    );
    lines.push('');

    lines.push('## 5. Acuerdos');
    lines.push('| # | Acuerdo |', '| --- | --- |', '| 1 | [Completar] |');
    lines.push('');

    lines.push('## 6. Compromisos');
    lines.push(...commitmentsTable([]));
    lines.push('');

    lines.push('## 7. Próxima reunión');
    lines.push('[Completar] fecha, hora y temas de la próxima reunión, o «No se programó».');
    lines.push('');

    if (transcriptionText) {
      lines.push('## Anexo: transcripción');
      lines.push(transcriptionText);
      lines.push('');
    }
    return lines.join('\n');
  }
}

function header(meeting: Meeting): string[] {
  const lines = [`# Acta de reunión — ${meeting.title}`, ''];
  lines.push(`**Fecha:** ${formatPeruDateTime(meeting.scheduledAt, 'long')}`);
  if (meeting.location) lines.push(`**Lugar o enlace:** ${meeting.location}`);
  lines.push('');
  return lines;
}

/** Una celda de tabla Markdown: sin «|» ni saltos de línea que rompan la fila. */
function cell(v: string | null | undefined): string {
  const s = (v ?? '').replace(/[|\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return s || '—';
}

function commitmentsTable(tareas: ActaDraftJson['tareas']): string[] {
  if (tareas.length === 0) {
    return ['| # | Compromiso | Responsable | Fecha límite |', '| --- | --- | --- | --- |', '| 1 | [Completar] | | |'];
  }
  return [
    '| # | Compromiso | Responsable | Fecha límite |',
    '| --- | --- | --- | --- |',
    ...tareas.map((t, i) => `| ${i + 1} | ${cell(t.descripcion)} | ${cell(t.responsable)} | ${cell(t.fechaLimite)} |`),
  ];
}

/**
 * Los participantes como tabla (nombre, cargo, correo, teléfono, asistencia):
 * el formato de las actas de la metodología. El DNI no va aquí: solo en la firma.
 */
export function participantsTable(participants: Participant[]): string[] {
  if (participants.length === 0) return ['[Completar] participantes de la reunión.'];
  return [
    '| Nombre | Cargo | Correo | Teléfono | Asistencia |',
    '| --- | --- | --- | --- | --- |',
    ...participants.map(
      (p) => `| ${cell(p.fullName)} | ${cell(p.role)} | ${cell(p.email)} | ${cell(p.phone)} | ${p.attended ? 'Asistió' : 'No asistió'} |`,
    ),
  ];
}
