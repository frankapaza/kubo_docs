import { CATALOG } from '../../projects/expediente/deliverable-catalog';
import { NTP_29110, assertNcTransition, nextCode, requirementOrFail, standardOrFail, suggestedStatus } from './iso';

describe('norma NTP-ISO/IEC 29110', () => {
  it('trae los 10 procesos del perfil básico (PM.1-4, SI.1-6)', () => {
    expect(NTP_29110.requirements.map((r) => r.clause)).toEqual(['PM.1', 'PM.2', 'PM.3', 'PM.4', 'SI.1', 'SI.2', 'SI.3', 'SI.4', 'SI.5', 'SI.6']);
  });

  it('cada evidencia sugerida es un tipo real del expediente', () => {
    const types = new Set(CATALOG.map((e) => e.type));
    for (const r of NTP_29110.requirements) for (const t of r.evidenceTypes) expect({ clause: r.clause, t, ok: types.has(t) }).toEqual({ clause: r.clause, t, ok: true });
  });

  it('rechaza normas y requisitos desconocidos', () => {
    expect(() => standardOrFail('ISO 9999')).toThrow(/Norma desconocida/);
    expect(() => requirementOrFail(NTP_29110, 'XX.1')).toThrow(/no es un requisito/);
  });

  it('sugerencia de estado por la evidencia', () => {
    expect(suggestedStatus(3, 2, 0)).toBe('CUMPLE');
    expect(suggestedStatus(1, 1, 0)).toBe('PARCIAL');
    expect(suggestedStatus(0, 0, 1)).toBe('PARCIAL');
    expect(suggestedStatus(0, 0, 0)).toBe('NO_CUMPLE');
  });
});

describe('ciclo de una no conformidad', () => {
  const empty = { rootCause: null, action: null, effectivenessNote: null };
  it('abierta → tratamiento → verificación (con causa y acción) → cerrada (con eficacia)', () => {
    expect(() => assertNcTransition('ABIERTA', 'EN_TRATAMIENTO', empty)).not.toThrow();
    expect(() => assertNcTransition('EN_TRATAMIENTO', 'VERIFICACION', empty)).toThrow(/causa raíz/);
    expect(() => assertNcTransition('EN_TRATAMIENTO', 'VERIFICACION', { ...empty, rootCause: 'x', action: 'y' })).not.toThrow();
    expect(() => assertNcTransition('VERIFICACION', 'CERRADA', empty)).toThrow(/eficacia/);
    expect(() => assertNcTransition('VERIFICACION', 'EN_TRATAMIENTO', empty)).not.toThrow();
  });

  it('no salta pasos ni reabre una cerrada', () => {
    expect(() => assertNcTransition('ABIERTA', 'CERRADA', { rootCause: 'x', action: 'y', effectivenessNote: 'z' })).toThrow(/no pasa a/);
    expect(() => assertNcTransition('CERRADA', 'EN_TRATAMIENTO', empty)).toThrow();
  });

  it('códigos correlativos', () => {
    expect(nextCode('NC', null)).toBe('NC-0001');
    expect(nextCode('NC', 'NC-0041')).toBe('NC-0042');
    expect(nextCode('PR', 'PR-09', 2)).toBe('PR-10');
  });
});
