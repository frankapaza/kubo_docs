import type { StoredRouteHop } from '../entities/monitor-route-trace.entity';

/**
 * La tabla de una medición de ruta en el formato de WinMTR, que es el que
 * reconocen los proveedores de internet:
 *
 *   |                Host              -   %  | Sent | Recv | Best | Avrg | Wrst | Last |
 *
 * El pie no dice «WinMTR»: dice desde qué sonda, a qué destino y cuándo se
 * midió (hora de Lima), para que el reporte sea lo que es.
 */
const WIDTH = 90;
const LIMA = { timeZone: 'America/Lima' } as const;

function center(text: string): string {
  const inner = WIDTH;
  const t = text.slice(0, inner);
  const left = Math.floor((inner - t.length) / 2);
  return `|${' '.repeat(left)}${t}${' '.repeat(inner - left - t.length)}|`;
}

const num = (n: number, w = 4) => String(Math.max(0, Math.round(n))).padStart(w, ' ');

function lossPct(h: Pick<StoredRouteHop, 'sent' | 'recv'>): number {
  return h.sent ? Math.round((100 * (h.sent - h.recv)) / h.sent) : 0;
}

function hostLabel(h: StoredRouteHop): string {
  const name = h.ip ? (h.host || h.ip) : 'No response from host';
  // WinMTR alinea el nombre a la derecha en 40 caracteres; uno más largo se recorta por la izquierda.
  return name.length > 40 ? name.slice(name.length - 40) : name.padStart(40, ' ');
}

export function fmtLima(d: Date): string {
  const p = new Intl.DateTimeFormat('es-PE', { ...LIMA, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return p.replace(',', '');
}

export function formatWinMtr(t: {
  hops: StoredRouteHop[];
  probeCode: string;
  target: string;
  resolvedIp: string | null;
  startedAt: Date | null;
  finishedAt: Date | null;
}): string {
  const dashes = `|${'-'.repeat(WIDTH)}|`;
  const lines = [
    dashes,
    center('MTR statistics · KUBO Monitor'),
    `|${'Host'.padStart(27, ' ')}${' '.repeat(14)}-   %  | Sent | Recv | Best | Avrg | Wrst | Last |`,
    `|${'-'.repeat(48)}|------|------|------|------|------|------|`,
  ];
  for (const h of t.hops) {
    lines.push(
      `|${hostLabel(h)} - ${num(lossPct(h))} | ${num(h.sent)} | ${num(h.recv)} | ${num(h.bestMs)} | ${num(h.avgMs)} | ${num(h.worstMs)} | ${num(h.lastMs)} |`,
    );
  }
  lines.push(`|${'_'.repeat(48)}|______|______|______|______|______|______|`);
  const when =
    t.startedAt && t.finishedAt ? `${fmtLima(t.startedAt)} a ${fmtLima(t.finishedAt).slice(-5)} (hora de Lima)` : t.startedAt ? `${fmtLima(t.startedAt)} (hora de Lima)` : '';
  lines.push(`   KUBO Monitor · sonda ${t.probeCode} · destino ${t.target}${t.resolvedIp && t.resolvedIp !== t.target ? ` (${t.resolvedIp})` : ''}`);
  if (when) lines.push(`   Medido el ${when}`);
  return lines.join('\r\n');
}
