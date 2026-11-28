import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { Acta } from '../entities/acta.entity';
import { ActaSignature } from '../entities/acta-signature.entity';
import { ActaAnnex } from '../entities/acta-annex.entity';
import { WorkspaceSetting } from '../../workspace/entities/workspace-setting.entity';
import { MarkdownPdf, sanitizePdfText } from '../../../common/pdf/markdown-pdf.helper';
import { isDecodablePng } from '../../projects/expediente/image-check';

export interface PdfRenderContext {
  acta: Acta;
  meetingTitle?: string | null;
  projectName?: string | null;
  signatures?: ActaSignature[];
  /** Evidencias (foto y/o texto): «Anexos» al final, solo si hay alguna. */
  annexes?: ActaAnnex[];
  emisor?: WorkspaceSetting | null;
  emisorLogoBuffer?: Buffer | null;
  /** Nomenclatura del expediente (KUBO-COB-0015-ACT-REU V1.0), si el acta se lleva al expediente. */
  nomenclature?: string | null;
  /** Historial de revisiones del acta (elaborado, aprobado, firmado). */
  history?: ActaHistoryRow[];
}

export interface ActaHistoryRow {
  action: string;
  actor: string;
  date: Date | string;
  detail: string;
}

const COLORS = {
  primary: '#053777',
  ink: '#0F172A',
  muted: '#475569',
  border: '#E2E8F0',
  headerBg: '#F1F5F9',
  zebra: '#F8FAFC',
};

const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Borrador',
  IN_REVIEW: 'En revisión',
  APPROVED: 'Aprobada',
  EXPORTED: 'Exportada',
};

const fmt = (d: Date) => new Date(d).toLocaleString('es-PE', { timeZone: 'America/Lima' });

/** Cómo firmó cada persona y, si falta, qué le falta (spec 2026-11-28: dibujo, correo o ambos). */
export function signatureStatusLine(s: Pick<ActaSignature, 'method' | 'signedAt' | 'confirmEmail' | 'emailConfirmedAt'>): string {
  const mail = s.confirmEmail ? ` (${s.confirmEmail})` : '';
  const confirmed = s.emailConfirmedAt ? `Confirmado por correo${mail} ${fmt(s.emailConfirmedAt)}` : null;
  if (s.method === 'EMAIL') return confirmed ?? `Pendiente: confirmar por correo${mail}`;
  if (s.method === 'BOTH') return `Firmado en pantalla · ${confirmed ? confirmed.charAt(0).toLowerCase() + confirmed.slice(1) : `pendiente: confirmar por correo${mail}`}`;
  if (s.method === 'REMOTE') return s.emailConfirmedAt ? `Firmado a distancia${mail} ${fmt(s.emailConfirmedAt)}` : `Pendiente: firmar desde el enlace${mail}`;
  if (s.method === 'IN_PERSON') return `Firmado en pantalla ${fmt(s.signedAt)}`;
  return `Firmado: ${fmt(s.signedAt)}`;
}

@Injectable()
export class PdfRendererService {
  render(acta: Acta): Promise<Buffer> {
    return this.renderWith({ acta });
  }

  renderWith(ctx: PdfRenderContext): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        // bottom ampliado a 90 para dar espacio al footer de 3 líneas
        margins: { top: 60, bottom: 90, left: 56, right: 56 },
        bufferPages: true,
        info: {
          Title: `Acta #${ctx.acta.id}`,
          Author: ctx.emisor?.razonSocial ?? 'Kubo Platform',
          Subject: ctx.meetingTitle ?? 'Acta de reunión',
        },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      this.drawHeader(doc, ctx);
      this.drawBody(doc, ctx.acta.contentMarkdown ?? '');
      if (ctx.signatures && ctx.signatures.length > 0) {
        this.drawSignatures(doc, ctx.signatures);
      }
      // En un acta no hay secciones: toda evidencia va a «Anexos», con la misma numeración que en pantalla.
      const anexos = ctx.annexes ?? [];
      if (anexos.length > 0) this.drawAnnexes(doc, anexos);
      this.drawFooters(doc, ctx);

      doc.end();
    });
  }

  /** El mismo generador de Markdown que los demás PDF (un arreglo allí llega aquí). */
  private readonly md = new MarkdownPdf();

  private contentWidth(doc: PDFKit.PDFDocument): number {
    return this.md.contentWidth(doc);
  }

  private strip(s: string): string {
    return this.md.strip(s);
  }

  private ensureSpace(doc: PDFKit.PDFDocument, needed: number): void {
    this.md.ensureSpace(doc, needed);
  }

  private drawHeader(doc: PDFKit.PDFDocument, ctx: PdfRenderContext) {
    const w = doc.page.width;
    const emisor = ctx.emisor;
    const brandName = emisor?.razonSocial ?? 'KUBO DEVDOCS';
    const BAND_HEIGHT = 60;

    // Banda de marca superior
    doc.save();
    doc.rect(0, 0, w, BAND_HEIGHT).fill(COLORS.primary);
    doc.restore();

    // Logo a la izquierda (si hay imagen); si no, razón social con ellipsis
    const logoBuffer = ctx.emisorLogoBuffer;
    let titleX = 56;
    if (logoBuffer) {
      try {
        doc.image(logoBuffer, 56, 12, { fit: [120, 36] });
        titleX = 56 + 120 + 16;
      } catch {
        // Si el buffer no es una imagen válida, caemos al texto
      }
    }
    const titleText = logoBuffer
      ? 'ACTA DE REUNIÓN'
      : `${brandName.toUpperCase()}  ·  ACTA DE REUNIÓN`;
    doc
      .fillColor('white')
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(titleText, titleX, 18, {
        width: w - titleX - 56,
        align: 'left',
        lineBreak: false,
        ellipsis: true,
      });
    doc
      .fillColor('white')
      .font('Helvetica')
      .fontSize(9)
      .text(
        `${ctx.nomenclature ?? `Acta #${ctx.acta.id}  ·  Versión ${ctx.acta.version}`}  ·  Estado: ${
          STATUS_LABEL[ctx.acta.status] ?? ctx.acta.status
        }`,
        titleX,
        38,
        { width: w - titleX - 56, lineBreak: false },
      );

    // Metadata del acta (título + proyecto + aprobación)
    doc.y = BAND_HEIGHT + 16;
    doc.x = 56;
    doc.fillColor(COLORS.ink);
    if (ctx.meetingTitle) {
      doc
        .font('Helvetica-Bold')
        .fontSize(13)
        .text(ctx.meetingTitle, 56, doc.y, { width: w - 112 });
      doc.moveDown(0.2);
    }
    const meta: string[] = [];
    if (ctx.projectName) meta.push(`Proyecto: ${ctx.projectName}`);
    if (ctx.acta.approvedAt) {
      meta.push(`Aprobada: ${fmt(ctx.acta.approvedAt)}`);
    }
    if (meta.length > 0) {
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor(COLORS.muted)
        .text(meta.join('   ·   '), 56, doc.y, { width: w - 112 });
      doc.fillColor(COLORS.ink);
    }
    doc.moveDown(0.5);
    const y = doc.y;
    doc
      .strokeColor(COLORS.border)
      .lineWidth(0.5)
      .moveTo(56, y)
      .lineTo(w - 56, y)
      .stroke();
    doc.y = y + 10;
    doc.x = doc.page.margins.left;
    if (ctx.history?.length) this.drawHistory(doc, ctx.history);
  }

  /** Historial de revisiones, como en los demás documentos de la metodología. */
  private drawHistory(doc: PDFKit.PDFDocument, rows: ActaHistoryRow[]) {
    const esc = (s: string) => s.replace(/[|\r\n]+/g, ' ').trim() || '—';
    doc.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.primary).text('HISTORIAL DE REVISIONES', doc.page.margins.left, doc.y);
    doc.moveDown(0.3);
    doc.fillColor(COLORS.ink);
    this.drawTable(doc, [
      '| Acción | Responsable | Fecha | Detalle |',
      '| --- | --- | --- | --- |',
      ...rows.map((r) => `| ${esc(r.action)} | ${esc(r.actor)} | ${new Date(r.date).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })} | ${esc(r.detail)} |`),
    ]);
    doc.moveDown(0.6);
  }

  private drawBody(doc: PDFKit.PDFDocument, markdown: string) {
    this.md.drawBody(doc, markdown);
  }

  private drawTable(doc: PDFKit.PDFDocument, lines: string[]) {
    this.md.drawTable(doc, lines);
  }

  private drawAnnexes(doc: PDFKit.PDFDocument, annexes: ActaAnnex[]) {
    const cw = this.contentWidth(doc);
    doc.addPage();
    doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(14).text('Anexos', doc.page.margins.left, doc.y, { width: cw });
    doc.moveDown(0.6);
    annexes.forEach((a, i) => {
      // png-js lanza fuera de cualquier try/catch si el PNG está dañado: se comprueba antes.
      const usable = !!a.image && (a.image.subarray(0, 4).toString('hex') !== '89504e47' || isDecodablePng(a.image));
      let imgH = 0;
      if (usable) {
        try {
          const img = (doc as unknown as { openImage(b: Buffer): { width: number; height: number } }).openImage(a.image!);
          imgH = Math.min(300, (cw * img.height) / Math.max(1, img.width));
        } catch {
          imgH = 0;
        }
      }
      this.ensureSpace(doc, imgH + 60);
      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10.5).text(`Anexo ${i + 1}`, doc.page.margins.left, doc.y, { width: cw });
      doc.moveDown(0.3);
      if (a.image && !imgH) {
        doc.font('Helvetica-Oblique').fontSize(9).fillColor(COLORS.muted).text('[La imagen no se pudo incluir]', { width: cw });
      }
      if (a.image && imgH) {
        const top = doc.y;
        try {
          doc.image(a.image, doc.page.margins.left, top, { fit: [cw, imgH], align: 'center' });
          doc.y = top + imgH + 6;
        } catch {
          doc.font('Helvetica-Oblique').fontSize(9).fillColor(COLORS.muted).text('[La imagen no se pudo incluir]', { width: cw });
        }
      }
      if (a.caption) {
        doc.font('Helvetica').fontSize(10).fillColor(COLORS.ink).text(sanitizePdfText(a.caption), doc.page.margins.left, doc.y, { width: cw });
      }
      doc.moveDown(1);
    });
  }

  private drawSignatures(doc: PDFKit.PDFDocument, sigs: ActaSignature[]) {
    const cw = this.contentWidth(doc);
    this.ensureSpace(doc, 140);
    doc.moveDown(0.6);
    doc
      .fillColor(COLORS.ink)
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('Firmas', doc.page.margins.left, doc.y, { width: cw });
    doc.moveDown(0.4);

    const cellW = (cw - 16) / 2;
    const cellH = 112;
    let x = doc.page.margins.left;
    let y = doc.y;

    sigs.forEach((s, idx) => {
      if (y + cellH > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
        y = doc.page.margins.top;
        x = doc.page.margins.left;
      }
      doc
        .strokeColor(COLORS.border)
        .lineWidth(0.6)
        .rect(x, y, cellW, cellH)
        .stroke();
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica')
        .fontSize(8)
        .text(s.signerRole ?? 'Participante', x + 10, y + 8, {
          width: cellW - 20,
          lineBreak: false,
        });

      const sigLineY = y + cellH - 50;
      if (s.signaturePng) {
        try {
          doc.image(s.signaturePng, x + 14, y + 18, { fit: [cellW - 28, sigLineY - (y + 18) - 4], align: 'center', valign: 'bottom' });
        } catch {
          // Un trazo ilegible no impide emitir el acta: queda la línea y los datos.
        }
      }
      doc
        .strokeColor(COLORS.ink)
        .lineWidth(0.6)
        .moveTo(x + 14, sigLineY)
        .lineTo(x + cellW - 14, sigLineY)
        .stroke();
      doc
        .fillColor(COLORS.ink)
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text(sanitizePdfText(s.signerName), x + 10, sigLineY + 4, { width: cellW - 20, lineBreak: false, ellipsis: true });

      // DNI y estado en líneas propias: el estado de las firmas por correo es largo.
      const meta = s.signerDocument ? `DNI: ${s.signerDocument}` : '';
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(COLORS.muted)
        .text(meta, x + 10, sigLineY + 18, { width: cellW - 20, lineBreak: false });
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(COLORS.muted)
        .text(signatureStatusLine(s), x + 10, sigLineY + 28, { width: cellW - 20, lineBreak: false, ellipsis: true });
      doc
        .font('Courier')
        .fontSize(6.5)
        .fillColor(COLORS.muted)
        .text(
          `hash ${s.signatureHash.slice(0, 16)}…${s.signatureHash.slice(-8)}`,
          x + 10,
          sigLineY + 38,
          { width: cellW - 20, lineBreak: false },
        );

      if (idx % 2 === 0) {
        x += cellW + 16;
      } else {
        x = doc.page.margins.left;
        y += cellH + 14;
      }
    });

    if (sigs.length % 2 === 1) {
      doc.y = y + cellH + 8;
    } else {
      doc.y = y + 8;
    }
    doc.x = doc.page.margins.left;
  }

  private drawFooters(doc: PDFKit.PDFDocument, ctx: PdfRenderContext) {
    const range = doc.bufferedPageRange();
    const e = ctx.emisor;
    const brand = e?.razonSocial ?? 'Kubo Platform';

    // Construir 2 líneas de membrete
    const line1Parts: string[] = [];
    if (e?.ruc) line1Parts.push(`RUC ${e.ruc}`);
    if (e?.address) line1Parts.push(e.address);
    const line2Parts: string[] = [];
    if (e?.phone) line2Parts.push(e.phone);
    if (e?.email) line2Parts.push(e.email);
    if (e?.website) line2Parts.push(e.website);

    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      const w = doc.page.width;
      const h = doc.page.height;

      // Neutralizamos el margen inferior de ESTA página mientras dibujamos
      // el footer. Sin esto PDFKit auto-inserta una nueva página después
      // de cada `doc.text()` porque cree que estamos pasando el área útil.
      const origBottomMargin = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;

      try {
        // Línea divisoria sutil encima del footer
        doc
          .strokeColor(COLORS.border)
          .lineWidth(0.5)
          .moveTo(56, h - 70)
          .lineTo(w - 56, h - 70)
          .stroke();

        // Membrete del emisor (2 líneas)
        doc.font('Helvetica').fontSize(7.5).fillColor(COLORS.muted);
        if (line1Parts.length > 0) {
          doc.text(line1Parts.join('  ·  '), 56, h - 62, {
            width: w - 112,
            align: 'center',
            lineBreak: false,
            ellipsis: true,
          });
        }
        if (line2Parts.length > 0) {
          doc.text(line2Parts.join('  ·  '), 56, h - 51, {
            width: w - 112,
            align: 'center',
            lineBreak: false,
            ellipsis: true,
          });
        }

        // Marca + paginación
        doc.font('Helvetica-Bold').fontSize(7.5).fillColor(COLORS.muted);
        doc.text(
          `${brand}  ·  Página ${i + 1} de ${range.count}`,
          56,
          h - 36,
          { width: w - 112, align: 'center', lineBreak: false },
        );
      } finally {
        doc.page.margins.bottom = origBottomMargin;
      }
    }
  }
}
