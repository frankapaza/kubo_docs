/**
 * Helper compartido para renderizar markdown a PDF con PDFKit: actas,
 * documentos comerciales, manuales y entregables usan el mismo, así que un
 * arreglo aquí llega a todos.
 */

/** Colores de marca Kubo para todos los PDF. */
export const PDF_COLORS = {
  primary: '#053777',
  primaryTint: '#E8EEF7',
  ink: '#0F172A',
  muted: '#475569',
  border: '#E2E8F0',
  headerBg: '#E8EEF7',
  zebra: '#F8FAFC',
};

/** Escala tipográfica única (pt). */
export const PDF_SIZES = { h1: 14, h2: 12, h3: 10.5, body: 10, table: 9, caption: 8.5, footer: 8 };

/**
 * Las fuentes estándar de PDF (Helvetica) solo tienen WinAnsi: «≥», «→»,
 * «✓» o un emoji salen como basura. Se cambian por equivalentes legibles y los
 * pictogramas se quitan. Lo que sí existe en WinAnsi (á, ñ, «», –, “”, …, €) queda.
 */
export function sanitizePdfText(s: string): string {
  return s
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/≠/g, '!=')
    .replace(/[→⇒➜➔]/g, '->')
    .replace(/[←⇐]/g, '<-')
    .replace(/[✓✔✅☑]/g, '[OK]')
    .replace(/[✗✘❌]/g, '[X]')
    .replace(/[●▪◦]/g, '·')
    .replace(/ /g, ' ')
    .replace(/[​-‍️︎]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[^\u0000-ÿŒœŠšŸŽžƒˆ˜–—‘-„†-•…‰‹›€™]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

const HEADING = /^(#{1,6})\s+(.*)$/;
const BULLET = /^(\s*)([-*+])\s+(.*)$/;
const NUMBERED = /^(\s*)(\d+)[.)]\s+(.*)$/;
const RULE = /^(-{3,}|_{3,}|\*{3,})$/;

export class MarkdownPdf {
  contentWidth(doc: PDFKit.PDFDocument): number {
    return doc.page.width - doc.page.margins.left - doc.page.margins.right;
  }

  /** Quita marcas de formato en línea (el PDF no las interpreta) y limpia caracteres sin glifo. */
  strip(s: string): string {
    return sanitizePdfText(
      s
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/__(.+?)__/g, '$1')
        .replace(/(^|[\s(])\*(\S(?:.*?\S)?)\*(?=[\s).,;:!?]|$)/g, '$1$2')
        .replace(/(^|[\s(])_(\S(?:.*?\S)?)_(?=[\s).,;:!?]|$)/g, '$1$2')
        .replace(/`(.+?)`/g, '$1')
        .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)'),
    );
  }

  ensureSpace(doc: PDFKit.PDFDocument, needed: number): void {
    if (doc.y + needed > doc.page.height - doc.page.margins.bottom) {
      doc.addPage();
    }
  }

  drawBody(doc: PDFKit.PDFDocument, markdown: string): void {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    const cw = this.contentWidth(doc);
    const left = doc.page.margins.left;

    const isBlock = (t: string) => HEADING.test(t) || t.startsWith('|') || RULE.test(t);

    let i = 0;
    while (i < lines.length) {
      const raw = lines[i];
      const t = raw.trim();

      if (!t) {
        doc.moveDown(0.35);
        i++;
        continue;
      }

      const h = HEADING.exec(t);
      if (h) {
        const level = h[1].length;
        const size = level === 1 ? PDF_SIZES.h1 : level === 2 ? PDF_SIZES.h2 : PDF_SIZES.h3;
        const text = this.strip(h[2]);
        doc.font('Helvetica-Bold').fontSize(size);
        // El título arrastra al menos tres líneas de cuerpo: no queda huérfano al pie.
        this.ensureSpace(doc, doc.heightOfString(text || ' ', { width: cw }) + 3 * 14);
        doc.moveDown(level <= 2 ? 0.3 : 0.15);
        doc
          .fillColor(level <= 2 ? PDF_COLORS.primary : PDF_COLORS.ink)
          .font('Helvetica-Bold')
          .fontSize(size)
          .text(text, left, doc.y, { width: cw });
        doc.moveDown(0.2);
        i++;
        continue;
      }
      if (RULE.test(t)) {
        this.ensureSpace(doc, 10);
        const y = doc.y + 3;
        doc.strokeColor(PDF_COLORS.border).lineWidth(0.5).moveTo(left, y).lineTo(left + cw, y).stroke();
        doc.y = y + 8;
        i++;
        continue;
      }
      if (t.startsWith('|')) {
        const tableLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          tableLines.push(lines[i]);
          i++;
        }
        this.drawTable(doc, tableLines);
        doc.moveDown(0.3);
        continue;
      }
      if (BULLET.test(raw) || NUMBERED.test(raw)) {
        doc.fillColor(PDF_COLORS.ink).font('Helvetica').fontSize(PDF_SIZES.body);
        while (i < lines.length && (BULLET.test(lines[i]) || NUMBERED.test(lines[i]))) {
          const b = BULLET.exec(lines[i]);
          const n = b ? null : NUMBERED.exec(lines[i]);
          const m = (b ?? n)!;
          const indent = Math.min(4, Math.floor(m[1].replace(/\t/g, '  ').length / 2));
          const marker = b ? (indent ? '–' : '•') : `${n![2]}.`;
          const text = this.strip(m[3]);
          const x = left + 6 + indent * 12;
          const gap = b ? 12 : 18;
          const w = cw - (x - left) - gap;
          this.ensureSpace(doc, doc.heightOfString(text || ' ', { width: w }) + 2);
          const y = doc.y;
          doc.text(marker, x, y, { lineBreak: false });
          doc.text(text, x + gap, y, { width: w, align: 'left', lineGap: 2 });
          i++;
        }
        doc.x = left;
        doc.moveDown(0.2);
        continue;
      }

      const para: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !isBlock(lines[i].trim()) &&
        !BULLET.test(lines[i]) &&
        !NUMBERED.test(lines[i])
      ) {
        para.push(lines[i].trim());
        i++;
      }
      // Guarda: una línea que no encaja en nada se imprime tal cual y se avanza (nunca un bucle sin fin).
      if (!para.length) {
        para.push(t);
        i++;
      }
      const text = this.strip(para.join(' '));
      doc.fillColor(PDF_COLORS.ink).font('Helvetica').fontSize(PDF_SIZES.body);
      this.ensureSpace(doc, Math.min(doc.heightOfString(text || ' ', { width: cw, lineGap: 2 }) + 2, 3 * 14));
      doc.text(text, left, doc.y, { width: cw, align: 'justify', lineGap: 2 });
      doc.moveDown(0.3);
    }
  }

  drawTable(doc: PDFKit.PDFDocument, lines: string[]): void {
    const rows = lines
      .map((l) => l.trim())
      .filter((l) => l.startsWith('|'))
      .map((l) =>
        l
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim()),
      );
    if (rows.length === 0) return;
    const isSep = (r: string[]) => r.every((c) => /^:?-+:?$/.test(c));
    const header = rows[0].map((c) => this.strip(c));
    const ncols = header.length;
    if (ncols === 0) return;
    const body = (rows.length > 1 && isSep(rows[1]) ? rows.slice(2) : rows.slice(1)).map((r) =>
      Array.from({ length: ncols }, (_, k) => this.strip(r[k] ?? '')),
    );
    const startX = doc.page.margins.left;
    const tableWidth = this.contentWidth(doc);
    const pad = 5;

    // Ancho proporcional al texto de cada columna (con un mínimo).
    const weight = header.map((h, c) => {
      const lens = [h, ...body.map((r) => r[c])].map((x) => Math.min(60, x.length));
      return Math.max(4, lens.reduce((a, b) => a + b, 0) / lens.length);
    });
    const total = weight.reduce((a, b) => a + b, 0);
    const min = tableWidth * Math.min(0.12, 1 / ncols);
    let widths = weight.map((w) => Math.max(min, (w / total) * tableWidth));
    const scale = tableWidth / widths.reduce((a, b) => a + b, 0);
    widths = widths.map((w) => w * scale);
    const xs = widths.map((_, c) => startX + widths.slice(0, c).reduce((a, b) => a + b, 0));
    const bottom = () => doc.page.height - doc.page.margins.bottom;
    const maxCell = () => bottom() - doc.page.margins.top - 60;

    const drawHeader = (y: number): number => {
      doc.font('Helvetica-Bold').fontSize(PDF_SIZES.table);
      const hh = Math.max(20, ...header.map((h, c) => doc.heightOfString(h || ' ', { width: widths[c] - pad * 2 }) + 10));
      doc.save().rect(startX, y, tableWidth, hh).fill(PDF_COLORS.headerBg).restore();
      doc.fillColor(PDF_COLORS.primary).font('Helvetica-Bold').fontSize(PDF_SIZES.table);
      header.forEach((h, c) => doc.text(h, xs[c] + pad, y + 5, { width: widths[c] - pad * 2 }));
      doc.strokeColor(PDF_COLORS.border).lineWidth(0.5).rect(startX, y, tableWidth, hh).stroke();
      return y + hh;
    };

    this.ensureSpace(doc, 20 + 24);
    let y = drawHeader(doc.y);

    body.forEach((r, ri) => {
      doc.font('Helvetica').fontSize(PDF_SIZES.table);
      let rowH = 16;
      r.forEach((c, ci) => {
        rowH = Math.max(rowH, doc.heightOfString(c || ' ', { width: widths[ci] - pad * 2 }) + 10);
      });
      rowH = Math.min(rowH, maxCell());
      if (y + rowH > bottom()) {
        doc.addPage();
        y = drawHeader(doc.page.margins.top);
      }
      if (ri % 2 === 1) doc.save().rect(startX, y, tableWidth, rowH).fill(PDF_COLORS.zebra).restore();
      doc.fillColor(PDF_COLORS.ink).font('Helvetica').fontSize(PDF_SIZES.table);
      r.forEach((c, ci) => {
        doc.text(c, xs[ci] + pad, y + 5, { width: widths[ci] - pad * 2, height: rowH - 8, ellipsis: true });
      });
      doc.strokeColor(PDF_COLORS.border).lineWidth(0.4);
      doc.moveTo(startX, y + rowH).lineTo(startX + tableWidth, y + rowH).stroke();
      doc.moveTo(startX, y).lineTo(startX, y + rowH).stroke();
      doc.moveTo(startX + tableWidth, y).lineTo(startX + tableWidth, y + rowH).stroke();
      y += rowH;
    });
    doc.y = y + 4;
    doc.x = doc.page.margins.left;
  }
}
