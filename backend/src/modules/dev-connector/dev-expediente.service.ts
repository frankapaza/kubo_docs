import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import { DeliverableStatus } from '../projects/expediente/deliverable-catalog';

import { AuthUser } from '../../common/decorators/current-user.decorator';
import { DeliverableDocumentService } from '../projects/expediente/deliverable-document.service';
import { ExpedienteService } from '../projects/expediente/expediente.service';
import { Project } from '../projects/entities/project.entity';
import { ProjectsService } from '../projects/projects.service';
import { DevPrincipal } from './dev-keys.service';

/** Estados en los que Claude puede redactar: nunca en revisión, aprobado, firmado ni «no aplica». */
const WRITABLE: readonly DeliverableStatus[] = ['PENDIENTE', 'BORRADOR'];

/** Marca en el historial que el cambio vino del conector, no de la web. */
const VIA = '(vía Claude)';

/**
 * El expediente del proyecto vinculado al repo de la clave `kdev_`. Claude ve
 * los entregables, lee el documento, guarda borradores y adjunta imágenes;
 * revisar, aprobar y firmar siguen siendo de personas en la web. Todo pasa por
 * el acceso de la persona dueña de la clave (miembro del proyecto o rol con
 * acceso total).
 */
@Injectable()
export class DevExpedienteService {
  constructor(
    private readonly projects: ProjectsService,
    private readonly expediente: ExpedienteService,
    private readonly docs: DeliverableDocumentService,
  ) {}

  async resumen(dev: DevPrincipal) {
    const project = await this.project(dev);
    const view = await this.expediente.get(project);
    return {
      proyecto: { id: Number(project.id), codigo: project.code, nombre: project.name, tipoDeTrabajo: view.project.workTypeLabel },
      resumen: view.summary,
      entregables: view.deliverables.map((d) => ({
        id: d.id,
        nomenclatura: d.nomenclature,
        tipo: d.type,
        nombre: d.name,
        fase: d.phaseLabel,
        obligatorio: d.requirement === 'O',
        estado: d.status,
        estadoTexto: d.statusLabel,
        version: d.version,
        redactable: WRITABLE.includes(d.status),
      })),
    };
  }

  async documento(dev: DevPrincipal, deliverableId: number) {
    const project = await this.project(dev);
    const doc = await this.docs.getDocument(project, deliverableId);
    return {
      id: doc.deliverable.id,
      nomenclatura: doc.deliverable.nomenclature,
      nombre: doc.deliverable.name,
      estado: doc.deliverable.status,
      estadoTexto: doc.deliverable.statusLabel,
      redactable: WRITABLE.includes(doc.deliverable.status),
      guardadoEnPlataforma: doc.saved,
      baseVersion: doc.baseVersion,
      plantilla: doc.template.name,
      secciones: doc.sections.map((s) => ({ key: s.key, num: s.num, title: s.title, body: s.body, estado: s.status })),
      imagenes: doc.attachments.map((a) => ({ id: a.id, seccion: a.sectionKey, ubicacion: a.place, leyenda: a.caption })),
    };
  }

  /**
   * Guarda el documento como versión de trabajo. Las secciones que no vienen
   * se conservan: Claude puede mandar solo las que redactó.
   */
  async guardar(
    dev: DevPrincipal,
    deliverableId: number,
    input: { secciones?: unknown; baseVersion?: string | null; nota?: string | null },
  ) {
    const baseVersion = String(input.baseVersion ?? '').trim();
    if (!/^\d+\.\d+$/.test(baseVersion)) {
      throw new BadRequestException({
        code: 'BAD_INPUT',
        message: 'Falta «baseVersion»: usa la que mostró ver_entregable, para no pisar lo que otra persona haya guardado.',
      });
    }
    const project = await this.project(dev);
    const current = await this.docs.getDocument(project, deliverableId);
    this.assertWritable(current.deliverable.status);
    const incoming = parseSections(input.secciones);
    const known = new Set(current.sections.map((s) => s.key));
    const unknown = incoming.filter((s) => !known.has(s.key)).map((s) => s.key);
    if (unknown.length) {
      throw new BadRequestException({
        code: 'BAD_INPUT',
        message: `Secciones que no existen en este documento: ${unknown.join(', ')}. Usa las «key» que devuelve ver_entregable.`,
      });
    }
    const byKey = new Map(incoming.map((s) => [s.key, s.body]));
    const merged = current.sections.map((s) => ({ key: s.key, num: s.num, title: s.title, body: byKey.get(s.key) ?? s.body }));
    const note = [VIA, String(input.nota ?? '').trim().slice(0, 500)].filter(Boolean).join(' ');
    await this.expediente.saveDocument(project, deliverableId, merged, baseVersion, note, dev.userId, WRITABLE);
    return this.documento(dev, deliverableId);
  }

  /** La imagen llega como archivo (multipart, tras la guarda); su contenido lo valida addAttachment (PNG/JPEG, 5 MB). */
  async adjuntarImagen(
    dev: DevPrincipal,
    deliverableId: number,
    input: { seccion?: string; leyenda?: string | null; ubicacion?: string },
    file: { buffer: Buffer } | undefined,
  ) {
    if (!file?.buffer?.length) throw new BadRequestException({ code: 'BAD_INPUT', message: 'Falta la imagen en el campo «file».' });
    const project = await this.project(dev);
    const current = await this.docs.getDocument(project, deliverableId);
    this.assertWritable(current.deliverable.status);
    const seccion = String(input.seccion ?? '').trim();
    if (!current.sections.some((s) => s.key === seccion)) {
      throw new BadRequestException({ code: 'BAD_INPUT', message: `La sección «${seccion}» no existe en este documento. Usa una key de ver_entregable.` });
    }
    return this.docs.addAttachment(
      project,
      deliverableId,
      { sectionKey: seccion, place: input.ubicacion, caption: input.leyenda ?? null },
      { buffer: file.buffer },
      dev.userId,
    );
  }

  // ------------------------------------------------------------ apoyo

  private assertWritable(status: string) {
    if (!WRITABLE.includes(status as DeliverableStatus)) {
      throw new ConflictException({
        code: 'INVALID_STATE',
        message: 'Este entregable está en revisión, aprobado, firmado o marcado «no aplica»: desde Claude solo se redactan borradores. Si hay que cambiarlo, que alguien lo reabra en la web.',
      });
    }
  }

  private async project(dev: DevPrincipal): Promise<Project> {
    if (!dev.projectId) {
      throw new ConflictException({
        code: 'SIN_PROYECTO',
        message: `El repositorio ${dev.repoFullName} no está vinculado a un proyecto. Un administrador lo vincula en Clientes > Sistemas > Repositorios.`,
      });
    }
    const user: AuthUser = { id: dev.userId, email: '', role: dev.userRole ?? 'DEVELOPER' };
    return this.projects.findByIdForUser(dev.projectId, user);
  }
}

export function parseSections(v: unknown): { key: string; body: string }[] {
  if (!Array.isArray(v) || !v.length) {
    throw new BadRequestException({ code: 'BAD_INPUT', message: 'Manda «secciones» como lista de { key, body }.' });
  }
  return v.map((s, i) => {
    const key = typeof s?.key === 'string' ? s.key.trim() : '';
    if (!key || typeof s?.body !== 'string') {
      throw new BadRequestException({ code: 'BAD_INPUT', message: `La sección ${i + 1} necesita «key» y «body» (texto).` });
    }
    return { key, body: s.body };
  });
}
