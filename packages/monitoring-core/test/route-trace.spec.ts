import { lossPct, parsePingSeries, parseTracert, traceRoute } from '../src/route-trace';

const TRACERT_ES = `
Traza a la dirección 144.91.0.10 sobre un máximo de 30 saltos

  1     1 ms    <1 ms    <1 ms  172.16.100.1
  2     4 ms     3 ms     5 ms  10.187.0.1
  3     *        *        *     Tiempo de espera agotado para esta solicitud.
  4    75 ms    76 ms    75 ms  4.69.0.1
  5   117 ms   118 ms   120 ms  144.91.0.10

Traza completa.
`;

const PING_EN = `
Pinging 10.187.0.1 with 32 bytes of data:
Reply from 10.187.0.1: bytes=32 time=3ms TTL=63
Request timed out.
Reply from 10.187.0.1: bytes=32 time<1ms TTL=63
Reply from 10.187.0.1: bytes=32 time=12ms TTL=63

Ping statistics for 10.187.0.1:
    Packets: Sent = 4, Received = 3, Lost = 1 (25% loss),
`;

const PING_ES = `
Haciendo ping a 4.69.0.1 con 32 bytes de datos:
Respuesta desde 4.69.0.1: bytes=32 tiempo=75ms TTL=250
Respuesta desde 4.69.0.1: bytes=32 tiempo=80ms TTL=250
Tiempo de espera agotado para esta solicitud.
`;

describe('parseTracert', () => {
  it('lee saltos en español, con los que no responden y hasta el destino', () => {
    expect(parseTracert(TRACERT_ES, '144.91.0.10')).toEqual([
      { hop: 1, ip: '172.16.100.1' },
      { hop: 2, ip: '10.187.0.1' },
      { hop: 3, ip: null },
      { hop: 4, ip: '4.69.0.1' },
      { hop: 5, ip: '144.91.0.10' },
    ]);
  });

  it('no toma la línea del encabezado (la IP del destino) como salto', () => {
    expect(parseTracert(TRACERT_ES, '144.91.0.10')[0].hop).toBe(1);
  });

  it('quita los «no responde» del final', () => {
    expect(parseTracert('  1  1 ms 1 ms 1 ms 10.0.0.1\n  2  *  *  *  Request timed out.\n  3  * * * Request timed out.', '8.8.8.8')).toEqual([{ hop: 1, ip: '10.0.0.1' }]);
  });
});

describe('parsePingSeries', () => {
  it('cuenta respuestas y pérdidas en orden (inglés)', () => {
    expect(parsePingSeries(PING_EN, 4)).toEqual({ sent: 4, recv: 3, bestMs: 0, avgMs: 5, worstMs: 12, lastMs: 12 });
  });

  it('en español; si la última se perdió, «Last» es 0', () => {
    expect(parsePingSeries(PING_ES, 3)).toEqual({ sent: 3, recv: 2, bestMs: 75, avgMs: 78, worstMs: 80, lastMs: 0 });
  });

  it('sin ninguna línea reconocible usa lo planeado y 100 % de pérdida', () => {
    const s = parsePingSeries('', 300);
    expect(s).toMatchObject({ sent: 300, recv: 0 });
    expect(lossPct(s)).toBe(100);
  });
});

describe('traceRoute', () => {
  const deps = (over: Partial<Parameters<typeof traceRoute>[2] & object> = {}) => ({
    run: jest.fn(async (cmd: string, args: string[]) => {
      if (cmd === 'tracert' || cmd === 'traceroute') return TRACERT_ES;
      const ip = args[args.length - 1];
      return ip === '4.69.0.1' ? PING_ES : PING_EN.replace(/10\.187\.0\.1/g, ip);
    }),
    lookup: jest.fn(async () => '144.91.0.10'),
    reverse: jest.fn(async (ip: string) => (ip === '4.69.0.1' ? 'ae15.edge6.mia1.sp.lumen.tech' : null)),
    now: () => new Date('2026-11-29T15:00:00Z'),
    ...over,
  });

  it('resuelve el destino de una URL, mide cada salto y pone el nombre inverso', async () => {
    const d = deps();
    const r = await traceRoute('https://vmi2571371.contaboserver.net/api', 300, d);
    expect(d.lookup).toHaveBeenCalledWith('vmi2571371.contaboserver.net');
    expect(r.error).toBeNull();
    expect(r.resolvedIp).toBe('144.91.0.10');
    expect(r.hops.map((h) => [h.hop, h.host])).toEqual([
      [1, '172.16.100.1'],
      [2, '10.187.0.1'],
      [3, null],
      [4, 'ae15.edge6.mia1.sp.lumen.tech'],
      [5, '144.91.0.10'],
    ]);
    expect(r.hops[2]).toMatchObject({ ip: null, sent: 300, recv: 0 });
    expect(r.hops[3]).toMatchObject({ sent: 3, recv: 2, bestMs: 75 });
  });

  it('un destino con forma de opción ni llega a tracert', async () => {
    const d = deps();
    const r = await traceRoute('-n 9', 300, d);
    expect(r.error).toMatch(/inválido/);
    expect(d.run).not.toHaveBeenCalled();
  });

  it('si el DNS falla lo dice, sin saltos', async () => {
    const r = await traceRoute('no-existe.kubo', 300, deps({ lookup: jest.fn(async () => Promise.reject(new Error('ENOTFOUND'))) }));
    expect(r).toMatchObject({ hops: [], error: expect.stringMatching(/DNS/) });
  });

  it('si ping sale con error (hubo pérdidas) usa igual su salida', async () => {
    const run = jest.fn(async (cmd: string) => {
      if (cmd !== 'ping') return '  1  1 ms 1 ms 1 ms 10.0.0.1';
      throw Object.assign(new Error('ping terminó con código 1'), { stdout: PING_EN });
    });
    const r = await traceRoute('10.0.0.1', 4, deps({ run }));
    expect(r.hops[0]).toMatchObject({ sent: 4, recv: 3 });
  });
});
