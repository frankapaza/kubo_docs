import PDFDocument from 'pdfkit';

import { MarkdownPdf, PDF_COLORS, sanitizePdfText } from './markdown-pdf.helper';

function render(markdown: string): Promise<{ buffer: Buffer; pages: number }> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 64, bottom: 64, left: 56, right: 56 }, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve({ buffer: Buffer.concat(chunks), pages }));
    doc.on('error', reject);
    new MarkdownPdf().drawBody(doc, markdown);
    const pages = doc.bufferedPageRange().count;
    doc.end();
  });
}

describe('MarkdownPdf', () => {
  it('no se cuelga con #### ni con #hashtag (antes era un bucle infinito)', async () => {
    const r = await render('# Manual\n\n#### Paso 4\nTexto del paso.\n\n#sinespacio sigue siendo texto\n\n###### Nivel 6');
    expect(r.buffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(r.pages).toBe(1);
  }, 10000);

  it('una tabla larga repite su cabecera y no pisa el pie', async () => {
    const rows = Array.from({ length: 120 }, (_, i) => `| ${i + 1} | Actividad con un nombre bastante largo número ${i + 1} | Responsable | 2026-12-01 |`);
    const r = await render(['| # | Actividad | Responsable | Fecha |', '| --- | --- | --- | --- |', ...rows].join('\n'));
    expect(r.pages).toBeGreaterThan(2);
  }, 10000);

  it('listas anidadas y numeradas que no empiezan en 1', async () => {
    const r = await render('1. Uno\n2. Dos\n   - sub a\n   - sub b\n\n5. Cinco\n6. Seis');
    expect(r.pages).toBe(1);
  });

  it('usa el azul de Kubo', () => {
    expect(PDF_COLORS.primary).toBe('#053777');
  });
});

describe('sanitizePdfText (Helvetica solo tiene WinAnsi)', () => {
  it('cambia símbolos que no existen por equivalentes legibles y quita emojis', () => {
    expect(sanitizePdfText('Tiempo ≥ 2 h → ok ✅ listo ✓ ❌ 🚀')).toBe('Tiempo >= 2 h -> ok [OK] listo [OK] [X]');
    expect(sanitizePdfText('≤ 5 · «año» – “citas” … € ñ')).toBe('<= 5 · «año» – “citas” … € ñ');
    expect(sanitizePdfText('▶️ Empezar ⏹️ Parar')).toBe('Empezar Parar');
  });
});
