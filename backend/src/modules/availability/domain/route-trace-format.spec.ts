import { formatWinMtr } from './route-trace-format';

const hop = (hop: number, ip: string | null, host: string | null, sent: number, recv: number, b: number, a: number, w: number, l: number) => ({
  hop, ip, host, sent, recv, bestMs: b, avgMs: a, worstMs: w, lastMs: l,
});

describe('formatWinMtr', () => {
  const text = formatWinMtr({
    probeCode: 'oficina-01',
    target: 'vmi2571371.contaboserver.net',
    resolvedIp: '144.91.0.10',
    startedAt: new Date('2026-11-29T15:00:00Z'),
    finishedAt: new Date('2026-11-29T15:05:00Z'),
    hops: [
      hop(1, '172.16.100.1', '172.16.100.1', 300, 300, 1, 5, 272, 161),
      hop(2, null, null, 300, 0, 0, 0, 0, 0),
      hop(3, '4.69.0.1', 'ae15.edge6.mia1.sp.lumen.tech', 63, 3, 75, 75, 76, 76),
      hop(4, '144.91.0.10', 'vmi2571371.contaboserver.net', 303, 303, 117, 273, 1573, 647),
    ],
  });
  const lines = text.split('\r\n');

  it('tiene las columnas de WinMTR con el mismo ancho', () => {
    expect(lines[0]).toBe('|' + '-'.repeat(90) + '|');
    expect(lines[2]).toBe('|                       Host              -   %  | Sent | Recv | Best | Avrg | Wrst | Last |');
    expect(lines[3]).toBe('|------------------------------------------------|------|------|------|------|------|------|');
    for (const l of lines.slice(0, 9)) expect(l.length).toBe(92);
  });

  it('cada salto: nombre a la derecha en 40, pérdida y tiempos', () => {
    expect(lines[4]).toBe('|                            172.16.100.1 -    0 |  300 |  300 |    1 |    5 |  272 |  161 |');
    expect(lines[5]).toBe('|                   No response from host -  100 |  300 |    0 |    0 |    0 |    0 |    0 |');
    expect(lines[6]).toBe('|           ae15.edge6.mia1.sp.lumen.tech -   95 |   63 |    3 |   75 |   75 |   76 |   76 |');
    expect(lines[7]).toBe('|            vmi2571371.contaboserver.net -    0 |  303 |  303 |  117 |  273 | 1573 |  647 |');
    expect(lines[8]).toBe('|________________________________________________|______|______|______|______|______|______|');
  });

  it('el pie dice desde qué sonda, a qué destino y cuándo (hora de Lima), sin decir WinMTR', () => {
    expect(lines[9]).toBe('   KUBO Monitor · sonda oficina-01 · destino vmi2571371.contaboserver.net (144.91.0.10)');
    expect(lines[10]).toBe('   Medido el 29/11/2026 10:00 a 10:05 (hora de Lima)');
    expect(text).not.toMatch(/WinMTR/);
  });
});
