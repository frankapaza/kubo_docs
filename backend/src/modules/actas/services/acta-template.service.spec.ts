import { ActaTemplateService } from './acta-template.service';

const meeting: any = { title: 'Seguimiento semanal', scheduledAt: new Date('2026-12-01T15:00:00Z'), location: 'Google Meet' };
const participants: any[] = [
  { fullName: 'Ana Pérez', role: 'Jefa de proyecto', email: 'ana@kubo.pe', phone: '+51 999 111 222', attended: 1 },
  { fullName: 'Luis | Rojas', role: null, email: null, phone: null, attended: 0 },
];

describe('ActaTemplateService', () => {
  it('acta con IA: estructura de la metodología, hora de Perú y tablas', () => {
    const md = new ActaTemplateService().renderFromAI({
      meeting,
      participants,
      draft: {
        objetivo: 'Revisar el avance del sprint 3.',
        resumen: 'Se revisó el avance.',
        agenda: ['Avance', 'Riesgos'],
        desarrollo: 'Se presentó el avance.',
        acuerdos: ['Priorizar el reporte diario'],
        tareas: [{ responsable: 'Ana Pérez', descripcion: 'Enviar el cronograma', fechaLimite: '2026-12-05' }],
        proximaReunion: { fecha: '2026-12-08', temas: ['Demo'] },
      },
    });
    const headings = md.split('\n').filter((l) => l.startsWith('## '));
    expect(headings).toEqual([
      '## 1. Objetivo de la reunión',
      '## 2. Resumen ejecutivo',
      '## 3. Participantes',
      '## 4. Temas tratados',
      '## 5. Desarrollo',
      '## 6. Acuerdos',
      '## 7. Compromisos',
      '## 8. Próxima reunión',
    ]);
    // 15:00 UTC = 10:00 en Lima
    expect(md).toMatch(/\*\*Fecha:\*\* .*10:00.*hora de Perú/);
    expect(md).toContain('**Lugar o enlace:** Google Meet');
    expect(md).toContain('| Ana Pérez | Jefa de proyecto | ana@kubo.pe | +51 999 111 222 | Asistió |');
    expect(md).toContain('| Luis Rojas | — | — | — | No asistió |');
    expect(md).toContain('| 1 | Enviar el cronograma | Ana Pérez | 2026-12-05 |');
    expect(md).toContain('- Demo');
  });

  it('lo que la IA no dedujo queda como [Completar], nunca como texto de relleno', () => {
    const md = new ActaTemplateService().renderFromAI({
      meeting,
      participants: [],
      draft: { resumen: '', agenda: [], desarrollo: '', acuerdos: [], tareas: [] },
    });
    expect(md).toContain('[Completar] objetivo de la reunión.');
    expect(md).toContain('[Completar] participantes de la reunión.');
    expect(md).toContain('[Completar] fecha, hora y temas de la próxima reunión');
    expect(md).not.toMatch(/_Sin |_Agregar/);
  });

  it('sin IA, la transcripción va como anexo y no en el desarrollo', () => {
    const md = new ActaTemplateService().render({ meeting, participants, agenda: [], transcriptionText: 'Texto largo de la grabación' });
    const desarrollo = md.split('## 4. Desarrollo')[1].split('## 5.')[0];
    expect(desarrollo).not.toContain('Texto largo de la grabación');
    expect(md).toContain('## Anexo: transcripción\nTexto largo de la grabación');
  });
});
