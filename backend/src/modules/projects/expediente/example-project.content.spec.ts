import { DEFAULT_TEMPLATES, sectionStatus } from './deliverable-document';
import { EXAMPLE_DOCS } from './example-project.content';

describe('proyecto de ejemplo', () => {
  it('cada texto cae en una sección real de la plantilla de su tipo', () => {
    for (const [type, bodies] of Object.entries(EXAMPLE_DOCS)) {
      const titles = DEFAULT_TEMPLATES[type].map((s) => s.title);
      for (const title of Object.keys(bodies)) expect({ type, title, ok: titles.includes(title) }).toEqual({ type, title, ok: true });
    }
  });

  it('los textos están completos (sin «[Completar]»)', () => {
    for (const bodies of Object.values(EXAMPLE_DOCS)) {
      for (const body of Object.values(bodies)) expect(sectionStatus(body)).toBe('COMPLETA');
    }
  });
});
