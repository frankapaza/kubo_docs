import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { MinimumDocItem, MinimumSubject, minimumDocsApi } from '../api/minimum-docs.api';
import { toast } from '../ui/Toast';

function errorText(e: unknown, fallback: string): string {
  const m = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' ') : m ?? fallback;
}

const MARK: Record<MinimumDocItem['state'], { mark: string; bg: string; fg: string; label: string }> = {
  LISTO: { mark: '✓', bg: '#e6f4ea', fg: '#1e7a3c', label: 'Listo' },
  PENDIENTE: { mark: '!', bg: '#fff4e0', fg: '#8a4b00', label: 'Falta' },
  NO_APLICA: { mark: '–', bg: '#eef0f1', fg: '#6d7577', label: 'No aplica' },
  SI_OCURRE: { mark: '?', bg: '#f4f6f8', fg: '#6d7577', label: 'Solo si ocurre' },
};

/**
 * Documentos mínimos de un requerimiento o ticket, con lo que falta para
 * poder cerrarlo. Lo que se deduce solo aparece como listo; el resto se marca
 * con un archivo o una nota, o como «no aplica» con su motivo.
 */
export default function MinimumDocsCard({ subject, id, onChanged }: { subject: MinimumSubject; id: number; onChanged?: () => void }) {
  const qc = useQueryClient();
  const key = ['minimum-docs', subject, id];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => minimumDocsApi.get(subject, id) });
  const [open, setOpen] = useState<{ code: string; mode: 'LISTO' | 'NO_APLICA' | 'OCURRIO' } | null>(null);
  const [note, setNote] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);

  const done = (c: unknown) => {
    qc.setQueryData(key, c);
    setOpen(null);
    setNote('');
    setFile(null);
    onChanged?.();
  };
  const mark = useMutation({
    mutationFn: () => minimumDocsApi.mark(subject, id, open!.code, { status: open!.mode, note: note.trim() || undefined, file }),
    onSuccess: done,
    onError: (e) => toast.error(errorText(e, 'No se pudo guardar.')),
  });
  const reset = useMutation({
    mutationFn: (code: string) => minimumDocsApi.reset(subject, id, code),
    onSuccess: done,
    onError: (e) => toast.error(errorText(e, 'No se pudo deshacer.')),
  });

  if (isLoading) return <p className="text-sm text-slate-400">Cargando documentos mínimos…</p>;
  if (error || !data) return <p className="text-sm text-red-600">{errorText(error, 'No se pudieron cargar los documentos mínimos.')}</p>;

  const kind = subject === 'work-items' ? 'el requerimiento' : 'el ticket';
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>
          {data.done} de {data.total} listos
        </span>
        <div className="w-28 h-1.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden>
          <div
            className="h-full"
            style={{
              width: data.total ? `${(100 * data.done) / data.total}%` : 0,
              background: data.done === data.total ? '#1e7a3c' : data.done / Math.max(1, data.total) >= 0.5 ? '#a35c00' : '#b3261e',
            }}
          />
        </div>
      </div>
      <ul className="flex flex-col gap-1.5">
        {data.items.map((it) => {
          const m = MARK[it.state];
          const editing = open?.code === it.code;
          return (
            <li key={it.code} className={`rounded-lg border px-3 py-2 ${it.state === 'SI_OCURRE' ? 'border-dashed border-slate-200 bg-slate-50' : 'border-slate-200 bg-white'}`}>
              <div className="flex items-start gap-2">
                <span
                  className="mt-0.5 w-5 h-5 shrink-0 rounded-full text-[11px] font-bold grid place-items-center"
                  style={{ background: m.bg, color: m.fg }}
                  aria-label={m.label}
                  title={m.label}
                >
                  {m.mark}
                </span>
                <div className="min-w-0 flex-1">
                  <div className={`text-sm font-medium ${it.state === 'SI_OCURRE' ? 'text-slate-500' : 'text-slate-900'}`}>{it.name}</div>
                  <div className="text-xs text-slate-500">{it.state === 'SI_OCURRE' ? it.when : it.state === 'PENDIENTE' ? it.how : it.detail ?? it.how}</div>
                  {it.when && it.state === 'PENDIENTE' && it.detail && <div className="text-[11px] text-amber-800">Ocurrió: {it.detail}</div>}
                  {it.source === 'CLIENTE' && <div className="text-[11px] text-emerald-700">Confirmado por el cliente en el portal</div>}
                  {it.filename && (
                    <button
                      type="button"
                      className="text-xs text-kubo-primary hover:underline"
                      onClick={() => minimumDocsApi.download(subject, id, it.code, it.filename!).catch(() => toast.error('No se pudo descargar.'))}
                    >
                      {it.filename}
                    </button>
                  )}
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  {it.state === 'PENDIENTE' && it.source === null && it.canMarkNotApplicable && !editing && (
                    <>
                      <button type="button" className="text-xs text-kubo-primary hover:underline" onClick={() => setOpen({ code: it.code, mode: 'LISTO' })}>
                        Marcar listo
                      </button>
                      <button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => setOpen({ code: it.code, mode: 'NO_APLICA' })}>
                        No aplica…
                      </button>
                    </>
                  )}
                  {it.state === 'SI_OCURRE' && !editing && (
                    <button type="button" className="text-xs text-kubo-primary hover:underline" onClick={() => setOpen({ code: it.code, mode: 'OCURRIO' })}>
                      Ocurrió…
                    </button>
                  )}
                  {it.when && it.state === 'PENDIENTE' && !editing && (
                    <button type="button" className="text-xs text-slate-500 hover:underline" disabled={reset.isPending} onClick={() => reset.mutate(it.code)}>
                      No ocurrió
                    </button>
                  )}
                  {(it.source === 'MANUAL' || it.source === 'CLIENTE') && (
                    <button type="button" className="text-xs text-slate-500 hover:underline" disabled={reset.isPending} onClick={() => reset.mutate(it.code)}>
                      Deshacer
                    </button>
                  )}
                </div>
              </div>
              {editing && (
                <div className="mt-2 flex flex-col gap-2 border-t border-slate-100 pt-2">
                  <textarea
                    rows={2}
                    maxLength={1000}
                    className="border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                    placeholder={
                      open!.mode === 'NO_APLICA'
                        ? 'Por qué no aplica (obligatorio)'
                        : open!.mode === 'OCURRIO'
                          ? 'Qué ocurrió (obligatorio): por ejemplo, el cliente movió la fecha al 15/01'
                          : 'Dónde está o qué se verificó (opcional si adjuntas el archivo)'
                    }
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  {open!.mode === 'LISTO' && (
                    <div className="flex items-center gap-2 text-xs">
                      <input ref={fileRef} type="file" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.gif" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                      <button type="button" className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50" onClick={() => fileRef.current?.click()}>
                        {file ? 'Cambiar archivo' : 'Adjuntar evidencia'}
                      </button>
                      <span className="text-slate-500 truncate">{file?.name ?? 'PDF, Word o imagen, hasta 15 MB'}</span>
                    </div>
                  )}
                  <div className="flex gap-2 justify-end">
                    <button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => setOpen(null)}>
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={mark.isPending}
                      className="text-xs px-3 py-1.5 rounded-md bg-[#053777] text-white disabled:opacity-60"
                      onClick={() => mark.mutate()}
                    >
                      {open!.mode === 'NO_APLICA' ? 'Marcar «no aplica»' : open!.mode === 'OCURRIO' ? 'Ahora se exige' : 'Guardar'}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className={`text-xs ${data.missing.length ? 'text-amber-800' : 'text-emerald-700'}`}>
        <strong>Antes de cerrar:</strong>{' '}
        {data.missing.length
          ? `falta ${data.missing.map((m) => m.toLowerCase()).join(', ')}. No se puede cerrar ${kind} hasta completarlos o marcarlos «no aplica» con su motivo.`
          : `todo completo; se puede cerrar ${kind}.`}
      </p>
    </div>
  );
}
