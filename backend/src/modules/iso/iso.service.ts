import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, IsNull, Not, Repository } from "typeorm";

import { Project } from "../projects/entities/project.entity";
import { nomenclature } from "../projects/expediente/deliverable-catalog";
import { ProjectDeliverable } from "../projects/expediente/entities/project-deliverable.entity";
import { User } from "../users/entities/user.entity";
import {
  AUDIT_STATUSES,
  NC_ORIGINS,
  NC_STATUSES,
  NC_TYPES,
  NcStatus,
  REQUIREMENT_STATUSES,
  STANDARDS,
  assertNcTransition,
  nextCode,
  requirementOrFail,
  standardOrFail,
  suggestedStatus,
} from "./domain/iso";
import {
  IsoAudit,
  IsoEvidence,
  IsoNonconformity,
  IsoProcedure,
  IsoProcedureRead,
  IsoProcedureVersion,
  IsoRequirementStatus,
} from "./entities/iso.entities";

const DONE = ["APROBADO", "FIRMADO"];
const MAX_PROCEDURE_CHARS = 200_000;

function bad(message: string): never {
  throw new BadRequestException({ code: "BAD_INPUT", message });
}
const text = (
  v: unknown,
  max: number,
  field: string,
  required = false,
): string | null => {
  const s = v == null ? "" : String(v).trim();
  if (required && !s) bad(`Falta ${field}.`);
  if (s.length > max)
    bad(
      `${field[0].toUpperCase() + field.slice(1)} admite hasta ${max} caracteres.`,
    );
  return s || null;
};
const label = (major: number, minor: number) => `${major}.${minor}`;

const isDup = (e: unknown) => (e as { code?: string }).code === "ER_DUP_ENTRY";
const conflict = (message: string): never => {
  throw new ConflictException({ code: "INVALID_STATE", message });
};
const forbidden = (message: string): never => {
  throw new ForbiddenException({ code: "FORBIDDEN", message });
};

/** Fecha de calendario real en AAAA-MM-DD (no deja pasar 2026-02-30). */
function isoDate(v: unknown, field: string): string | null {
  if (v == null || v === "") return null;
  const s = String(v).slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  if (!m || !d || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3])
    bad(
      `${field[0].toUpperCase() + field.slice(1)} debe ser una fecha válida (AAAA-MM-DD).`,
    );
  return s;
}

/** Hoy en Lima, para vencimientos. */
const todayLima = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });

const AUDIT_FLOW: Record<string, string[]> = {
  PLANIFICADA: ["EJECUTADA"],
  EJECUTADA: ["CERRADA"],
  CERRADA: [],
};

/**
 * Módulo de calidad: matriz requisito → evidencia (con la evidencia del
 * expediente calculada sola), procedimientos con versiones y «leído», no
 * conformidades con causa raíz y verificación de eficacia, y auditorías.
 */
@Injectable()
export class IsoService {
  constructor(
    @InjectRepository(IsoProcedure)
    private readonly procedures: Repository<IsoProcedure>,
    @InjectRepository(IsoProcedureVersion)
    private readonly versions: Repository<IsoProcedureVersion>,
    @InjectRepository(IsoProcedureRead)
    private readonly reads: Repository<IsoProcedureRead>,
    @InjectRepository(IsoRequirementStatus)
    private readonly statuses: Repository<IsoRequirementStatus>,
    @InjectRepository(IsoEvidence)
    private readonly evidence: Repository<IsoEvidence>,
    @InjectRepository(IsoAudit) private readonly audits: Repository<IsoAudit>,
    @InjectRepository(IsoNonconformity)
    private readonly ncs: Repository<IsoNonconformity>,
    @InjectRepository(ProjectDeliverable)
    private readonly deliverables: Repository<ProjectDeliverable>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  standards() {
    return STANDARDS.map((s) => ({
      code: s.code,
      name: s.name,
      requirements: s.requirements,
    }));
  }

  // ------------------------------------------------------------ matriz

  async matrix(standardCode: string) {
    const std = standardOrFail(standardCode);
    const types = [
      ...new Set(std.requirements.flatMap((r) => r.evidenceTypes)),
    ];
    const [done, statusRows, evidenceRows, openNcs] = await Promise.all([
      this.deliverables.find({
        where: { type: In(types), status: In(DONE) },
        order: { updatedAt: "DESC" },
      }),
      this.statuses.find({ where: { standard: std.code } }),
      this.evidence.find({
        where: { standard: std.code },
        order: { id: "ASC" },
      }),
      this.ncs.find({
        where: { standard: std.code, status: Not("CERRADA") },
        select: { id: true, clause: true },
      }),
    ]);
    const projectIds = [...new Set(done.map((d) => Number(d.projectId)))];
    const projectRows = projectIds.length
      ? await this.projects.find({ where: { id: In(projectIds) } })
      : [];
    const projectById = new Map(projectRows.map((p) => [Number(p.id), p]));
    const procIds = evidenceRows
      .filter((e) => e.procedureId)
      .map((e) => Number(e.procedureId));
    const procRows = procIds.length
      ? await this.procedures.find({ where: { id: In(procIds) } })
      : [];
    const procById = new Map(procRows.map((p) => [Number(p.id), p]));
    const delivIds = evidenceRows
      .filter((e) => e.deliverableId)
      .map((e) => Number(e.deliverableId));
    const delivRows = delivIds.length
      ? await this.deliverables.find({ where: { id: In(delivIds) } })
      : [];
    const delivById = new Map(delivRows.map((d) => [Number(d.id), d]));
    const missing = [
      ...new Set(
        delivRows
          .map((d) => Number(d.projectId))
          .filter((pid) => !projectById.has(pid)),
      ),
    ];
    if (missing.length)
      for (const p of await this.projects.find({ where: { id: In(missing) } }))
        projectById.set(Number(p.id), p);
    const docLabel = (d: ProjectDeliverable) => {
      const p = projectById.get(Number(d.projectId));
      return {
        deliverableId: Number(d.id),
        projectId: Number(d.projectId),
        projectName: p?.name ?? "—",
        nomenclature: p
          ? nomenclature(p.code, Number(d.correlative), d.type, {
              major: Number(d.versionMajor),
              minor: Number(d.versionMinor),
            })
          : d.type,
        name: d.name,
        status: d.status,
      };
    };

    return std.requirements.map((r) => {
      const auto = done.filter((d) => r.evidenceTypes.includes(d.type));
      const manual = evidenceRows.filter((e) => e.clause === r.clause);
      const st = statusRows.find((s) => s.clause === r.clause);
      const projectsWith = new Set(auto.map((d) => Number(d.projectId))).size;
      return {
        ...r,
        status: st?.status ?? null,
        statusNote: st?.note ?? null,
        suggested: suggestedStatus(auto.length, projectsWith, manual.length),
        autoEvidence: {
          count: auto.length,
          projects: projectsWith,
          items: auto.slice(0, 8).map(docLabel),
        },
        evidence: manual.map((e) => ({
          id: Number(e.id),
          kind: e.kind,
          note: e.note,
          procedure:
            e.procedureId && procById.get(Number(e.procedureId))
              ? {
                  id: Number(e.procedureId),
                  code: procById.get(Number(e.procedureId))!.code,
                  title: procById.get(Number(e.procedureId))!.title,
                }
              : null,
          deliverable:
            e.deliverableId && delivById.get(Number(e.deliverableId))
              ? docLabel(delivById.get(Number(e.deliverableId))!)
              : null,
        })),
        openNonconformities: openNcs.filter((n) => n.clause === r.clause)
          .length,
      };
    });
  }

  async setStatus(
    standardCode: string,
    clause: string,
    status: string,
    note: unknown,
    actorUserId: number,
  ) {
    const std = standardOrFail(standardCode);
    requirementOrFail(std, clause);
    if (!(REQUIREMENT_STATUSES as readonly string[]).includes(status))
      bad("Estado inválido.");
    const n = text(note, 1000, "la nota");
    if ((status === "NO_APLICA" || status === "NO_CUMPLE") && !n)
      bad("Explica en la nota por qué.");
    const row = await this.statuses.findOne({
      where: { standard: std.code, clause },
    });
    await this.statuses.save({
      ...(row ?? {}),
      standard: std.code,
      clause,
      status,
      note: n,
      updatedBy: actorUserId,
    });
    return { ok: true };
  }

  async addEvidence(
    standardCode: string,
    clause: string,
    input: {
      kind?: string;
      procedureId?: number;
      deliverableId?: number;
      note?: string;
    },
    actorUserId: number,
  ) {
    const std = standardOrFail(standardCode);
    requirementOrFail(std, clause);
    const kind =
      input.kind === "PROCEDURE" ||
      input.kind === "DELIVERABLE" ||
      input.kind === "NOTE"
        ? input.kind
        : bad("Tipo de evidencia inválido.");
    const note = text(input.note, 1000, "la nota", kind === "NOTE");
    let procedureId: number | null = null;
    let deliverableId: number | null = null;
    if (kind === "PROCEDURE") {
      if (
        !(await this.procedures.findOne({
          where: { id: Number(input.procedureId) },
        }))
      )
        throw new NotFoundException({
          code: "NOT_FOUND",
          message: "Procedimiento no encontrado.",
        });
      procedureId = Number(input.procedureId);
    }
    if (kind === "DELIVERABLE") {
      if (
        !(await this.deliverables.findOne({
          where: { id: Number(input.deliverableId) },
        }))
      )
        throw new NotFoundException({
          code: "NOT_FOUND",
          message: "Entregable no encontrado.",
        });
      deliverableId = Number(input.deliverableId);
    }
    await this.evidence.save(
      this.evidence.create({
        standard: std.code,
        clause,
        kind,
        procedureId,
        deliverableId,
        note,
        createdBy: actorUserId,
      }),
    );
    return { ok: true };
  }

  async removeEvidence(id: number) {
    await this.evidence.delete({ id });
    return { ok: true };
  }

  // ------------------------------------------------------------ procedimientos

  async listProcedures(userId: number) {
    const rows = await this.procedures.find({ order: { code: "ASC" } });
    const currentIds = rows
      .map((p) => p.currentVersionId)
      .filter((x): x is number => x != null)
      .map(Number);
    const [versionRows, readRows, staff] = await Promise.all([
      currentIds.length
        ? this.versions.find({
            where: { id: In(currentIds) },
            select: {
              id: true,
              versionMajor: true,
              versionMinor: true,
              approvedAt: true,
            },
          })
        : Promise.resolve([] as IsoProcedureVersion[]),
      currentIds.length
        ? this.reads.find({ where: { versionId: In(currentIds) } })
        : Promise.resolve([] as IsoProcedureRead[]),
      this.staffIds(),
    ]);
    return rows.map((p) => {
      const v = versionRows.find(
        (x) => Number(x.id) === Number(p.currentVersionId),
      );
      const r = readRows.filter(
        (x) =>
          Number(x.versionId) === Number(p.currentVersionId) &&
          staff.has(Number(x.userId)),
      );
      return {
        id: Number(p.id),
        code: p.code,
        title: p.title,
        clause: p.clause,
        status: p.status,
        version: v ? label(v.versionMajor, v.versionMinor) : null,
        approvedAt: v?.approvedAt ?? null,
        reads: r.length,
        staff: staff.size,
        readByMe: r.some((x) => Number(x.userId) === Number(userId)),
      };
    });
  }

  async getProcedure(id: number, userId: number, isLead = true) {
    const p = await this.procedureOrFail(id);
    const vs = await this.versions.find({
      where: { procedureId: p.id },
      order: { id: "DESC" },
    });
    const current =
      vs.find((v) => Number(v.id) === Number(p.currentVersionId)) ?? null;
    const draft = isLead && vs[0] && !vs[0].approvedAt ? vs[0] : null;
    const staff = await this.users.find({
      where: { isActive: 1, role: Not("STAKEHOLDER") as never },
      order: { fullName: "ASC" },
    });
    const readRows = current
      ? await this.reads.find({ where: { versionId: current.id } })
      : [];
    const names = new Map(staff.map((u) => [Number(u.id), u.fullName]));
    return {
      id: Number(p.id),
      code: p.code,
      title: p.title,
      clause: p.clause,
      standard: p.standard,
      status: p.status,
      current: current ? this.versionView(current, names) : null,
      draft: draft ? this.versionView(draft, names) : null,
      history: (isLead ? vs : vs.filter((v) => v.approvedAt))
        .map((v) => this.versionView(v, names))
        .map(({ contentMd: _c, ...rest }) => rest),
      readers: staff.map((u) => {
        const r = readRows.find((x) => Number(x.userId) === Number(u.id));
        return {
          userId: Number(u.id),
          name: u.fullName,
          readAt: r?.readAt ?? null,
        };
      }),
      readByMe: readRows.some((x) => Number(x.userId) === Number(userId)),
    };
  }

  async createProcedure(
    input: {
      title?: string;
      clause?: string;
      standard?: string;
      contentMd?: string;
    },
    actorUserId: number,
  ) {
    const std = standardOrFail(input.standard ?? STANDARDS[0].code);
    const title = text(input.title, 200, "el título", true)!;
    const clause = input.clause
      ? (requirementOrFail(std, input.clause), input.clause)
      : null;
    const content =
      text(input.contentMd, MAX_PROCEDURE_CHARS, "el contenido") ??
      "## 1. Objetivo\n\n[Completar]\n\n## 2. Alcance\n\n[Completar]\n\n## 3. Responsables\n\n[Completar]\n\n## 4. Descripción del procedimiento\n\n[Completar]\n\n## 5. Registros\n\n[Completar]";
    const p = await this.withCode(
      async () =>
        (await this.procedures.findOne({ where: {}, order: { id: "DESC" } }))
          ?.code,
      (code) =>
        this.procedures.save(
          this.procedures.create({
            code,
            title,
            standard: std.code,
            clause,
            ownerUserId: actorUserId,
            status: "BORRADOR",
            currentVersionId: null,
            createdBy: actorUserId,
          }),
        ),
      (last) => nextCode("PR", last, 2),
    );
    await this.versions.save(
      this.versions.create({
        procedureId: p.id,
        versionMajor: 0,
        versionMinor: 1,
        contentMd: content,
        changeNote: "Primera versión",
        createdBy: actorUserId,
        approvedBy: null,
        approvedAt: null,
      }),
    );
    return { id: Number(p.id), code: p.code };
  }

  /** Guarda una versión de trabajo nueva (x.y+1) sobre la última. */
  async saveDraft(
    id: number,
    input: { contentMd?: string; changeNote?: string },
    actorUserId: number,
  ) {
    const p = await this.procedureOrFail(id);
    if (p.status === "OBSOLETO")
      throw new ConflictException({
        code: "INVALID_STATE",
        message: "El procedimiento está obsoleto.",
      });
    const content = text(
      input.contentMd,
      MAX_PROCEDURE_CHARS,
      "el contenido",
      true,
    )!;
    const last = await this.versions.findOne({
      where: { procedureId: p.id },
      order: { id: "DESC" },
    });
    await this.versions
      .save(
        this.versions.create({
          procedureId: p.id,
          versionMajor: last?.versionMajor ?? 0,
          versionMinor: (last?.versionMinor ?? 0) + 1,
          contentMd: content,
          changeNote: text(input.changeNote, 1000, "la nota"),
          createdBy: actorUserId,
          approvedBy: null,
          approvedAt: null,
        }),
      )
      .catch((e) =>
        isDup(e)
          ? conflict(
              "Otra persona guardó una versión al mismo tiempo. Recarga y vuelve a intentarlo.",
            )
          : Promise.reject(e),
      );
    return { ok: true };
  }

  /** Aprueba la última versión de trabajo: pasa a la siguiente entera (0.3 → 1.0) y queda vigente. */
  async approve(id: number, actorUserId: number) {
    const p = await this.procedureOrFail(id);
    if (p.status === "OBSOLETO")
      conflict(
        "El procedimiento está obsoleto; no se aprueban versiones nuevas.",
      );
    const last = await this.versions.findOne({
      where: { procedureId: p.id },
      order: { id: "DESC" },
    });
    if (!last || last.approvedAt)
      throw new ConflictException({
        code: "INVALID_STATE",
        message: "No hay una versión de trabajo nueva para aprobar.",
      });
    const major = Number(last.versionMajor) + 1;
    await this.versions.update(
      { id: last.id },
      {
        versionMajor: major,
        versionMinor: 0,
        approvedBy: actorUserId,
        approvedAt: new Date(),
      },
    );
    await this.procedures.update(
      { id: p.id },
      { currentVersionId: last.id, status: "VIGENTE" },
    );
    return { ok: true, version: label(major, 0) };
  }

  async markObsolete(id: number) {
    const p = await this.procedureOrFail(id);
    await this.procedures.update({ id: p.id }, { status: "OBSOLETO" });
    return { ok: true };
  }

  /** «Leído» de la versión vigente. */
  async markRead(id: number, userId: number) {
    const p = await this.procedureOrFail(id);
    if (!p.currentVersionId)
      throw new ConflictException({
        code: "INVALID_STATE",
        message: "El procedimiento aún no tiene una versión aprobada.",
      });
    const exists = await this.reads.findOne({
      where: { versionId: p.currentVersionId, userId },
    });
    if (!exists) {
      try {
        await this.reads.save(
          this.reads.create({ versionId: p.currentVersionId, userId }),
        );
      } catch (e) {
        if ((e as { code?: string }).code !== "ER_DUP_ENTRY") throw e;
      }
    }
    return { ok: true };
  }

  // ------------------------------------------------------------ no conformidades

  async listNonconformities(filter: { status?: string; auditId?: number }) {
    const where: Record<string, unknown> = {};
    if (
      filter.status &&
      (NC_STATUSES as readonly string[]).includes(filter.status)
    )
      where.status = filter.status;
    if (filter.auditId) where.auditId = filter.auditId;
    const rows = await this.ncs.find({
      where,
      order: { id: "DESC" },
      take: 300,
    });
    const ids = [
      ...new Set(
        rows
          .map((r) => r.responsibleUserId)
          .filter((x): x is number => x != null)
          .map(Number),
      ),
    ];
    const names = new Map(
      (ids.length ? await this.users.find({ where: { id: In(ids) } }) : []).map(
        (u) => [Number(u.id), u.fullName],
      ),
    );
    const today = todayLima();
    return rows.map((n) => ({
      ...n,
      id: Number(n.id),
      responsibleName: n.responsibleUserId
        ? (names.get(Number(n.responsibleUserId)) ?? null)
        : null,
      overdue:
        n.status !== "CERRADA" &&
        !!n.dueDate &&
        String(n.dueDate).slice(0, 10) < today,
    }));
  }

  async createNonconformity(
    input: Record<string, unknown>,
    actorUserId: number,
    isLead = true,
  ) {
    const std = standardOrFail(String(input.standard ?? STANDARDS[0].code));
    const origin = String(input.origin ?? "INTERNA");
    const type = String(input.type ?? "MENOR");
    if (!(NC_ORIGINS as readonly string[]).includes(origin))
      bad("Origen inválido.");
    if (!(NC_TYPES as readonly string[]).includes(type)) bad("Tipo inválido.");
    const clause = input.clause ? String(input.clause) : null;
    if (clause) requirementOrFail(std, clause);
    const auditId = input.auditId ? Number(input.auditId) : null;
    if (auditId) {
      if (!isLead)
        forbidden("Los hallazgos de auditoría los registra quien dirige.");
      const audit = await this.audits.findOne({ where: { id: auditId } });
      if (!audit)
        throw new NotFoundException({
          code: "NOT_FOUND",
          message: "Auditoría no encontrada.",
        });
      if (audit.status === "CERRADA")
        conflict("La auditoría está cerrada; no admite hallazgos nuevos.");
    }
    const description = text(input.description, 5000, "la descripción", true)!;
    const dueDate = isoDate(input.dueDate, "la fecha límite");
    const responsibleUserId = await this.responsibleOrFail(
      input.responsibleUserId,
    );
    const n = await this.withCode(
      async () =>
        (await this.ncs.findOne({ where: {}, order: { id: "DESC" } }))?.code,
      (code) =>
        this.ncs.save(
          this.ncs.create({
            code,
            origin: auditId ? "AUDITORIA" : origin,
            type,
            standard: std.code,
            clause,
            description,
            rootCause: null,
            action: null,
            responsibleUserId,
            dueDate,
            status: "ABIERTA",
            effectivenessNote: null,
            closedAt: null,
            auditId,
            createdBy: actorUserId,
          }),
        ),
      (last) => nextCode("NC", last),
    );
    return { id: Number(n.id), code: n.code };
  }

  /**
   * Qué se puede cambiar depende del estado: la descripción, la causa raíz y
   * la acción se fijan antes de verificar; la verificación de eficacia, el
   * responsable y la fecha límite son de quien dirige.
   */
  async updateNonconformity(
    id: number,
    input: Record<string, unknown>,
    isLead = true,
  ) {
    const n = await this.ncOrFail(id);
    if (n.status === "CERRADA")
      conflict("Una no conformidad cerrada no se modifica.");
    const has = (k: string) => input[k] !== undefined;
    const open = n.status === "ABIERTA" || n.status === "EN_TRATAMIENTO";
    if (
      (has("responsibleUserId") ||
        has("dueDate") ||
        has("effectivenessNote")) &&
      !isLead
    )
      forbidden(
        "El responsable, la fecha límite y la verificación de eficacia los registra quien dirige.",
      );
    if ((has("description") || has("rootCause") || has("action")) && !open)
      conflict(
        "La descripción, la causa raíz y la acción ya no se cambian en verificación. Si la acción no fue eficaz, vuelve a tratamiento.",
      );
    if (has("effectivenessNote") && n.status !== "VERIFICACION")
      conflict(
        "La verificación de eficacia se registra en la etapa de verificación.",
      );
    const patch: Partial<IsoNonconformity> = {};
    if (has("description"))
      patch.description = text(
        input.description,
        5000,
        "la descripción",
        true,
      )!;
    if (has("rootCause"))
      patch.rootCause = text(input.rootCause, 5000, "la causa raíz");
    if (has("action")) patch.action = text(input.action, 5000, "la acción");
    if (has("effectivenessNote"))
      patch.effectivenessNote = text(
        input.effectivenessNote,
        5000,
        "la verificación de eficacia",
      );
    if (has("responsibleUserId"))
      patch.responsibleUserId = await this.responsibleOrFail(
        input.responsibleUserId,
      );
    if (has("dueDate"))
      patch.dueDate = isoDate(input.dueDate, "la fecha límite");
    if (!Object.keys(patch).length) return { ok: true };
    await this.ncs.update({ id: n.id }, patch);
    return { ok: true };
  }

  async transitionNonconformity(id: number, to: string) {
    const n = await this.ncOrFail(id);
    if (!(NC_STATUSES as readonly string[]).includes(to))
      bad("Estado inválido.");
    assertNcTransition(n.status, to as NcStatus, n);
    const res = await this.ncs.update(
      { id: n.id, status: n.status },
      {
        status: to as NcStatus,
        closedAt: to === "CERRADA" ? new Date() : null,
      },
    );
    if (!res.affected)
      throw new ConflictException({
        code: "CONFLICT",
        message: "La no conformidad cambió mientras tanto. Recarga.",
      });
    return { ok: true };
  }

  // ------------------------------------------------------------ auditorías

  async listAudits() {
    const rows = await this.audits.find({
      order: { plannedDate: "DESC", id: "DESC" },
    });
    const ncRows = rows.length
      ? await this.ncs.find({
          where: { auditId: In(rows.map((a) => a.id)) },
          select: { id: true, auditId: true, status: true },
        })
      : [];
    return rows.map((a) => ({
      ...a,
      id: Number(a.id),
      findings: ncRows.filter((n) => Number(n.auditId) === Number(a.id)).length,
      openFindings: ncRows.filter(
        (n) => Number(n.auditId) === Number(a.id) && n.status !== "CERRADA",
      ).length,
    }));
  }

  async createAudit(input: Record<string, unknown>, actorUserId: number) {
    const std = standardOrFail(String(input.standard ?? STANDARDS[0].code));
    const plannedDate =
      isoDate(input.plannedDate, "la fecha") ?? bad("Falta la fecha.");
    const scope = text(input.scope, 1000, "el alcance", true)!;
    const auditor = text(input.auditor, 180, "el auditor", true)!;
    const a = await this.withCode(
      async () =>
        (await this.audits.findOne({ where: {}, order: { id: "DESC" } }))?.code,
      (code) =>
        this.audits.save(
          this.audits.create({
            code,
            standard: std.code,
            kind: input.kind === "EXTERNA" ? "EXTERNA" : "INTERNA",
            plannedDate,
            scope,
            auditor,
            status: "PLANIFICADA",
            summary: null,
            createdBy: actorUserId,
          }),
        ),
      (last) => nextCode("AU", last),
    );
    return { id: Number(a.id), code: a.code };
  }

  async updateAudit(id: number, input: Record<string, unknown>) {
    const a = await this.audits.findOne({ where: { id } });
    if (!a)
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: "Auditoría no encontrada.",
      });
    if (a.status === "CERRADA")
      conflict("Una auditoría cerrada no se modifica.");
    const patch: Partial<IsoAudit> = {};
    if (input.status !== undefined && String(input.status) !== a.status) {
      const to = String(input.status);
      if (!(AUDIT_STATUSES as readonly string[]).includes(to))
        bad("Estado inválido.");
      if (!AUDIT_FLOW[a.status]?.includes(to))
        conflict(
          to === "CERRADA"
            ? "Marca la auditoría como ejecutada antes de cerrarla."
            : "Ese cambio de estado no corresponde.",
        );
      patch.status = to;
    }
    if (input.summary !== undefined)
      patch.summary = text(input.summary, 10000, "el resumen");
    const finalSummary = "summary" in patch ? patch.summary : a.summary;
    if (patch.status === "CERRADA" && !finalSummary)
      bad("Escribe el resumen de la auditoría antes de cerrarla.");
    if (!Object.keys(patch).length) return { ok: true };
    await this.audits.update({ id: a.id }, patch);
    return { ok: true };
  }

  // ------------------------------------------------------------ resumen

  async summary(standardCode: string, userId: number) {
    const m = await this.matrix(standardCode);
    const procs = await this.listProcedures(userId);
    const open =
      m.reduce((acc, r) => acc + r.openNonconformities, 0) +
      (await this.ncs.count({
        where: {
          standard: standardOrFail(standardCode).code,
          status: Not("CERRADA"),
          clause: IsNull(),
        },
      }));
    const status = (s: string) =>
      m.filter((r) => (r.status ?? r.suggested) === s).length;
    return {
      requirements: m.length,
      cumple: status("CUMPLE"),
      parcial: status("PARCIAL"),
      noCumple: status("NO_CUMPLE"),
      noAplica: status("NO_APLICA"),
      openNonconformities: open,
      proceduresToRead: procs.filter(
        (p) => p.status === "VIGENTE" && !p.readByMe,
      ).length,
    };
  }

  // ------------------------------------------------------------ apoyo

  private versionView(v: IsoProcedureVersion, names: Map<number, string>) {
    return {
      id: Number(v.id),
      version: label(v.versionMajor, v.versionMinor),
      contentMd: v.contentMd,
      changeNote: v.changeNote,
      createdBy: v.createdBy ? (names.get(Number(v.createdBy)) ?? null) : null,
      approvedBy: v.approvedBy
        ? (names.get(Number(v.approvedBy)) ?? null)
        : null,
      approvedAt: v.approvedAt,
      createdAt: v.createdAt,
    };
  }

  private async staffIds(): Promise<Set<number>> {
    const rows = await this.users.find({
      where: { isActive: 1, role: Not("STAKEHOLDER") as never },
      select: { id: true },
    });
    return new Set(rows.map((u) => Number(u.id)));
  }

  /** Genera el correlativo y reintenta si otra persona tomó el mismo código a la vez (clave única). */
  private async withCode<T>(
    lastCode: () => Promise<string | null | undefined>,
    insert: (code: string) => Promise<T>,
    make: (last: string | null | undefined) => string,
  ): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await insert(make(await lastCode()));
      } catch (e) {
        if (!isDup(e) || attempt >= 4) throw e;
      }
    }
  }

  private async responsibleOrFail(v: unknown): Promise<number | null> {
    if (v == null || v === "") return null;
    const id = Number(v);
    if (!Number.isInteger(id) || id <= 0) bad("Responsable inválido.");
    const u = await this.users.findOne({ where: { id } });
    if (!u || !Number(u.isActive))
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: "El responsable no existe o está inactivo.",
      });
    return id;
  }

  private async procedureOrFail(id: number) {
    const p = await this.procedures.findOne({ where: { id } });
    if (!p)
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: "Procedimiento no encontrado.",
      });
    return p;
  }

  private async ncOrFail(id: number) {
    const n = await this.ncs.findOne({ where: { id } });
    if (!n)
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: "No conformidad no encontrada.",
      });
    return n;
  }
}
