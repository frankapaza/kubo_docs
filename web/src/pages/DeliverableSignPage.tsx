import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';

import { deliverableSignPublicApi } from '../api/deliverable-signatures.api';
import SignaturePad, { SignaturePadHandle } from '../components/SignaturePad';
import { KuboLogo } from '../components/ui/Icon';

/**
 * Firma de un entregable desde el enlace del correo (sin sesión): la persona
 * revisa el PDF y firma con el dedo, el mouse o un lápiz digital. El enlace
 * es de un solo uso y vence a los 7 días.
 */
export default function DeliverableSignPage() {
  const { token = '' } = useParams();
  const q = useQuery({ queryKey: ['deliverable-sign', token], queryFn: () => deliverableSignPublicApi.preview(token), retry: false });
  const pad = useRef<SignaturePadHandle>(null);
  const [doc, setDoc] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const sign = async () => {
    const png = pad.current?.toDataUrl();
    if (!png) {
      setError('Dibuje su firma en el recuadro antes de enviarla.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await deliverableSignPublicApi.sign(token, { signaturePng: png, signerDocument: doc.trim() || undefined });
      setDone(new Date(r.signedAt).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }));
    } catch (e) {
      const msg = (e as { response?: { data?: { message?: string } } }).response?.data?.message;
      setError(msg ?? 'No se pudo registrar la firma. Inténtelo de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  const failMsg = (q.error as { response?: { data?: { message?: string } } } | null)?.response?.data?.message;

  return (
    <div className="min-h-screen bg-kubo-surface px-4 py-8">
      <div className="mx-auto max-w-2xl flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <KuboLogo size={32} />
          <span className="font-semibold text-slate-900">Kubo Platform</span>
        </div>

        {q.isLoading && <p className="text-sm text-slate-500">Cargando…</p>}
        {q.isError && !done && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {failMsg ?? 'El enlace no es válido o ya se usó.'}
          </div>
        )}

        {done && (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            Su firma quedó registrada el {done} (hora de Lima). Ya puede cerrar esta ventana.
          </div>
        )}

        {q.data && !done && (
          <>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Firmar «{q.data.deliverable}»</h1>
              <p className="text-sm text-slate-600">
                Proyecto {q.data.projectName} · {q.data.nomenclature}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col gap-2 text-sm text-slate-700">
              <p>
                Estimado(a) <strong>{q.data.signerName}</strong>: revise el documento y, si está conforme, firme en el recuadro.
              </p>
              <a href={deliverableSignPublicApi.pdfUrl(token)} target="_blank" rel="noreferrer" className="text-[#053777] font-semibold hover:underline">
                Ver el documento (PDF)
              </a>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col gap-3">
              <label className="text-sm text-slate-700 flex flex-col gap-1">
                Documento de identidad (DNI o CE, opcional)
                <input className="border border-slate-300 rounded-md px-3 py-2" inputMode="numeric" maxLength={40} value={doc} onChange={(e) => setDoc(e.target.value)} />
              </label>
              <div className="text-sm text-slate-700">Firma</div>
              <div className="rounded-lg border border-slate-300">
                <SignaturePad ref={pad} height={200} />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" disabled={busy} onClick={sign} className="h-11 px-5 rounded-lg bg-[#053777] text-white text-sm font-semibold disabled:opacity-60">
                  {busy ? 'Enviando…' : 'Firmar el documento'}
                </button>
              </div>
              {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
