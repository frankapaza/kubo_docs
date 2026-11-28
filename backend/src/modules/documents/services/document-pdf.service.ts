import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { CommercialDocument } from '../entities/commercial-document.entity';
import { WorkspaceSetting } from '../../workspace/entities/workspace-setting.entity';
import { MarkdownPdf, PDF_COLORS } from '../../../common/pdf/markdown-pdf.helper';
import { DocumentSignatory } from '../../document-signatories/entities/document-signatory.entity';

const DOCUMENT_TYPE_LABEL: Record<string, string> = {
  CONTRACT: 'Contrato',
  QUOTE: 'Cotización',
  NDA: 'Acuerdo de Confidencialidad',
  SOW: 'Statement of Work',
  TDR: 'Términos de Referencia',
  ADDENDUM: 'Addendum',
  OTHER: 'Documento',
  ACTA_CONFORMIDAD: 'Acta de conformidad',
};

const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Borrador',
  SENT: 'Enviado',
  SIGNED: 'Firmado',
  EXPIRED: 'Expirado',
  CANCELLED: 'Cancelado',
};

export interface DocumentPdfContext {
  doc: CommercialDocument;
  emisor?: WorkspaceSetting | null;
  emisorLogoBuffer?: Buffer | null;
  signatories?: DocumentSignatory[];
}

@Injectable()
export class DocumentPdfService {
  private readonly md = new MarkdownPdf();

  render(ctx: DocumentPdfContext): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 60, bottom: 90, left: 56, right: 56 },
        bufferPages: true,
        info: {
          Title: ctx.doc.title,
          Author: ctx.emisor?.razonSocial ?? 'Kubo Platform',
          Subject: DOCUMENT_TYPE_LABEL[ctx.doc.type] ?? 'Documento',
        },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      this.drawHeader(doc, ctx);
      this.md.drawBody(doc, ctx.doc.contentMarkdown ?? '');
      if (ctx.signatories && ctx.signatories.length > 0) {
        this.drawSignatories(doc, ctx.signatories);
      }
      this.drawFooters(doc, ctx);

      doc.end();
    });
  }

  private drawHeader(doc: PDFKit.PDFDocument, ctx: DocumentPdfContext) {
    const w = doc.page.width;
    const emisor = ctx.emisor;
    const BAND_HEIGHT = 56;

    // Banda superior con logo o razón social
    doc.save();
    doc.rect(0, 0, w, BAND_HEIGHT).fill(PDF_COLORS.primary);
    doc.restore();

    let titleX = 56;
    if (ctx.emisorLogoBuffer) {
      try {
        doc.image(ctx.emisorLogoBuffer, 56, 12, { fit: [110, 32] });
        titleX = 56 + 110 + 14;
      } catch {
        // buffer inválido — caemos al texto
      }
    }

    const brandName = emisor?.razonSocial ?? 'KUBO DEVDOCS';
    const typeLabel =
      DOCUMENT_TYPE_LABEL[ctx.doc.type]?.toUpperCase() ?? 'DOCUMENTO';
    const mainText = ctx.emisorLogoBuffer ? typeLabel : `${brandName.toUpperCase()}  ·  ${typeLabel}`;

    doc
      .fillColor('white')
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(mainText, titleX, 18, {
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
        `#${ctx.doc.id}  ·  Versión ${ctx.doc.version}  ·  ${STATUS_LABEL[ctx.doc.status] ?? ctx.doc.status}`,
        titleX,
        36,
        { width: w - titleX - 56, lineBreak: false },
      );

    // Posicionamos el cursor debajo de la banda para que el body empiece ahí.
    doc.y = BAND_HEIGHT + 16;
    doc.x = doc.page.margins.left;
    doc.fillColor(PDF_COLORS.ink);
  }

  private drawSignatories(doc: PDFKit.PDFDocument, sigs: DocumentSignatory[]) {
    const STATUS_LABEL: Record<string, string> = {
      PENDING: 'Pendiente',
      SIGNED: 'Firmó',
      REFUSED: 'No quiso firmar',
      ABSENT_EARLY: 'Asistió y se ausentó',
      ABSENT: 'No asistió',
    };
    const pageW = doc.page.width;
    const left = doc.page.margins.left;
    const usable = pageW - left - doc.page.margins.right;

    // Separador + título
    doc.moveDown(1.5);
    doc
      .strokeColor(PDF_COLORS.border)
      .lineWidth(0.5)
      .moveTo(left, doc.y)
      .lineTo(pageW - doc.page.margins.right, doc.y)
      .stroke();
    doc.moveDown(0.6);
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor(PDF_COLORS.ink)
      .text('FIRMANTES Y CONFORMIDAD', left, doc.y);
    doc.moveDown(0.5);

    // La tabla común: pagina sola y repite la cabecera si los firmantes no caben en la página.
    const cell = (v: string | null | undefined) => (v ?? '').replace(/[|\r\n]+/g, ' ').trim() || '—';
    this.md.drawTable(doc, [
      '| Nombre | Tipo | Cargo | N° Doc | Conformidad |',
      '| --- | --- | --- | --- | --- |',
      ...sigs.map(
        (s) =>
          `| ${cell(s.fullName)} | ${s.kind === 'INTERNAL' ? 'Interno' : 'Externo'} | ${cell(s.role)} | ${cell(s.documentNumber)} | ${STATUS_LABEL[s.conformityStatus] ?? s.conformityStatus} |`,
      ),
    ]);
    doc.fillColor(PDF_COLORS.ink);
    doc.moveDown(0.6);
  }

  private drawFooters(doc: PDFKit.PDFDocument, ctx: DocumentPdfContext) {
    const range = doc.bufferedPageRange();
    const e = ctx.emisor;
    const brand = e?.razonSocial ?? 'Kubo Platform';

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

      const origBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      try {
        doc
          .strokeColor(PDF_COLORS.border)
          .lineWidth(0.5)
          .moveTo(56, h - 70)
          .lineTo(w - 56, h - 70)
          .stroke();

        doc.font('Helvetica').fontSize(7.5).fillColor(PDF_COLORS.muted);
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

        doc.font('Helvetica-Bold').fontSize(7.5).fillColor(PDF_COLORS.muted);
        doc.text(
          `${brand}  ·  Página ${i + 1} de ${range.count}`,
          56,
          h - 36,
          { width: w - 112, align: 'center', lineBreak: false },
        );
      } finally {
        doc.page.margins.bottom = origBottom;
      }
    }
  }
}
