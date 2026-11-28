import { useRef, useState } from 'react';

import { compressPhoto } from '../../api/acta-annexes.api';
import { deliverableDocumentApi } from '../../api/deliverable-document.api';
import ImageAnnotator from '../../components/ImageAnnotator';
import { GenericTable, isTestCasesHeader, parseTable, replaceTable } from '../../lib/doc-tables';
import { toast } from '../../ui/Toast';

function errorText(e: unknown, fallback: string): string {
  const m = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' ') : m ?? fallback;
}

const today = () => new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric' });

async function uploadPhoto(
  projectId: number,
  deliverableId: number,
  sectionKey: string,
  blob: Blob,
  caption: string,
): Promise<void> {
  // Siempre a JPEG (una foto HEIC del iPad no la acepta el servidor), salvo un PNG liviano.
  const asFile = new File([blob], 'foto.jpg', { type: blob.type || 'image/jpeg' });
  const small = asFile.type === 'image/png' && asFile.size < 1_500_000 ? asFile : await compressPhoto(asFile);
  await deliverableDocumentApi.addAttachment(projectId, deliverableId, { file: small, sectionKey, place: 'INLINE', caption });
}

const STATES: { value: string; label: string; cls: string }[] = [
  { value: 'Aprobado', label: 'Aprobado', cls: 'bg-emerald-600 text-white border-emerald-600' },
  { value: 'Fallido', label: 'Fallido', cls: 'bg-red-600 text-white border-red-600' },
  { value: 'Bloqueado', label: 'Bloqueado', cls: 'bg-amber-500 text-white border-amber-500' },
];

/**
 * Pruebas funcionales en sitio: se ejecuta caso por caso desde el iPad
 * (resultado obtenido, estado, foto de evidencia) y la tabla de casos se
 * completa sola con quién y cuándo.
 */
export function TestCasesTools(props: {
  body: string;
  readOnly: boolean;
  executor: string;
  projectId: number;
  deliverableId: number;
  sectionKey: string;
  onBody: (body: string) => void;
  onAttachmentsChanged: () => void;
}) {
  const table = parseTable(props.body, isTestCasesHeader);
  const [open, setOpen] = useState<number | null>(null);
  const [photo, setPhoto] = useState<{ index: number; file: File } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingIndex = useRef<number | null>(null);
  if (!table) return null;
  const h = table.header.map((x) => x.toLowerCase());
  const col = (re: RegExp) => h.findIndex((x) => re.test(x));
  const ci = {
    id: col(/^id$/),
    req: col(/^(hu|req)/),
    steps: col(/^pasos/),
    expected: col(/^esperado/),
    obtained: col(/^obtenido/),
    state: col(/^estado$/),
    executor: col(/^ejecutor/),
    date: col(/^fecha/),
  };
  const cases = table.rows.filter((r) => r.some((c) => c && !/\[completar\]/i.test(c)));
  const write = (rows: string[][]) => props.onBody(replaceTable(props.body, isTestCasesHeader, { header: table.header, rows } as GenericTable));
  const setCell = (rowIndex: number, patch: Record<number, string>) =>
    write(table.rows.map((r, k) => (k === rowIndex ? r.map((c, j) => (j in patch ? patch[j] : c)) : r)));
  const count = (v: string) => table.rows.filter((r) => ci.state >= 0 && r[ci.state] === v).length;

  if (!cases.length) {
    return <p className="mt-2 text-[11px] text-slate-500">Completa la tabla con los casos (ID, pasos y resultado esperado) para ejecutarlos aquí uno por uno en sitio.</p>;
  }
  return (
    <div className="mt-2 rounded-lg border border-slate-200 p-3 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
        <strong className="text-slate-800">Ejecución en sitio</strong>
        <span>{count('Aprobado')} aprobados</span>
        <span>{count('Fallido')} fallidos</span>
        <span>{count('Bloqueado')} bloqueados</span>
        <span>{table.rows.length - count('Aprobado') - count('Fallido') - count('Bloqueado')} por ejecutar</span>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f && pendingIndex.current != null) setPhoto({ index: pendingIndex.current, file: f });
        }}
      />
      {table.rows.map((r, k) => {
        if (!r.some((c) => c && !/\[completar\]/i.test(c))) return null;
        const id = ci.id >= 0 ? r[ci.id] : `Caso ${k + 1}`;
        const state = ci.state >= 0 ? r[ci.state] : '';
        return (
          <div key={k} className="rounded-md border border-slate-100 bg-slate-50 px-3 py-2">
            <button type="button" className="w-full text-left flex items-center gap-2" onClick={() => setOpen(open === k ? null : k)}>
              <span className="text-sm font-medium text-slate-900">{id}</span>
              <span className="text-xs text-slate-500 truncate flex-1">{ci.steps >= 0 ? r[ci.steps] : ''}</span>
              <span className="text-xs font-medium">{state || 'Por ejecutar'}</span>
            </button>
            {open === k && (
              <div className="mt-2 flex flex-col gap-2 text-sm">
                {ci.expected >= 0 && (
                  <div className="text-xs text-slate-600">
                    <strong>Esperado:</strong> {r[ci.expected] || '—'}
                  </div>
                )}
                {ci.obtained >= 0 && (
                  <label className="text-xs text-slate-600 flex flex-col gap-1">
                    Resultado obtenido
                    <input
                      className="border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                      value={r[ci.obtained]}
                      readOnly={props.readOnly}
                      onChange={(e) => setCell(k, { [ci.obtained]: e.target.value })}
                    />
                  </label>
                )}
                {!props.readOnly && (
                  <div className="flex flex-wrap gap-2">
                    {STATES.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        className={`text-xs px-3 py-1.5 rounded-md border ${state === s.value ? s.cls : 'bg-white border-slate-300'}`}
                        onClick={() => {
                          const patch: Record<number, string> = {};
                          if (ci.state >= 0) patch[ci.state] = s.value;
                          if (ci.executor >= 0) patch[ci.executor] = props.executor;
                          if (ci.date >= 0) patch[ci.date] = today();
                          setCell(k, patch);
                        }}
                      >
                        {s.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="text-xs px-3 py-1.5 rounded-md border border-slate-300 bg-white"
                      onClick={() => {
                        pendingIndex.current = k;
                        fileRef.current?.click();
                      }}
                    >
                      Foto de evidencia
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      {photo && (
        <ImageAnnotator
          file={photo.file}
          title="Evidencia de la prueba"
          initialCaption={`Evidencia ${ci.id >= 0 ? table.rows[photo.index][ci.id] : ''}`.trim()}
          onCancel={() => setPhoto(null)}
          onDone={async ({ blob, caption }) => {
            setPhoto(null);
            try {
              await uploadPhoto(props.projectId, props.deliverableId, props.sectionKey, blob, caption);
              props.onAttachmentsChanged();
              toast.success('Evidencia adjunta.');
            } catch (err) {
              toast.error(errorText(err, 'No se pudo adjuntar la evidencia.'));
            }
          }}
        />
      )}
    </div>
  );
}

/** Manual con capturas: cada paso es una foto o captura (anotada) con su explicación. */
export function ManualStepsTools(props: {
  body: string;
  readOnly: boolean;
  projectId: number;
  deliverableId: number;
  sectionKey: string;
  onBody: (body: string) => void;
  onAttachmentsChanged: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  if (props.readOnly) return null;
  const next = (props.body.match(/\*\*Paso \d+\.\*\*/g)?.length ?? 0) + 1;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) setFile(f);
        }}
      />
      <button type="button" className="text-xs px-3 py-1.5 rounded-md border border-slate-300 bg-white" onClick={() => fileRef.current?.click()}>
        Agregar paso {next} con captura
      </button>
      <span className="text-[11px] text-slate-500">Toma la foto o elige la captura, marca con flechas lo importante y escribe qué hace el usuario.</span>
      {file && (
        <ImageAnnotator
          file={file}
          title={`Paso ${next} del manual`}
          captionLabel="Qué hace el usuario en este paso"
          onCancel={() => setFile(null)}
          onDone={async ({ blob, caption }) => {
            setFile(null);
            const text = caption || '[Completar] qué hace el usuario en este paso';
            try {
              await uploadPhoto(props.projectId, props.deliverableId, props.sectionKey, blob, `Paso ${next}. ${text}`);
              const base = props.body.replace(/^\s*\[Completar\][^\n]*\n?/m, '').trimEnd();
              props.onBody(`${base ? base + '\n\n' : ''}**Paso ${next}.** ${text}`);
              props.onAttachmentsChanged();
            } catch (err) {
              toast.error(errorText(err, 'No se pudo adjuntar la captura.'));
            }
          }}
        />
      )}
    </div>
  );
}
