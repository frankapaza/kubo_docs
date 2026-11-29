import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import {
  Audit,
  MatrixRow,
  NcStatus,
  Nonconformity,
  ReqStatus,
  isoApi,
} from "../../api/iso.api";
import { useAuth } from "../../auth/AuthContext";
import { canLeadProject } from "../../auth/permissions";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { PlusIcon } from "../../components/ui/Icon";
import { toast } from "../../ui/Toast";

type Tab = "matriz" | "procedimientos" | "nc" | "auditorias";
type Tone =
  "neutral" | "success" | "warning" | "danger" | "info" | "purple" | "primary";

export function errorText(e: unknown, fallback: string): string {
  const m = (e as { response?: { data?: { message?: string | string[] } } })
    .response?.data?.message;
  return Array.isArray(m) ? m.join(" ") : (m ?? fallback);
}

const REQ: Record<ReqStatus, { label: string; tone: Tone }> = {
  CUMPLE: { label: "Cumple", tone: "success" },
  PARCIAL: { label: "Parcial", tone: "warning" },
  NO_CUMPLE: { label: "No cumple", tone: "danger" },
  NO_APLICA: { label: "No aplica", tone: "neutral" },
};
const NC: Record<NcStatus, { label: string; tone: Tone }> = {
  ABIERTA: { label: "Abierta", tone: "danger" },
  EN_TRATAMIENTO: { label: "En tratamiento", tone: "warning" },
  VERIFICACION: { label: "En verificación", tone: "info" },
  CERRADA: { label: "Cerrada", tone: "success" },
};
const NC_NEXT: Record<NcStatus, { to: NcStatus; label: string }[]> = {
  ABIERTA: [{ to: "EN_TRATAMIENTO", label: "Iniciar tratamiento" }],
  EN_TRATAMIENTO: [{ to: "VERIFICACION", label: "Pasar a verificación" }],
  VERIFICACION: [
    { to: "CERRADA", label: "Cerrar (eficaz)" },
    { to: "EN_TRATAMIENTO", label: "No fue eficaz: volver a tratamiento" },
  ],
  CERRADA: [],
};
const CLAUSES = [
  "PM.1",
  "PM.2",
  "PM.3",
  "PM.4",
  "SI.1",
  "SI.2",
  "SI.3",
  "SI.4",
  "SI.5",
  "SI.6",
];

/** Calidad: matriz NTP-ISO/IEC 29110, procedimientos, no conformidades y auditorías. */
export default function QualityPage() {
  const [params, setParams] = useSearchParams();
  const tab = (
    ["matriz", "procedimientos", "nc", "auditorias"].includes(
      params.get("tab") ?? "",
    )
      ? params.get("tab")
      : "matriz"
  ) as Tab;
  const summary = useQuery({
    queryKey: ["iso", "summary"],
    queryFn: isoApi.summary,
  });
  const s = summary.data;
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Calidad</h1>
        <p className="text-sm text-slate-600">
          NTP-ISO/IEC 29110 · perfil básico: gestión del proyecto (PM) e
          implementación de software (SI).
        </p>
      </div>
      {s && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <Tile label="Requisitos" value={s.requirements} />
          <Tile label="Cumplen" value={s.cumple} />
          <Tile label="Parciales" value={s.parcial} />
          <Tile label="No cumplen" value={s.noCumple} />
          <Tile
            label="No conformidades abiertas"
            value={s.openNonconformities}
          />
          <Tile
            label="Procedimientos por leer"
            value={s.proceduresToRead}
            hint="tuyos"
          />
        </div>
      )}
      <div
        className="flex gap-1 border-b border-slate-200 overflow-x-auto"
        role="tablist"
      >
        {(
          [
            ["matriz", "Matriz de cumplimiento"],
            ["procedimientos", "Procedimientos"],
            ["nc", "No conformidades"],
            ["auditorias", "Auditorías"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setParams({ tab: k }, { replace: true })}
            className={
              "px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap " +
              (tab === k
                ? "border-[#053777] text-[#053777]"
                : "border-transparent text-slate-500 hover:text-slate-800")
            }
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "matriz" && <MatrixTab />}
      {tab === "procedimientos" && <ProceduresTab />}
      {tab === "nc" && <NonconformitiesTab />}
      {tab === "auditorias" && <AuditsTab />}
    </div>
  );
}

function Tile({
  label,
  value,
  hint,
}: {
  label: string;
  value: number;
  hint?: string;
}) {
  return (
    <Card>
      <div className="p-3">
        <div className="text-xs text-slate-500">{label}</div>
        <div className="text-2xl font-semibold text-slate-900 tabular-nums">
          {value}
        </div>
        {hint && <div className="text-[11px] text-slate-400">{hint}</div>}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- matriz

function MatrixTab() {
  const { user } = useAuth();
  const lead = canLeadProject(user);
  const q = useQuery({ queryKey: ["iso", "matrix"], queryFn: isoApi.matrix });
  const [open, setOpen] = useState<string | null>(null);
  if (q.isLoading) return <div className="text-slate-500">Cargando…</div>;
  if (q.error)
    return (
      <div className="text-red-600">
        {errorText(q.error, "No se pudo cargar la matriz.")}
      </div>
    );
  const rows = q.data ?? [];
  return (
    <div className="flex flex-col gap-2">
      {["Gestión del proyecto", "Implementación de software"].map((process) => (
        <Card key={process}>
          <div className="px-4 pt-3 pb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase border-b border-slate-100">
            {process}
          </div>
          <ul>
            {rows
              .filter((r) => r.process === process)
              .map((r) => (
                <li
                  key={r.clause}
                  className="border-b border-slate-50 last:border-0"
                >
                  <button
                    type="button"
                    onClick={() => setOpen(open === r.clause ? null : r.clause)}
                    className="w-full text-left px-4 py-3 flex flex-wrap items-center gap-3 hover:bg-slate-50"
                  >
                    <span className="text-sm font-semibold text-slate-500 w-10">
                      {r.clause}
                    </span>
                    <span className="text-sm font-medium text-slate-900 flex-1 min-w-[180px]">
                      {r.title}
                    </span>
                    <span className="text-xs text-slate-500">
                      {r.autoEvidence.count} evidencias del expediente
                    </span>
                    {r.openNonconformities > 0 && (
                      <Badge tone="danger">{r.openNonconformities} NC</Badge>
                    )}
                    {r.status ? (
                      <Badge tone={REQ[r.status].tone}>
                        {REQ[r.status].label}
                      </Badge>
                    ) : (
                      <Badge>Sugerido: {REQ[r.suggested].label}</Badge>
                    )}
                  </button>
                  {open === r.clause && <RequirementDetail r={r} lead={lead} />}
                </li>
              ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

function RequirementDetail({ r, lead }: { r: MatrixRow; lead: boolean }) {
  const qc = useQueryClient();
  const procs = useQuery({
    queryKey: ["iso", "procedures"],
    queryFn: isoApi.procedures,
    enabled: lead,
  });
  const [status, setStatus] = useState<ReqStatus>(r.status ?? r.suggested);
  const [note, setNote] = useState(r.statusNote ?? "");
  const [ev, setEv] = useState("");
  const [procId, setProcId] = useState("");
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["iso"] });
  };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      refresh();
      toast.success(ok);
    } catch (e) {
      toast.error(errorText(e, "No se pudo guardar."));
    }
  };
  return (
    <div className="px-4 pb-4 flex flex-col gap-3 text-sm">
      <p className="text-slate-600">{r.description}</p>
      <div>
        <div className="text-[11px] font-semibold tracking-wide text-slate-400 mb-1">
          EVIDENCIA DEL EXPEDIENTE (aprobada o firmada)
        </div>
        {r.autoEvidence.items.length ? (
          <ul className="flex flex-col gap-1">
            {r.autoEvidence.items.map((d) => (
              <li key={d.deliverableId} className="text-xs">
                <Link
                  className="text-kubo-primary hover:underline"
                  to={`/projects/${d.projectId}/expediente`}
                >
                  {d.nomenclature}
                </Link>{" "}
                <span className="text-slate-500">· {d.projectName}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">
            Aún no hay entregables aprobados de: {r.evidenceTypes.join(", ")}.
          </p>
        )}
      </div>
      <div>
        <div className="text-[11px] font-semibold tracking-wide text-slate-400 mb-1">
          OTRAS EVIDENCIAS
        </div>
        {r.evidence.length ? (
          <ul className="flex flex-col gap-1">
            {r.evidence.map((e) => (
              <li key={e.id} className="text-xs flex items-center gap-2">
                {e.procedure ? (
                  <Link
                    className="text-kubo-primary hover:underline"
                    to={`/calidad/procedimientos/${e.procedure.id}`}
                  >
                    {e.procedure.code} · {e.procedure.title}
                  </Link>
                ) : (
                  <span>{e.note}</span>
                )}
                {lead && (
                  <button
                    type="button"
                    className="text-slate-400 hover:text-red-600"
                    onClick={() =>
                      run(
                        () => isoApi.removeEvidence(e.id),
                        "Evidencia quitada.",
                      )
                    }
                  >
                    quitar
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">Ninguna.</p>
        )}
      </div>
      {lead && (
        <div className="flex flex-col gap-2 rounded-lg bg-slate-50 p-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-slate-600 flex flex-col gap-1">
              Estado
              <select
                className="border border-slate-300 rounded-md px-2 py-1.5 bg-white"
                value={status}
                onChange={(e) => setStatus(e.target.value as ReqStatus)}
              >
                {(Object.keys(REQ) as ReqStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {REQ[k].label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-600 flex flex-col gap-1 flex-1 min-w-[200px]">
              Nota{" "}
              {status === "NO_CUMPLE" || status === "NO_APLICA"
                ? "(obligatoria)"
                : "(opcional)"}
              <input
                className="border border-slate-300 rounded-md px-2 py-1.5"
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <Button
              size="sm"
              onClick={() =>
                run(
                  () => isoApi.setStatus(r.clause, status, note),
                  "Estado guardado.",
                )
              }
            >
              Guardar estado
            </Button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <select
              className="text-xs border border-slate-300 rounded-md px-2 py-1.5 bg-white"
              value={procId}
              onChange={(e) => setProcId(e.target.value)}
            >
              <option value="">Enlazar un procedimiento…</option>
              {(procs.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.title}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="secondary"
              disabled={!procId}
              onClick={() =>
                run(
                  () =>
                    isoApi.addEvidence(r.clause, {
                      kind: "PROCEDURE",
                      procedureId: Number(procId),
                    }),
                  "Procedimiento enlazado.",
                )
              }
            >
              Enlazar
            </Button>
            <input
              className="text-xs border border-slate-300 rounded-md px-2 py-1.5 flex-1 min-w-[200px]"
              placeholder="O una nota de evidencia (dónde está, qué demuestra)"
              maxLength={1000}
              value={ev}
              onChange={(e) => setEv(e.target.value)}
            />
            <Button
              size="sm"
              variant="secondary"
              disabled={!ev.trim()}
              onClick={() =>
                run(async () => {
                  await isoApi.addEvidence(r.clause, {
                    kind: "NOTE",
                    note: ev.trim(),
                  });
                  setEv("");
                }, "Evidencia agregada.")
              }
            >
              Agregar nota
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- procedimientos

function ProceduresTab() {
  const { user } = useAuth();
  const lead = canLeadProject(user);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["iso", "procedures"],
    queryFn: isoApi.procedures,
  });
  const [title, setTitle] = useState("");
  const [clause, setClause] = useState("");
  const create = useMutation({
    mutationFn: () =>
      isoApi.createProcedure({
        title: title.trim(),
        clause: clause || undefined,
      }),
    onSuccess: (r) => {
      setTitle("");
      qc.invalidateQueries({ queryKey: ["iso"] });
      toast.success(`${r.code} creado en borrador.`);
    },
    onError: (e) => toast.error(errorText(e, "No se pudo crear.")),
  });
  return (
    <div className="flex flex-col gap-3">
      {lead && (
        <Card>
          <div className="p-4 flex flex-wrap items-end gap-2">
            <label className="text-xs text-slate-600 flex flex-col gap-1 flex-1 min-w-[220px]">
              Nuevo procedimiento
              <input
                className="border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                placeholder="p. ej. Gestión de incidencias"
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="text-xs text-slate-600 flex flex-col gap-1">
              Requisito
              <select
                className="border border-slate-300 rounded-md px-2 py-1.5 text-sm bg-white"
                value={clause}
                onChange={(e) => setClause(e.target.value)}
              >
                <option value="">—</option>
                {CLAUSES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <Button
              size="sm"
              icon={<PlusIcon size={14} />}
              disabled={!title.trim()}
              loading={create.isPending}
              onClick={() => create.mutate()}
            >
              Crear
            </Button>
          </div>
        </Card>
      )}
      <Card>
        {q.isLoading ? (
          <div className="p-4 text-slate-500">Cargando…</div>
        ) : !(q.data ?? []).length ? (
          <div className="p-4 text-sm text-slate-500">
            Todavía no hay procedimientos.
          </div>
        ) : (
          <ul>
            {q.data!.map((p) => (
              <li key={p.id} className="border-b border-slate-50 last:border-0">
                <Link
                  to={`/calidad/procedimientos/${p.id}`}
                  className="px-4 py-3 flex flex-wrap items-center gap-3 hover:bg-slate-50"
                >
                  <span className="text-sm font-semibold text-slate-500 w-14">
                    {p.code}
                  </span>
                  <span className="text-sm font-medium text-slate-900 flex-1 min-w-[180px]">
                    {p.title}
                  </span>
                  {p.clause && (
                    <span className="text-xs text-slate-500">{p.clause}</span>
                  )}
                  <span className="text-xs text-slate-500">
                    {p.version ? `V${p.version}` : "sin aprobar"}
                  </span>
                  {p.status === "VIGENTE" && (
                    <span className="text-xs text-slate-500">
                      Leído por {p.reads} de {p.staff}
                    </span>
                  )}
                  {p.status === "VIGENTE" && !p.readByMe && (
                    <Badge tone="warning">Por leer</Badge>
                  )}
                  <Badge
                    tone={
                      p.status === "VIGENTE"
                        ? "success"
                        : p.status === "OBSOLETO"
                          ? "neutral"
                          : "purple"
                    }
                  >
                    {p.status === "VIGENTE"
                      ? "Vigente"
                      : p.status === "OBSOLETO"
                        ? "Obsoleto"
                        : "Borrador"}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- no conformidades

function NonconformitiesTab() {
  const { user } = useAuth();
  const lead = canLeadProject(user);
  const qc = useQueryClient();
  const [filter, setFilter] = useState<string>("");
  const q = useQuery({
    queryKey: ["iso", "nc", filter],
    queryFn: () => isoApi.nonconformities(filter || undefined),
  });
  const [form, setForm] = useState({
    type: "MENOR",
    clause: "",
    description: "",
    dueDate: "",
  });
  const [open, setOpen] = useState<number | null>(null);
  const create = useMutation({
    mutationFn: () =>
      isoApi.createNc({
        ...form,
        clause: form.clause || undefined,
        dueDate: form.dueDate || undefined,
        responsibleUserId: user?.id,
      }),
    onSuccess: (r) => {
      setForm({ type: "MENOR", clause: "", description: "", dueDate: "" });
      qc.invalidateQueries({ queryKey: ["iso"] });
      toast.success(`${r.code} registrada.`);
    },
    onError: (e) => toast.error(errorText(e, "No se pudo registrar.")),
  });
  return (
    <div className="flex flex-col gap-3">
      <Card>
        <div className="p-4 flex flex-col gap-2">
          <div className="text-sm font-semibold text-slate-900">
            Registrar no conformidad u oportunidad de mejora
          </div>
          <textarea
            className="border border-slate-300 rounded-md px-2 py-1.5 text-sm"
            rows={2}
            maxLength={5000}
            placeholder="Qué se encontró y dónde"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="flex flex-wrap items-end gap-2">
            <select
              className="text-xs border border-slate-300 rounded-md px-2 py-1.5 bg-white"
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
            >
              <option value="MAYOR">No conformidad mayor</option>
              <option value="MENOR">No conformidad menor</option>
              <option value="OBSERVACION">Observación</option>
              <option value="MEJORA">Oportunidad de mejora</option>
            </select>
            <select
              className="text-xs border border-slate-300 rounded-md px-2 py-1.5 bg-white"
              value={form.clause}
              onChange={(e) => setForm({ ...form, clause: e.target.value })}
            >
              <option value="">Requisito (opcional)</option>
              {CLAUSES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <label className="text-xs text-slate-600 flex items-center gap-1">
              Fecha límite
              <input
                type="date"
                className="border border-slate-300 rounded-md px-2 py-1"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              />
            </label>
            <Button
              size="sm"
              disabled={!form.description.trim()}
              loading={create.isPending}
              onClick={() => create.mutate()}
            >
              Registrar
            </Button>
          </div>
        </div>
      </Card>
      <div className="flex flex-wrap gap-2">
        {[
          ["", "Todas"],
          ["ABIERTA", "Abiertas"],
          ["EN_TRATAMIENTO", "En tratamiento"],
          ["VERIFICACION", "En verificación"],
          ["CERRADA", "Cerradas"],
        ].map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={
              "text-xs rounded-full border px-3 py-1 " +
              (filter === k
                ? "bg-[#0F2A3D] text-white border-[#0F2A3D]"
                : "bg-white border-slate-300")
            }
          >
            {l}
          </button>
        ))}
      </div>
      <Card>
        {!(q.data ?? []).length ? (
          <div className="p-4 text-sm text-slate-500">
            {q.isLoading ? "Cargando…" : "No hay registros."}
          </div>
        ) : (
          <ul>
            {q.data!.map((n) => (
              <li key={n.id} className="border-b border-slate-50 last:border-0">
                <button
                  type="button"
                  className="w-full text-left px-4 py-3 flex flex-wrap items-center gap-3 hover:bg-slate-50"
                  onClick={() => setOpen(open === n.id ? null : n.id)}
                >
                  <span className="text-sm font-semibold text-slate-500 w-16">
                    {n.code}
                  </span>
                  <span className="text-sm text-slate-900 flex-1 min-w-[200px] truncate">
                    {n.description}
                  </span>
                  {n.clause && (
                    <span className="text-xs text-slate-500">{n.clause}</span>
                  )}
                  {n.overdue && <Badge tone="danger">Vencida</Badge>}
                  <Badge tone={NC[n.status].tone}>{NC[n.status].label}</Badge>
                </button>
                {open === n.id && <NcDetail n={n} lead={lead} />}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function NcDetail({ n, lead }: { n: Nonconformity; lead: boolean }) {
  const qc = useQueryClient();
  const [rootCause, setRootCause] = useState(n.rootCause ?? "");
  const [action, setAction] = useState(n.action ?? "");
  const [eff, setEff] = useState(n.effectivenessNote ?? "");
  const closed = n.status === "CERRADA";
  // Causa y acción se fijan antes de verificar; la eficacia, en verificación y por quien dirige.
  const openStage = n.status === "ABIERTA" || n.status === "EN_TRATAMIENTO";
  const canEff = lead && n.status === "VERIFICACION";
  const save = async () => {
    // Solo lo que cambió, para no pisar lo que otra persona guardó.
    const body: Record<string, string> = {};
    if (openStage && rootCause !== (n.rootCause ?? ""))
      body.rootCause = rootCause;
    if (openStage && action !== (n.action ?? "")) body.action = action;
    if (canEff && eff !== (n.effectivenessNote ?? ""))
      body.effectivenessNote = eff;
    if (Object.keys(body).length) await isoApi.updateNc(n.id, body);
    qc.invalidateQueries({ queryKey: ["iso"] });
  };
  const area = (
    label: string,
    value: string,
    set: (v: string) => void,
    ph: string,
    editable: boolean,
  ) => (
    <label className="text-xs text-slate-600 flex flex-col gap-1">
      {label}
      <textarea
        className={
          "border border-slate-300 rounded-md px-2 py-1.5 text-sm" +
          (editable ? "" : " bg-slate-50")
        }
        rows={2}
        maxLength={5000}
        readOnly={!editable}
        placeholder={editable ? ph : ""}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
  return (
    <div className="px-4 pb-4 flex flex-col gap-2 text-sm">
      <p className="text-slate-700 whitespace-pre-wrap">{n.description}</p>
      <div className="text-xs text-slate-500">
        {n.type === "MAYOR"
          ? "No conformidad mayor"
          : n.type === "MENOR"
            ? "No conformidad menor"
            : n.type === "OBSERVACION"
              ? "Observación"
              : "Oportunidad de mejora"}{" "}
        · Origen: {n.origin.toLowerCase()} · Responsable:{" "}
        {n.responsibleName ?? "—"} · Fecha límite: {n.dueDate ?? "—"}
      </div>
      {area(
        "Causa raíz",
        rootCause,
        setRootCause,
        "Por qué ocurrió",
        openStage,
      )}
      {area(
        "Acción correctiva",
        action,
        setAction,
        "Qué se hará para que no vuelva a pasar",
        openStage,
      )}
      {(n.status === "VERIFICACION" || n.status === "CERRADA") &&
        area(
          "Verificación de eficacia",
          eff,
          setEff,
          "Cómo se comprobó que la acción funcionó",
          canEff,
        )}
      {!closed && (
        <div className="flex flex-wrap gap-2">
          {(openStage || canEff) && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                save()
                  .then(() => toast.success("Guardado."))
                  .catch((e) =>
                    toast.error(errorText(e, "No se pudo guardar.")),
                  )
              }
            >
              Guardar
            </Button>
          )}
          {lead &&
            NC_NEXT[n.status].map((x) => (
              <Button
                key={x.to}
                size="sm"
                onClick={async () => {
                  try {
                    await save();
                    await isoApi.transitionNc(n.id, x.to);
                    qc.invalidateQueries({ queryKey: ["iso"] });
                    toast.success(
                      `${n.code}: ${NC[x.to].label.toLowerCase()}.`,
                    );
                  } catch (e) {
                    toast.error(errorText(e, "No se pudo cambiar el estado."));
                  }
                }}
              >
                {x.label}
              </Button>
            ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- auditorías

function AuditsTab() {
  const { user } = useAuth();
  const lead = canLeadProject(user);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["iso", "audits"], queryFn: isoApi.audits });
  const [form, setForm] = useState({
    plannedDate: "",
    scope: "Procesos PM y SI de la NTP-ISO/IEC 29110",
    auditor: "",
    kind: "INTERNA",
  });
  const create = useMutation({
    mutationFn: () => isoApi.createAudit(form),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["iso"] });
      toast.success(`${r.code} planificada.`);
    },
    onError: (e) => toast.error(errorText(e, "No se pudo planificar.")),
  });
  return (
    <div className="flex flex-col gap-3">
      {lead && (
        <Card>
          <div className="p-4 flex flex-wrap items-end gap-2">
            <label className="text-xs text-slate-600 flex flex-col gap-1">
              Fecha
              <input
                type="date"
                className="border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                value={form.plannedDate}
                onChange={(e) =>
                  setForm({ ...form, plannedDate: e.target.value })
                }
              />
            </label>
            <label className="text-xs text-slate-600 flex flex-col gap-1">
              Tipo
              <select
                className="border border-slate-300 rounded-md px-2 py-1.5 text-sm bg-white"
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value })}
              >
                <option value="INTERNA">Interna</option>
                <option value="EXTERNA">Externa</option>
              </select>
            </label>
            <label className="text-xs text-slate-600 flex flex-col gap-1 flex-1 min-w-[200px]">
              Alcance
              <input
                className="border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                maxLength={1000}
                value={form.scope}
                onChange={(e) => setForm({ ...form, scope: e.target.value })}
              />
            </label>
            <label className="text-xs text-slate-600 flex flex-col gap-1">
              Auditor
              <input
                className="border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                maxLength={180}
                value={form.auditor}
                onChange={(e) => setForm({ ...form, auditor: e.target.value })}
              />
            </label>
            <Button
              size="sm"
              disabled={!form.plannedDate || !form.auditor.trim()}
              loading={create.isPending}
              onClick={() => create.mutate()}
            >
              Planificar
            </Button>
          </div>
        </Card>
      )}
      <Card>
        {!(q.data ?? []).length ? (
          <div className="p-4 text-sm text-slate-500">
            {q.isLoading ? "Cargando…" : "No hay auditorías."}
          </div>
        ) : (
          <ul>
            {q.data!.map((a) => (
              <AuditItem key={a.id} a={a} lead={lead} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function AuditItem({ a, lead }: { a: Audit; lead: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState(a.summary ?? "");
  const [finding, setFinding] = useState({
    type: "OBSERVACION",
    description: "",
    clause: "",
  });
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      qc.invalidateQueries({ queryKey: ["iso"] });
      toast.success(ok);
    } catch (e) {
      toast.error(errorText(e, "No se pudo guardar."));
    }
  };
  return (
    <li className="border-b border-slate-50 last:border-0">
      <button
        type="button"
        className="w-full text-left px-4 py-3 flex flex-wrap items-center gap-3 hover:bg-slate-50"
        onClick={() => setOpen(!open)}
      >
        <span className="text-sm font-semibold text-slate-500 w-16">
          {a.code}
        </span>
        <span className="text-sm text-slate-900 flex-1 min-w-[200px]">
          {a.plannedDate.slice(0, 10)} ·{" "}
          {a.kind === "EXTERNA" ? "Externa" : "Interna"} · {a.auditor}
        </span>
        <span className="text-xs text-slate-500">
          {a.findings} hallazgos ({a.openFindings} abiertos)
        </span>
        <Badge
          tone={
            a.status === "CERRADA"
              ? "success"
              : a.status === "EJECUTADA"
                ? "info"
                : "neutral"
          }
        >
          {a.status === "CERRADA"
            ? "Cerrada"
            : a.status === "EJECUTADA"
              ? "Ejecutada"
              : "Planificada"}
        </Badge>
      </button>
      {open && (
        <div className="px-4 pb-4 flex flex-col gap-2 text-sm">
          <p className="text-slate-600">Alcance: {a.scope}</p>
          {lead && a.status !== "CERRADA" && (
            <>
              <div className="flex flex-wrap items-end gap-2 rounded-lg bg-slate-50 p-3">
                <select
                  className="text-xs border border-slate-300 rounded-md px-2 py-1.5 bg-white"
                  value={finding.type}
                  onChange={(e) =>
                    setFinding({ ...finding, type: e.target.value })
                  }
                >
                  <option value="MAYOR">No conformidad mayor</option>
                  <option value="MENOR">No conformidad menor</option>
                  <option value="OBSERVACION">Observación</option>
                  <option value="MEJORA">Oportunidad de mejora</option>
                </select>
                <select
                  className="text-xs border border-slate-300 rounded-md px-2 py-1.5 bg-white"
                  value={finding.clause}
                  onChange={(e) =>
                    setFinding({ ...finding, clause: e.target.value })
                  }
                >
                  <option value="">Requisito</option>
                  {CLAUSES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                <input
                  className="text-xs border border-slate-300 rounded-md px-2 py-1.5 flex-1 min-w-[200px]"
                  placeholder="Hallazgo"
                  maxLength={5000}
                  value={finding.description}
                  onChange={(e) =>
                    setFinding({ ...finding, description: e.target.value })
                  }
                />
                <Button
                  size="sm"
                  disabled={!finding.description.trim()}
                  onClick={() =>
                    act(async () => {
                      await isoApi.createNc({
                        auditId: a.id,
                        type: finding.type,
                        clause: finding.clause || undefined,
                        description: finding.description.trim(),
                      });
                      setFinding({ ...finding, description: "" });
                    }, "Hallazgo registrado como no conformidad.")
                  }
                >
                  Registrar hallazgo
                </Button>
              </div>
              <label className="text-xs text-slate-600 flex flex-col gap-1">
                Resumen de la auditoría
                <textarea
                  className="border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                  rows={3}
                  maxLength={10000}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    act(
                      () => isoApi.updateAudit(a.id, { summary }),
                      "Resumen guardado.",
                    )
                  }
                >
                  Guardar resumen
                </Button>
                {a.status === "PLANIFICADA" && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      act(
                        () =>
                          isoApi.updateAudit(a.id, {
                            status: "EJECUTADA",
                            summary,
                          }),
                        "Auditoría ejecutada.",
                      )
                    }
                  >
                    Marcar ejecutada
                  </Button>
                )}
                {a.status === "EJECUTADA" && (
                  <Button
                    size="sm"
                    onClick={() =>
                      act(
                        () =>
                          isoApi.updateAudit(a.id, {
                            status: "CERRADA",
                            summary,
                          }),
                        "Auditoría cerrada.",
                      )
                    }
                  >
                    Cerrar auditoría
                  </Button>
                )}
              </div>
            </>
          )}
          {a.status === "CERRADA" && a.summary && (
            <p className="text-slate-700 whitespace-pre-wrap">{a.summary}</p>
          )}
          <Link
            to="/calidad?tab=nc"
            className="text-xs text-kubo-primary hover:underline"
          >
            Ver los hallazgos en «No conformidades»
          </Link>
        </div>
      )}
    </li>
  );
}
