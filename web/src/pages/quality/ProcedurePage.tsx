import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { isoApi } from "../../api/iso.api";
import { useAuth } from "../../auth/AuthContext";
import { canLeadProject } from "../../auth/permissions";
import { MarkdownPreview } from "../../components/MarkdownPreview";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { ArrowLeftIcon } from "../../components/ui/Icon";
import { askConfirm } from "../../ui/ConfirmDialog";
import { toast } from "../../ui/Toast";
import { errorText } from "./QualityPage";

const fecha = (d: string | null) =>
  d
    ? new Date(d).toLocaleDateString("es-PE", { timeZone: "America/Lima" })
    : "—";

/** Un procedimiento: versión vigente, borrador en edición, historial y quién lo leyó. */
export default function ProcedurePage() {
  const id = Number(useParams().id);
  const { user } = useAuth();
  const lead = canLeadProject(user);
  const qc = useQueryClient();
  const key = ["iso", "procedure", id];
  const q = useQuery({ queryKey: key, queryFn: () => isoApi.procedure(id) });
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState("");
  const [note, setNote] = useState("");
  const p = q.data;
  useEffect(() => {
    if (p && !editing) setContent((p.draft ?? p.current)?.contentMd ?? "");
  }, [p, editing]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      qc.invalidateQueries({ queryKey: ["iso"] });
      toast.success(ok);
    } catch (e) {
      toast.error(errorText(e, "No se pudo completar."));
    }
  };

  if (q.isLoading) return <div className="p-6 text-slate-500">Cargando…</div>;
  if (!p)
    return (
      <div className="p-6 text-red-600">
        {errorText(q.error, "No se pudo cargar el procedimiento.")}
      </div>
    );
  const shown = p.draft && lead ? p.draft : (p.current ?? p.draft);
  const pending = p.readers.filter((r) => !r.readAt);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link
          to="/calidad?tab=procedimientos"
          className="text-sm text-slate-500 hover:underline inline-flex items-center gap-1"
        >
          <ArrowLeftIcon size={14} /> Procedimientos
        </Link>
        <h1 className="text-2xl font-semibold text-slate-900">
          {p.code} · {p.title}
        </h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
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
          {p.current && (
            <span>
              Vigente: V{p.current.version}, aprobada el{" "}
              {fecha(p.current.approvedAt)} por {p.current.approvedBy ?? "—"}
            </span>
          )}
          {p.draft && <span>· Borrador V{p.draft.version} en revisión</span>}
          {p.clause && <span>· Requisito {p.clause}</span>}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
        <Card>
          <div className="p-4 flex flex-col gap-3">
            {editing ? (
              <>
                <textarea
                  className="w-full min-h-[420px] border border-slate-300 rounded-md px-3 py-2 text-sm font-mono"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                />
                <input
                  className="border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                  maxLength={1000}
                  placeholder="Qué cambió en esta versión"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <div className="flex gap-2 justify-end">
                  <Button variant="ghost" onClick={() => setEditing(false)}>
                    Cancelar
                  </Button>
                  <Button
                    onClick={() =>
                      act(async () => {
                        await isoApi.saveDraft(id, {
                          contentMd: content,
                          changeNote: note.trim() || undefined,
                        });
                        setEditing(false);
                        setNote("");
                      }, "Versión de trabajo guardada.")
                    }
                  >
                    Guardar versión
                  </Button>
                </div>
              </>
            ) : (
              <>
                {shown ? (
                  <MarkdownPreview source={shown.contentMd ?? ""} />
                ) : (
                  <p className="text-slate-500">Sin contenido.</p>
                )}
                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  {p.status === "VIGENTE" && !p.readByMe && (
                    <Button
                      onClick={() =>
                        act(
                          () => isoApi.read(id),
                          "Registrado: leíste la versión vigente.",
                        )
                      }
                    >
                      Confirmar que lo leí
                    </Button>
                  )}
                  {p.readByMe && (
                    <span className="text-sm text-emerald-700">
                      Ya leíste la versión vigente.
                    </span>
                  )}
                  {lead && p.status !== "OBSOLETO" && (
                    <Button
                      variant="secondary"
                      onClick={() => setEditing(true)}
                    >
                      Editar (nueva versión)
                    </Button>
                  )}
                  {lead && p.draft && p.status !== "OBSOLETO" && (
                    <Button
                      variant="secondary"
                      onClick={async () => {
                        if (
                          await askConfirm({
                            message: `Aprobar la V${p.draft!.version}: pasa a ser la vigente y todos deben volver a leerla.`,
                            confirmText: "Aprobar",
                          })
                        )
                          act(
                            () => isoApi.approve(id),
                            "Versión aprobada y vigente.",
                          );
                      }}
                    >
                      Aprobar V{p.draft.version}
                    </Button>
                  )}
                  {lead && p.status === "VIGENTE" && (
                    <Button
                      variant="ghost"
                      onClick={async () => {
                        if (
                          await askConfirm({
                            message:
                              "Marcar el procedimiento como obsoleto: deja de estar vigente.",
                            tone: "warning",
                            confirmText: "Marcar obsoleto",
                          })
                        )
                          act(
                            () => isoApi.obsolete(id),
                            "Marcado como obsoleto.",
                          );
                      }}
                    >
                      Marcar obsoleto
                    </Button>
                  )}
                </div>
              </>
            )}
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          {p.current && (
            <Card>
              <div className="p-4">
                <div className="text-[11px] font-semibold tracking-wide text-slate-400 mb-2">
                  LECTURA DE LA V{p.current.version} ·{" "}
                  {p.readers.length - pending.length} DE {p.readers.length}
                </div>
                <ul className="flex flex-col gap-1 text-sm">
                  {p.readers.map((r) => (
                    <li key={r.userId} className="flex justify-between gap-2">
                      <span>{r.name}</span>
                      <span
                        className={
                          r.readAt
                            ? "text-emerald-700 text-xs"
                            : "text-amber-700 text-xs"
                        }
                      >
                        {r.readAt ? fecha(r.readAt) : "pendiente"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          )}
          <Card>
            <div className="p-4">
              <div className="text-[11px] font-semibold tracking-wide text-slate-400 mb-2">
                HISTORIAL DE VERSIONES
              </div>
              <ul className="flex flex-col gap-2 text-xs text-slate-600">
                {p.history.map((v) => (
                  <li key={v.id}>
                    <span className="font-medium text-slate-800">
                      V{v.version}
                    </span>{" "}
                    ·{" "}
                    {v.approvedAt
                      ? `aprobada ${fecha(v.approvedAt)}`
                      : "borrador"}{" "}
                    · {v.createdBy ?? "—"}
                    {v.changeNote && (
                      <div className="text-slate-500">{v.changeNote}</div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
