// GENERADO — no editar; fuente: packages/monitoring-core/src
// Regenerar con: node scripts/sync-monitoring-core.mjs

import { spawn } from 'node:child_process';
import dns from 'node:dns/promises';
import net from 'node:net';

/**
 * Medición de ruta tipo WinMTR: descubre los saltos hacia el destino con
 * `tracert` y luego hace ping a cada salto una vez por segundo, en paralelo,
 * durante `durationSec`. El resultado es la tabla que pide un proveedor:
 * pérdida, enviados, recibidos y tiempos mejor/promedio/peor/último por salto.
 *
 * Los textos de `tracert` y `ping` vienen localizados (inglés o español): se
 * leen por forma (números, IPv4, «TTL=», «time/tiempo»), no por frases.
 */

export interface RouteHop {
  hop: number;
  /** null: el salto no respondió en el descubrimiento («No response from host»). */
  ip: string | null;
  /** Nombre inverso (PTR) si lo hay; si no, la IP. */
  host: string | null;
  sent: number;
  recv: number;
  bestMs: number;
  avgMs: number;
  worstMs: number;
  lastMs: number;
}

export interface RouteTraceResult {
  target: string;
  /** IP a la que se midió (el destino resuelto). */
  resolvedIp: string | null;
  startedAt: string;
  finishedAt: string;
  hops: RouteHop[];
  /** Por qué no se pudo medir (DNS, sin tracert…). */
  error: string | null;
}

export interface RouteTraceDeps {
  /** Ejecuta un programa y devuelve su salida, línea por línea, al terminar. */
  run: (cmd: string, args: string[], timeoutMs: number) => Promise<string>;
  lookup: (host: string) => Promise<string>;
  reverse: (ip: string) => Promise<string | null>;
  now: () => Date;
}

export const MAX_HOPS = 30;

const IPV4 = /\b(\d{1,3}(?:\.\d{1,3}){3})\b/g;

/** Saltos de la salida de `tracert -d` (o `traceroute -n`): número y IP, o null si no respondió. */
export function parseTracert(out: string, destination: string | null): { hop: number; ip: string | null }[] {
  const hops: { hop: number; ip: string | null }[] = [];
  for (const raw of out.split(/\r?\n/)) {
    const m = /^\s*(\d{1,2})\s+(.*)$/.exec(raw);
    if (!m) continue;
    const hop = Number(m[1]);
    if (hop < 1 || hop > MAX_HOPS || hops.some((h) => h.hop === hop)) continue;
    const ips = [...m[2].matchAll(IPV4)].map((x) => x[1]).filter((ip) => net.isIPv4(ip));
    hops.push({ hop, ip: ips.length ? ips[ips.length - 1] : null });
    if (destination && ips.includes(destination)) break;
  }
  // Los «no responde» del final (después del último salto que sí respondió) no aportan.
  while (hops.length && hops[hops.length - 1].ip === null) hops.pop();
  return hops;
}

const REPLY_TIME = /(?:time|tiempo)\s*([=<])\s*(\d+(?:[.,]\d+)?)\s*ms/i;
const LOSS_LINE = /timed out|tiempo de espera|unreachable|inaccesible|general failure|error general|transmit failed|error en la transmisi/i;

/** Estadísticas de la salida de `ping -n N`: cada respuesta (con TTL) o pérdida, en orden. */
export function parsePingSeries(out: string, planned: number): Omit<RouteHop, 'hop' | 'ip' | 'host'> {
  const times: number[] = [];
  let lost = 0;
  let last = 0;
  for (const line of out.split(/\r?\n/)) {
    if (/TTL=/i.test(line)) {
      const m = REPLY_TIME.exec(line);
      // «time<1ms»: menos de un milisegundo cuenta como 0.
      const ms = m && m[1] === '=' ? Math.round(Number(m[2].replace(',', '.'))) : 0;
      times.push(ms);
      last = ms;
    } else if (LOSS_LINE.test(line)) {
      lost += 1;
      last = 0;
    }
  }
  const sent = times.length + lost || planned;
  const recv = times.length;
  return {
    sent,
    recv,
    bestMs: recv ? Math.min(...times) : 0,
    avgMs: recv ? Math.round(times.reduce((a, b) => a + b, 0) / recv) : 0,
    worstMs: recv ? Math.max(...times) : 0,
    lastMs: last,
  };
}

/** Pérdida en % (entero, como WinMTR). */
export function lossPct(h: Pick<RouteHop, 'sent' | 'recv'>): number {
  return h.sent ? Math.round((100 * (h.sent - h.recv)) / h.sent) : 0;
}

function hostOf(target: string): string {
  const t = target.trim();
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) return new URL(t).hostname;
  } catch {
    /* no es URL */
  }
  return t.replace(/:\d+$/, '');
}

export async function traceRoute(
  target: string,
  durationSec: number,
  deps: RouteTraceDeps = defaultDeps(),
): Promise<RouteTraceResult> {
  const startedAt = deps.now().toISOString();
  const host = hostOf(target);
  const done = (partial: Partial<RouteTraceResult>): RouteTraceResult => ({
    target,
    resolvedIp: null,
    startedAt,
    finishedAt: deps.now().toISOString(),
    hops: [],
    error: null,
    ...partial,
  });
  // Un destino con forma de opción no debe llegar a tracert/ping como flag.
  if (!host || host.startsWith('-') || /\s/.test(host)) return done({ error: 'Destino inválido.' });

  let ip: string;
  try {
    ip = net.isIP(host) ? host : await deps.lookup(host);
  } catch {
    return done({ error: `No se pudo resolver ${host} (DNS).` });
  }
  if (!net.isIPv4(ip)) return done({ resolvedIp: ip, error: 'Solo se mide la ruta a destinos IPv4.' });

  const win = process.platform === 'win32';
  let discovery: { hop: number; ip: string | null }[];
  try {
    const out = win
      ? await deps.run('tracert', ['-d', '-h', String(MAX_HOPS), '-w', '800', ip], 150_000)
      : await deps.run('traceroute', ['-n', '-m', String(MAX_HOPS), '-w', '1', ip], 150_000);
    discovery = parseTracert(out, ip);
  } catch (e) {
    return done({ resolvedIp: ip, error: `No se pudo trazar la ruta: ${(e as Error).message}` });
  }
  if (!discovery.length) return done({ resolvedIp: ip, error: 'tracert no devolvió saltos.' });

  const count = Math.max(1, Math.min(3600, Math.round(durationSec)));
  const series = await Promise.all(
    discovery.map(async (h) => {
      if (!h.ip) return { sent: count, recv: 0, bestMs: 0, avgMs: 0, worstMs: 0, lastMs: 0 };
      const args = win ? ['-n', String(count), '-w', '1000', h.ip] : ['-c', String(count), '-i', '1', '-W', '1', h.ip];
      try {
        const out = await deps.run('ping', args, count * 1000 + 30_000);
        return parsePingSeries(out, count);
      } catch (e) {
        // `ping` sale con error si alguna respuesta se perdió; su salida sigue sirviendo.
        const out = (e as { stdout?: string }).stdout;
        return out ? parsePingSeries(out, count) : { sent: count, recv: 0, bestMs: 0, avgMs: 0, worstMs: 0, lastMs: 0 };
      }
    }),
  );
  const names = await Promise.all(discovery.map((h) => (h.ip ? deps.reverse(h.ip).catch(() => null) : Promise.resolve(null))));
  const hops: RouteHop[] = discovery.map((h, i) => ({ hop: h.hop, ip: h.ip, host: h.ip ? names[i] ?? h.ip : null, ...series[i] }));
  return done({ resolvedIp: ip, hops });
}

export function defaultDeps(): RouteTraceDeps {
  return {
    run: (cmd, args, timeoutMs) =>
      new Promise((resolve, reject) => {
        const child = spawn(cmd, args, { windowsHide: true });
        let stdout = '';
        child.stdout.on('data', (d: Buffer) => {
          // tracert/ping de Windows escriben en la página de códigos de la consola: los números e IP son ASCII.
          stdout += d.toString('latin1');
          if (stdout.length > 2_000_000) stdout = stdout.slice(-1_000_000);
        });
        const timer = setTimeout(() => child.kill(), timeoutMs);
        child.on('error', (e) => {
          clearTimeout(timer);
          reject(e);
        });
        child.on('close', (code) => {
          clearTimeout(timer);
          if (code === 0) resolve(stdout);
          else reject(Object.assign(new Error(`${cmd} terminó con código ${code}`), { stdout }));
        });
      }),
    lookup: async (host) => (await dns.lookup(host, { family: 4 })).address,
    reverse: async (ip) => {
      const timeout = new Promise<null>((r) => setTimeout(() => r(null), 2000));
      const names = await Promise.race([dns.reverse(ip).catch(() => [] as string[]), timeout]);
      return names && names.length ? names[0] : null;
    },
    now: () => new Date(),
  };
}
