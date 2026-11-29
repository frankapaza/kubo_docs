import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { deliverableSignaturesApi } from '../../api/deliverable-signatures.api';
import { expedienteApi } from '../../api/expediente.api';
import SignaturePad, { SignaturePadHandle } from '../../components/SignaturePad';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { askConfirm } from '../../ui/ConfirmDialog';
import { toast } from '../../ui/Toast';

const SIGNABLE = ['ACT-CAP', 'ACT-APRO'];

function errorText(e: unknown, fallback: string): string {
  const m = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' ') : m ?? fallback;
}

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    : '';

/**
 * Firmas del acta de capacitación y del acta de aprobación de prototipos:
 * en el iPad (la persona dibuja aquí) o a distancia (enlace por correo). Se
 * firma la versión aprobada; al terminar, «Marcar como firmado».
 */
export default function DeliverableSignaturesCard({
  projectId,
  deliverableId,
  type,
  lead,
  onSigned,
}: {
  projectId: number;
  deliverableId: number;
  type: string;
  lead: boolean;
  onSigned: () => void;
}) {
  const qc = useQueryClient();
  const key = ['deliverable-signatures', projectId, deliverableId];
  const q = useQuery({ queryKey: key, queryFn: () => deliverableSignaturesApi.list(projectId, deliverableId), enabled: SIGNABLE.includes(type) });
  const [mode, setMode] = useState<'none' | 'pad' | 'remote'>('none');
  const [form, setForm] = useState({ name: '', role: '', doc: '', email: '' });
  const [busy, setBusy] = useState(false);
  const pad = useRef<SignaturePadHandle>(null);

  if (!SIGNABLE.includes(type) || !q.data) return null;
  const data = q.data;
  const signed = data.signatures.filter((s) => s.status === 'FIRMADA');
  const pending = data.signatures.filter((s) => s.status === 'PENDIENTE');

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      const r = await fn();
      if (r && typeof r === 'object' && 'signatures' in r) qc.setQueryData(key, r);
      else await qc.invalidateQueries({ queryKey: key });
      toast.success(ok);
      setMode('none');
      setForm({ name: '', role: '', doc: '', email: '' });
    } catch (e) {
      toast.error(errorText(e, 'No se pudo guardar la firma.'));
    } finally {
      setBusy(false);
    }
  };

  const signHere = () => {
    const png = pad.current?.toDataUrl();
    if (!form.name.trim()) return toast.error('Escribe el nombre de quien firma.');
    if (!png) return toast.error('Falta el trazo de la firma.');
    void run(
      () => deliverableSignaturesApi.inPerson(projectId, deliverableId, { signerName: form.name.trim(), signerRole: form.role.trim() || undefined, signerDocument: form.doc.trim() || undefined, signaturePng: png }),
      'Firma registrada.',
    );
  };

  const field = 'border border-slate-300 rounded-md px-2 py-2 text-sm';
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col gap-3" aria-label="Firmas">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h2 className="font-semibold text-slate-900">Firmas</h2>
          <p className="text-xs text-slate-500">
            {type === 'ACT-CAP' ? 'Los asistentes firman la versión aprobada del acta de capacitación.' : 'El cliente firma la aprobación de los prototipos.'} Las firmas salen al final del PDF.
          </p>
        </div>
        {data.canSign && mode === 'none' && (
          <>
            <Button size="sm" onClick={() => setMode('pad')}>Firmar aquí (iPad)</Button>
            <Button size="sm" variant="secondary" onClick={() => setMode('remote')}>Enviar enlace para firmar</Button>
          </>
        )}
      </div>

      {!data.canSign && data.status !== 'FIRMADO' && (
        <p className="text-sm text-slate-500">Las firmas se recogen cuando el documento está aprobado.</p>
      )}

      {mode !== 'none' && (
        <div className="flex flex-col gap-2 rounded-lg bg-slate-50 p-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <input className={field} placeholder="Nombre completo" maxLength={180} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input className={field} placeholder="Cargo o área (opcional)" maxLength={120} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} />
            {mode === 'pad' ? (
              <input className={field} placeholder="DNI o CE (opcional)" maxLength={40} inputMode="numeric" value={form.doc} onChange={(e) => setForm({ ...form, doc: e.target.value })} />
            ) : (
              <input className={field} type="email" placeholder="Correo" maxLength={180} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            )}
          </div>
          {mode === 'pad' && (
            <div className="rounded-lg border border-slate-300 bg-white">
              <SignaturePad ref={pad} height={180} />
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setMode('none')}>Cancelar</Button>
            {mode === 'pad' ? (
              <Button size="sm" loading={busy} onClick={signHere}>Registrar firma</Button>
            ) : (
              <Button
                size="sm"
                loading={busy}
                disabled={!form.name.trim() || !form.email.trim()}
                onClick={() =>
                  run(
                    () => deliverableSignaturesApi.remote(projectId, deliverableId, { signerName: form.name.trim(), signerRole: form.role.trim() || undefined, signerEmail: form.email.trim() }),
                    'Enlace enviado por correo.',
                  )
                }
              >
                Enviar enlace
              </Button>
            )}
          </div>
        </div>
      )}

      {data.signatures.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {data.signatures.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium text-slate-900">{s.signerName}</span>
              {s.signerRole && <span className="text-xs text-slate-500">{s.signerRole}</span>}
              <span className="text-xs text-slate-500">
                {s.method === 'REMOTE' ? `a distancia${s.signerEmail ? ` · ${s.signerEmail}` : ''}` : 'presencial'}
                {s.signedAt ? ` · ${when(s.signedAt)}` : ''}
              </span>
              <span className="ml-auto flex items-center gap-2">
                <Badge tone={s.status === 'FIRMADA' ? 'success' : s.status === 'VENCIDA' ? 'danger' : 'warning'}>
                  {s.status === 'FIRMADA' ? 'Firmada' : s.status === 'VENCIDA' ? 'Enlace vencido' : 'Esperando firma'}
                </Badge>
                {s.status !== 'FIRMADA' && data.status === 'APROBADO' && (
                  <button type="button" className="text-xs text-slate-500 hover:text-red-600" disabled={busy} onClick={() => run(() => deliverableSignaturesApi.cancel(projectId, deliverableId, s.id), 'Solicitud quitada.')}>
                    Quitar
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {lead && data.status === 'APROBADO' && signed.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
          {pending.length > 0 && <span className="text-xs text-amber-800">{pending.length} firma(s) a distancia aún pendiente(s).</span>}
          <Button
            size="sm"
            onClick={async () => {
              const ok = await askConfirm({
                message: pending.length
                  ? `Quedan ${pending.length} firma(s) pendiente(s). Al marcarlo como firmado, ya no se podrán agregar. ¿Continuar?`
                  : `Marcar el documento como firmado con ${signed.length} firma(s).`,
                confirmText: 'Marcar como firmado',
                tone: pending.length ? 'warning' : undefined,
              });
              if (!ok) return;
              await run(
                () => expedienteApi.sign(projectId, deliverableId, null, `Firmado en el sistema por ${signed.map((s) => s.signerName).join(', ')}.`),
                'Documento firmado.',
              );
              onSigned();
            }}
          >
            Marcar como firmado
          </Button>
        </div>
      )}
    </section>
  );
}
