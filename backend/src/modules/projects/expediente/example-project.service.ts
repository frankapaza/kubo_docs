import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Project } from '../entities/project.entity';
import { DEFAULT_TEMPLATES, sectionsFromTemplate } from './deliverable-document';
import { EXAMPLE_DOCS, EXAMPLE_PROJECT } from './example-project.content';
import { ExpedienteService } from './expediente.service';

/**
 * Crea el proyecto de ejemplo «Kubo Platform · Sistema de tickets» con su
 * expediente ágil y los documentos principales redactados (en borrador), para
 * que el equipo vea la metodología con un caso real. Idempotente: si ya
 * existe, lo devuelve sin tocarlo.
 */
@Injectable()
export class ExampleProjectService {
  private readonly logger = new Logger(ExampleProjectService.name);

  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    private readonly expediente: ExpedienteService,
  ) {}

  /**
   * Llena un proyecto existente con el ejemplo del sistema de tickets: solo los
   * entregables pendientes (sin versiones) y que apliquen; lo trabajado no se
   * toca. Todo queda en borrador para que el equipo lo revise y apruebe.
   */
  async fill(project: Project, actorUserId: number): Promise<{ filled: string[]; skipped: string[] }> {
    if (!project.workType) {
      throw new ConflictException({ code: 'INVALID_STATE', message: 'Primero elige el tipo de trabajo del proyecto.' });
    }
    const view = await this.expediente.get(project);
    const filled: string[] = [];
    const skipped: string[] = [];
    for (const [type, bodies] of Object.entries(EXAMPLE_DOCS)) {
      const d = view.deliverables.find((x) => x.type === type && x.fromCatalog);
      if (!d) continue;
      if (d.status !== 'PENDIENTE' || d.version) {
        skipped.push(d.name);
        continue;
      }
      const sections = sectionsFromTemplate(DEFAULT_TEMPLATES[type]).map((s) => ({ ...s, body: bodies[s.title] ?? s.body }));
      await this.expediente.saveDocument(project, d.id, sections, null, 'Ejemplo del sistema de tickets: revisar y ajustar antes de aprobar', actorUserId);
      filled.push(d.name);
    }
    this.logger.log(`Proyecto ${project.id}: ejemplo aplicado a ${filled.length} entregables.`);
    return { filled, skipped };
  }

  async create(actorUserId: number): Promise<{ projectId: number; created: boolean }> {
    // El ejemplo se reconoce por código y nombre: un proyecto real con el mismo código no se toma por el ejemplo.
    let code = EXAMPLE_PROJECT.code;
    for (const candidate of [EXAMPLE_PROJECT.code, EXAMPLE_PROJECT.fallbackCode]) {
      const found = await this.projects.findOne({ where: { code: candidate } });
      if (found && found.name === EXAMPLE_PROJECT.name) return { projectId: Number(found.id), created: false };
      if (!found) {
        code = candidate;
        break;
      }
      code = EXAMPLE_PROJECT.fallbackCode;
    }
    if (await this.projects.findOne({ where: { code } })) {
      throw new ConflictException({ code: 'CONFLICT', message: 'Los códigos KPT y KPT-EJEMPLO ya están en uso por otros proyectos.' });
    }

    const res = await this.projects.insert({
      code,
      name: EXAMPLE_PROJECT.name,
      description: EXAMPLE_PROJECT.description,
      status: 'ACTIVE',
      clientId: null,
      createdBy: actorUserId,
    });
    const projectId = Number(res.identifiers[0].id);
    let project = (await this.projects.findOne({ where: { id: projectId } }))!;
    await this.expediente.setWorkType(project, 'AGIL', actorUserId);
    project = (await this.projects.findOne({ where: { id: projectId } }))!;

    const view = await this.expediente.get(project);
    for (const [type, bodies] of Object.entries(EXAMPLE_DOCS)) {
      const d = view.deliverables.find((x) => x.type === type && x.fromCatalog);
      if (!d || d.status === 'NO_APLICA') continue;
      const sections = sectionsFromTemplate(DEFAULT_TEMPLATES[type]).map((s) => ({
        ...s,
        body: bodies[s.title] ?? s.body,
      }));
      await this.expediente.saveDocument(project, d.id, sections, null, 'Proyecto de ejemplo: documento redactado con datos reales del sistema', actorUserId);
    }

    // El acta de inicio recorre el ciclo completo para mostrarlo: revisión y aprobación.
    const ini = view.deliverables.find((x) => x.type === 'ACT-INI');
    if (ini) {
      await this.expediente.submit(project, ini.id, 'Revisada por el jefe de proyecto', actorUserId);
      await this.expediente.approve(project, ini.id, 'Proyecto de ejemplo: aprobada por el mismo autor (equipo de una persona)', actorUserId);
    }
    this.logger.log(`Proyecto de ejemplo ${code} creado (id ${projectId}).`);
    return { projectId, created: true };
  }
}
