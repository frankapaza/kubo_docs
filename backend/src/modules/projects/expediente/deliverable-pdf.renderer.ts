import PDFDocument from 'pdfkit';

import { MarkdownPdf, PDF_SIZES, sanitizePdfText } from '../../../common/pdf/markdown-pdf.helper';
import { KUBO_LOGO_PNG_BASE64 } from '../../email/kubo-logo';
import type { DocSection } from './deliverable-document';
import type { PdfSignature } from './deliverable-signatures.domain';
import { isDecodablePng } from './image-check';
import { ScheduleRow, drawableRows, parseScheduleTable } from './schedule';

export interface PdfHistoryRow {
  version: string | null;
  actionLabel: string;
  actorName: string | null;
  createdAt: string;
  note: string | null;
}

export interface PdfAttachment {
  sectionKey: string;
  place: 'INLINE' | 'ANEXO';
  caption: string | null;
  image: Buffer;
}

export interface DeliverablePdfInput {
  title: string;
  nomenclature: string;
  version: string | null;
  statusLabel: string;
  projectName: string;
  projectCode: string;
  clientName: string | null;
  sections: DocSection[];
  history: PdfHistoryRow[];
  attachments: PdfAttachment[];
  /** Firmas de la versión vigente (capacitación y prototipos). */
  signatures?: PdfSignature[];
}

const BLUE = '#053777';
const INK = '#0F172A';
const MUTED = '#475569';
const BORDER = '#E2E8F0';
const TINT = '#E8EEF7';
const LIMA = { timeZone: 'America/Lima' } as const;
const fecha = (d: Date | string) => new Date(d).toLocaleDateString('es-PE', LIMA);
const t = sanitizePdfText;

/** Numeración de figuras y anexos en el orden del documento (sección, luego posición). */
export function numberAttachments(sections: DocSection[], attachments: PdfAttachment[]) {
  const order = new Map(sections.map((s, i) => [s.key, i]));
  const known = attachments.filter((a) => order.has(a.sectionKey));
  const sorted = known
    .map((a, i) => ({ a, i }))
    .sort((x, y) => order.get(x.a.sectionKey)! - order.get(y.a.sectionKey)! || x.i - y.i)
    .map((x) => x.a);
  let fig = 0;
  let anx = 0;
  return sorted.map((a) => ({
    ...a,
    figure: a.place === 'INLINE' ? ++fig : null,
    annex: a.place === 'ANEXO' ? ++anx : null,
    from: sections[order.get(a.sectionKey)!],
  }));
}

/**
 * El PDF del documento en línea de un entregable: carátula con logo, historial
 * de revisiones, índice, secciones con sus figuras y, solo si hay, anexos.
 */
export class DeliverablePdfRenderer {
  private readonly md = new MarkdownPdf();

  render(input: DeliverablePdfInput): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 64, bottom: 64, left: 56, right: 56 },
        bufferPages: true,
        info: { Title: `${input.nomenclature} — ${input.title}`, Author: 'Kubo Platform', Subject: input.title },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const numbered = numberAttachments(input.sections, input.attachments);
      const annexes = numbered.filter((a) => a.annex != null);
      this.cover(doc, input);
      // Índice: se reservan sus páginas y se llena al final, cuando se conocen los números de página.
      doc.addPage();
      const indexPage = doc.bufferedPageRange().count - 1;
      const entries = input.sections.length + (annexes.length ? 1 : 0);
      for (let k = 1; k < Math.ceil(entries / 38); k++) doc.addPage();
      doc.addPage();
      const pageOf = new Map<string, number>();
      for (const s of input.sections) {
        this.section(doc, s, numbered.filter((a) => a.sectionKey === s.key && a.figure != null));
        pageOf.set(s.key, this.lastSectionPage);
      }
      if (input.signatures?.length) this.signatureBlock(doc, input.signatures);
      if (annexes.length) {
        this.annexes(doc, annexes);
        pageOf.set('__anexos', this.lastSectionPage);
      }
      this.index(doc, input, indexPage, pageOf, annexes.length > 0);
      this.chrome(doc, input);
      doc.end();
    });
  }

  /** Página (base 0) donde empezó la última sección dibujada. */
  private lastSectionPage = 0;

  private cw(doc: PDFKit.PDFDocument) {
    return doc.page.width - doc.page.margins.left - doc.page.margins.right;
  }

  private cover(doc: PDFKit.PDFDocument, input: DeliverablePdfInput) {
    const left = doc.page.margins.left;
    const cw = this.cw(doc);
    try {
      doc.image(Buffer.from(KUBO_LOGO_PNG_BASE64, 'base64'), left, 56, { fit: [140, 44] });
    } catch {
      /* sin logo, el texto basta */
    }
    doc.moveTo(left, 120).lineTo(left + cw, 120).lineWidth(2).strokeColor(BLUE).stroke();
    doc.y = 170;
    doc.font('Helvetica-Bold').fontSize(24).fillColor(BLUE).text(t(input.title), left, doc.y, { width: cw });
    doc.moveDown(0.4);
    doc.font('Helvetica').fontSize(13).fillColor(INK).text(t(`${input.projectName} (${input.projectCode})`), { width: cw });
    if (input.clientName) doc.fontSize(11).fillColor(MUTED).text(t(`Cliente: ${input.clientName}`), { width: cw });
    doc.moveDown(1.2);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(input.nomenclature, { width: cw });
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor(MUTED)
      .text(`Versión ${input.version ?? '—'} · ${input.statusLabel} · ${fecha(new Date())}`, { width: cw });
    // Control documental (ISO 9001 7.5.3): clasificación y distribución.
    doc.text('Clasificación: confidencial · Distribución: Kubo y el cliente del proyecto', { width: cw });

    doc.moveDown(2);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(BLUE).text('HISTORIAL DE REVISIONES', { width: cw });
    doc.moveDown(0.4);
    const cols = [52, 80, 130, 90, cw - 52 - 80 - 130 - 90];
    const heads = ['Versión', 'Acción', 'Responsable', 'Fecha', 'Nota'];
    const row = (cells: string[], bold = false) => {
      cells = cells.map((c) => t(c));
      const h = Math.max(
        18,
        ...cells.map((c, i) => doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).heightOfString(c || ' ', { width: cols[i] - 8 }) + 8),
      );
      if (doc.y + h > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
        // La cabecera se repite en la página nueva.
        if (!bold) row(heads, true);
      }
      const y = doc.y;
      let x = left;
      if (bold) doc.save().rect(left, y, cw, h).fill(TINT).restore();
      cells.forEach((c, i) => {
        doc.rect(x, y, cols[i], h).lineWidth(0.5).strokeColor(BORDER).stroke();
        doc
          .font(bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(9)
          .fillColor(bold ? BLUE : INK)
          .text(c, x + 4, y + 4, { width: cols[i] - 8 });
        x += cols[i];
      });
      doc.y = y + h;
      doc.x = left;
    };
    row(heads, true);
    const hist = input.history.length ? input.history : [];
    for (const h of hist) {
      row([
        h.version ? `V${h.version}` : '',
        h.actionLabel,
        h.actorName ?? '—',
        fecha(h.createdAt),
        (h.note ?? '').slice(0, 300),
      ]);
    }
    if (!hist.length) row(['', 'Borrador', '—', fecha(new Date()), 'Sin versiones registradas']);
  }

  private index(
    doc: PDFKit.PDFDocument,
    input: DeliverablePdfInput,
    firstPage: number,
    pageOf: Map<string, number>,
    hasAnnexes: boolean,
  ) {
    const left = doc.page.margins.left;
    doc.switchToPage(firstPage);
    const cw = this.cw(doc);
    let y = doc.page.margins.top;
    doc.font('Helvetica-Bold').fontSize(PDF_SIZES.h1).fillColor(BLUE).text('Índice', left, y, { width: cw });
    y += 30;
    const items = input.sections.map((s) => ({ label: `${s.num ? s.num + '  ' : ''}${s.title}`, page: pageOf.get(s.key) }));
    if (hasAnnexes) items.push({ label: 'Anexos', page: pageOf.get('__anexos') });
    let page = firstPage;
    for (const it of items) {
      if (y > doc.page.height - doc.page.margins.bottom - 16) {
        page++;
        doc.switchToPage(page);
        y = doc.page.margins.top;
      }
      const label = t(it.label);
      const num = it.page != null ? String(it.page + 1) : '';
      doc.font('Helvetica').fontSize(PDF_SIZES.body).fillColor(INK);
      const labelW = Math.min(doc.widthOfString(label), cw - 60);
      doc.text(label, left, y, { width: cw - 60, lineBreak: false, ellipsis: true });
      const dots = left + labelW + 4;
      const numW = doc.widthOfString(num);
      const dotsEnd = left + cw - numW - 4;
      if (dotsEnd > dots) {
        doc.fillColor(BORDER).text('.'.repeat(Math.max(0, Math.floor((dotsEnd - dots) / doc.widthOfString('.')))), dots, y, { lineBreak: false });
      }
      doc.fillColor(INK).text(num, left + cw - numW, y, { lineBreak: false });
      y += 16;
    }
  }

  private section(doc: PDFKit.PDFDocument, s: DocSection, figures: ReturnType<typeof numberAttachments>) {
    const cw = this.cw(doc);
    const title = t(`${s.num ? s.num + ' ' : ''}${s.title}`);
    doc.font('Helvetica-Bold').fontSize(PDF_SIZES.h1);
    this.md.ensureSpace(doc, doc.heightOfString(title, { width: cw }) + 3 * 14 + 10);
    doc.moveDown(0.6);
    this.lastSectionPage = doc.bufferedPageRange().count - 1;
    doc.font('Helvetica-Bold').fontSize(PDF_SIZES.h1).fillColor(BLUE).text(title, doc.page.margins.left, doc.y, { width: cw });
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(PDF_SIZES.body).fillColor(INK);
    if (s.body.trim()) this.md.drawBody(doc, s.body);
    const schedule = drawableRows(parseScheduleTable(s.body) ?? []);
    if (schedule.length) this.gantt(doc, schedule);
    for (const f of figures) this.image(doc, f.image, `Figura ${f.figure}. ${f.caption ?? ''}`.trim());
  }

  /** El cronograma como Gantt: una barra por actividad sobre una escala de meses. */
  private gantt(doc: PDFKit.PDFDocument, rows: ScheduleRow[]) {
    const cw = this.cw(doc);
    const left = doc.page.margins.left;
    const labelW = Math.min(170, cw * 0.32);
    const chartX = left + labelW + 6;
    const chartW = cw - labelW - 6;
    const day = (s: string) => Date.parse(`${s}T00:00:00Z`) / 86400000;
    const min = Math.min(...rows.map((r) => day(r.start)));
    const max = Math.max(...rows.map((r) => day(r.end))) + 1;
    const span = Math.max(1, max - min);
    const x = (d: number) => chartX + ((d - min) / span) * chartW;
    const rowH = 16;

    const header = () => {
      this.md.ensureSpace(doc, 40);
      const y = doc.y + 6;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED);
      const first = new Date(min * 86400000);
      const cursor = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1));
      const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
      while (cursor.getTime() / 86400000 < max) {
        const d = cursor.getTime() / 86400000;
        const xx = Math.max(chartX, x(d));
        doc.moveTo(xx, y + 10).lineTo(xx, y + 14).lineWidth(0.5).strokeColor(BORDER).stroke();
        if (x(d) >= chartX - 1 && xx < chartX + chartW - 20) {
          doc.text(`${months[cursor.getUTCMonth()]} ${String(cursor.getUTCFullYear()).slice(2)}`, xx + 2, y, { lineBreak: false });
        }
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      }
      doc.y = y + 16;
    };

    header();
    for (const r of rows) {
      if (doc.y + rowH > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
        header();
      }
      const y = doc.y;
      doc.font('Helvetica').fontSize(8.5).fillColor(INK).text(t(r.activity), left, y + 3, { width: labelW, height: rowH, ellipsis: true, lineBreak: false });
      doc.rect(chartX, y, chartW, rowH).fillColor('#F8FAFC').fill();
      const x0 = x(day(r.start));
      const w = Math.max(3, x(day(r.end) + 1) - x0);
      doc.roundedRect(x0, y + 3, w, rowH - 6, 2).fillColor(BLUE).fill();
      doc.y = y + rowH;
    }
    doc.x = left;
    doc.moveDown(0.6);
    doc.font('Helvetica').fontSize(10.5).fillColor(INK);
  }

  private image(doc: PDFKit.PDFDocument, image: Buffer, caption: string) {
    const cw = this.cw(doc);
    const maxH = 300;
    // png-js lanza fuera de cualquier try/catch si el PNG está dañado: se comprueba antes.
    const usable = image.subarray(0, 4).toString('hex') !== '89504e47' || isDecodablePng(image);
    let h = maxH;
    if (usable) {
      try {
        const img = (doc as unknown as { openImage(b: Buffer): { width: number; height: number } }).openImage(image);
        h = Math.min(maxH, (cw * img.height) / Math.max(1, img.width));
      } catch {
        h = maxH;
      }
    }
    this.md.ensureSpace(doc, h + 30);
    const top = doc.y + 6;
    try {
      if (!usable) throw new Error('PNG dañado');
      doc.image(image, doc.page.margins.left, top, { fit: [cw, h], align: 'center' });
      doc.y = top + h + 4;
    } catch {
      doc.y = top;
      doc.font('Helvetica-Oblique').fontSize(9).fillColor(MUTED).text('[imagen no disponible]', { width: cw, align: 'center' });
    }
    doc.font('Helvetica-Oblique').fontSize(PDF_SIZES.caption).fillColor(MUTED).text(t(caption), doc.page.margins.left, doc.y, { width: cw, align: 'center' });
    doc.moveDown(0.6);
    doc.font('Helvetica').fontSize(PDF_SIZES.body).fillColor(INK);
  }

  private annexes(doc: PDFKit.PDFDocument, annexes: ReturnType<typeof numberAttachments>) {
    doc.addPage();
    this.lastSectionPage = doc.bufferedPageRange().count - 1;
    doc.font('Helvetica-Bold').fontSize(PDF_SIZES.h1).fillColor(BLUE).text('Anexos', { width: this.cw(doc) });
    doc.moveDown(0.4);
    for (const a of annexes) {
      const from = a.from.num || a.from.title;
      this.image(doc, a.image, `Anexo ${a.annex} (de ${from}). ${a.caption ?? ''}`.trim());
    }
  }

  /** Firmas en dos columnas: trazo, nombre, cargo, documento, fecha (hora de Lima) y modalidad. */
  private signatureBlock(doc: PDFKit.PDFDocument, sigs: PdfSignature[]) {
    const left = doc.page.margins.left;
    const cw = this.cw(doc);
    const colW = (cw - 24) / 2;
    const boxH = 128;
    doc.moveDown(1);
    if (doc.y + 40 + boxH > doc.page.height - doc.page.margins.bottom) doc.addPage();
    doc.font('Helvetica-Bold').fontSize(PDF_SIZES.h2).fillColor(BLUE).text('Firmas', left, doc.y, { width: cw });
    doc.moveDown(0.5);
    for (let i = 0; i < sigs.length; i += 2) {
      if (doc.y + boxH > doc.page.height - doc.page.margins.bottom) doc.addPage();
      const top = doc.y;
      sigs.slice(i, i + 2).forEach((s, j) => {
        const x = left + j * (colW + 24);
        if (isDecodablePng(s.png)) {
          try {
            doc.image(s.png, x, top, { fit: [colW, 60] });
          } catch {
            /* sin trazo, quedan los datos */
          }
        }
        doc.moveTo(x, top + 64).lineTo(x + colW, top + 64).lineWidth(0.75).strokeColor(INK).stroke();
        const when = new Date(s.signedAt).toLocaleString('es-PE', { ...LIMA, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
        const lines = [
          s.signerName,
          s.signerRole ?? '',
          s.signerDocument ? `Doc. ${s.signerDocument}` : '',
          `${when} (hora de Lima) · ${s.method === 'REMOTE' ? 'firma a distancia' : 'firma presencial'}`,
        ].filter(Boolean);
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor(INK).text(t(lines[0]), x, top + 68, { width: colW });
        doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(t(lines.slice(1).join('\n')), x, doc.y, { width: colW });
      });
      doc.y = top + boxH;
    }
  }

  /** Encabezado (logo y título) y pie (nomenclatura y página x de y) en todas las páginas menos la carátula. */
  private chrome(doc: PDFKit.PDFDocument, input: DeliverablePdfInput) {
    const range = doc.bufferedPageRange();
    let logo: Buffer | null = null;
    try {
      logo = Buffer.from(KUBO_LOGO_PNG_BASE64, 'base64');
    } catch {
      logo = null;
    }
    for (let i = range.start + 1; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const left = doc.page.margins.left;
      const cw = this.cw(doc);
      const bottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      if (logo) {
        try {
          doc.image(logo, left, 22, { fit: [60, 18] });
        } catch {
          /* sin logo */
        }
      }
      doc
        .font('Helvetica')
        .fontSize(PDF_SIZES.footer)
        .fillColor(MUTED)
        .text(t(input.title), left + 70, 28, { width: cw - 70, align: 'right', lineBreak: false, ellipsis: true });
      doc.moveTo(left, 44).lineTo(left + cw, 44).lineWidth(0.75).strokeColor(BLUE).stroke();
      const fy = doc.page.height - 48;
      doc.moveTo(left, fy).lineTo(left + cw, fy).lineWidth(0.5).strokeColor(BORDER).stroke();
      doc.font('Helvetica').fontSize(PDF_SIZES.footer).fillColor(MUTED);
      doc.text(input.nomenclature, left, fy + 8, { width: cw / 2, lineBreak: false });
      doc.text(`Página ${i + 1} de ${range.count}`, left + cw / 2, fy + 8, { width: cw / 2, align: 'right', lineBreak: false });
      doc.page.margins.bottom = bottom;
    }
  }
}
