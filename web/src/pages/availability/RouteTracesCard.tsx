import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { RouteTraceSummary, routeTracesApi } from '../../api/availability.api';
import { toast } from '../../ui/Toast';

const LINE = '#e6e9ea';
const MUTED = '#6d7577';
const card: React.CSSProperties = { border: `1px solid ${LINE}`, borderRadius: 8, padding: 14, background: '#fff' };
const btn: React.CSSProperties = { fontSize: 12, padding: '6px 12px', borderRadius: 6, border: `1px solid ${LINE}`, background: '#fff', cursor: 'pointer', whiteSpace: 'nowrap' };
const primary: React.CSSProperties = { ...btn, background: '#053777', color: '#fff', border: '1px solid #053777', fontWeight: 600 };

const STATUS: Record<RouteTraceSummary['status'], { label: string; color: string }> = {
  PENDIENTE: { label: 'En espera de la sonda', color: '#a35c00' },
  EN_CURSO: { label: 'Midiendo (≈ 5 min)', color: '#a35c00' },
  LISTO: { label: 'Lista', color: '#1e7a3c' },
  FALLIDO: { label: 'No se pudo medir', color: '#b3261e' },
};

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    : '—';

function errorText(e: unknown, fallback: string): string {
  const m = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' ') : m ?? fallback;
}

/**
 * Mediciones de ruta tipo WinMTR desde la sonda de la oficina: la lista, el
 * botón «Medir ruta (5 min)» y, al elegir una, la tabla con «Copiar para el
 * proveedor» y «Descargar .txt».
 */
export default function RouteTracesCard({ serviceId, incidentId, title = 'Ruta hacia el destino (tipo WinMTR)' }: { serviceId?: number | null; incidentId?: number; title?: string }) {
  const qc = useQueryClient();
  const key = ['route-traces', serviceId ?? null, incidentId ?? null];
  const list = useQuery({
    queryKey: key,
    queryFn: () => (incidentId ? routeTracesApi.forIncident(incidentId) : routeTracesApi.forService(serviceId!)),
    enabled: !!incidentId || !!serviceId,
    // Mientras haya una en curso, se refresca sola.
    refetchInterval: (q) => ((q.state.data ?? []).some((t) => t.status === 'PENDIENTE' || t.status === 'EN_CURSO') ? 15_000 : false),
  });
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = list.data ?? [];

  useEffect(() => {
    if (selected === null) {
      const first = rows.find((t) => t.status === 'LISTO');
      if (first) setSelected(first.id);
    }
  }, [rows, selected]);

  const detail = useQuery({ queryKey: ['route-trace', selected], queryFn: () => routeTracesApi.detail(selected!), enabled: selected !== null });
  const d = detail.data && detail.data.status === 'LISTO' ? detail.data : null;

  const request = async () => {
    if (!serviceId) return;
    setBusy(true);
    try {
      await routeTracesApi.request(serviceId, incidentId);
      toast.success('Medición pedida: la sonda de la oficina la toma en unos segundos y tarda unos 5 minutos.');
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast.error(errorText(e, 'No se pudo pedir la medición.'));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!d?.text) return;
    try {
      await navigator.clipboard.writeText(d.text);
      toast.success('Copiado: pégalo en el correo al proveedor.');
    } catch {
      toast.error('No se pudo copiar; usa «Descargar .txt».');
    }
  };

  const download = () => {
    if (!d?.text) return;
    const url = URL.createObjectURL(new Blob([d.text], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `ruta-${d.target}-${(d.startedAt ?? d.requestedAt).slice(0, 16).replace(/[:T]/g, '-')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const running = rows.some((t) => t.status === 'PENDIENTE' || t.status === 'EN_CURSO');

  return (
    <section style={card} aria-label={title}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <h2 style={{ fontSize: 14, fontWeight: 600, margin: 0, marginRight: 'auto' }}>{title}</h2>
        {serviceId ? (
          <button type="button" style={{ ...primary, opacity: busy || running ? 0.6 : 1 }} disabled={busy || running} onClick={request} title="La sonda de la oficina mide cada salto durante 5 minutos">
            {running ? 'Midiendo…' : 'Medir ruta (5 min)'}
          </button>
        ) : null}
      </div>
      <p style={{ margin: '0 0 10px', fontSize: 12, color: MUTED }}>
        Desde la sonda de la oficina: pérdida y tiempos de cada salto hasta el destino, en el formato que piden los proveedores.
        {incidentId ? ' Se mide sola al abrirse el incidente.' : ''}
      </p>

      {rows.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: MUTED }}>{list.isLoading ? 'Cargando…' : 'Todavía no hay mediciones.'}</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: '0 0 10px', padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {rows.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => setSelected(t.id)}
                disabled={t.status !== 'LISTO'}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  fontSize: 12,
                  padding: '6px 8px',
                  borderRadius: 6,
                  border: `1px solid ${selected === t.id ? '#053777' : LINE}`,
                  background: selected === t.id ? '#eef3fb' : '#fff',
                  cursor: t.status === 'LISTO' ? 'pointer' : 'default',
                }}
              >
                <span>{when(t.startedAt ?? t.requestedAt)}</span>
                <span style={{ color: MUTED }}>{t.trigger === 'INCIDENT' ? 'automática (incidente)' : 'a pedido'}</span>
                <span style={{ color: MUTED }}>{t.target}</span>
                <span style={{ marginLeft: 'auto', color: STATUS[t.status].color, fontWeight: 600 }}>
                  {STATUS[t.status].label}
                  {t.status === 'LISTO' && t.worstLossPct !== null ? ` · pérdida máx. ${t.worstLossPct} %` : ''}
                </span>
                {t.status === 'FALLIDO' && t.error && <span style={{ width: '100%', color: '#b3261e' }}>{t.error}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {d && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', fontSize: 12, width: '100%', fontVariantNumeric: 'tabular-nums' }}>
              <thead>
                <tr style={{ color: MUTED, textAlign: 'right' }}>
                  <th style={{ textAlign: 'left', padding: '4px 6px' }}>#</th>
                  <th style={{ textAlign: 'left', padding: '4px 6px' }}>Host</th>
                  {['% pérd.', 'Env.', 'Recib.', 'Mejor', 'Prom.', 'Peor', 'Último'].map((h) => (
                    <th key={h} style={{ padding: '4px 6px' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.hops.map((h) => {
                  const loss = h.sent ? Math.round((100 * (h.sent - h.recv)) / h.sent) : 0;
                  return (
                    <tr key={h.hop} style={{ borderTop: `1px solid ${LINE}`, textAlign: 'right' }}>
                      <td style={{ textAlign: 'left', padding: '4px 6px', color: MUTED }}>{h.hop}</td>
                      <td style={{ textAlign: 'left', padding: '4px 6px', fontFamily: 'ui-monospace, Consolas, monospace' }}>
                        {h.ip ? h.host ?? h.ip : <span style={{ color: MUTED }}>Sin respuesta</span>}
                        {h.ip && h.host && h.host !== h.ip ? <span style={{ color: MUTED }}> ({h.ip})</span> : null}
                      </td>
                      <td style={{ padding: '4px 6px', color: h.ip && loss >= 5 ? '#b3261e' : undefined, fontWeight: h.ip && loss >= 5 ? 600 : undefined }}>{loss}</td>
                      <td style={{ padding: '4px 6px' }}>{h.sent}</td>
                      <td style={{ padding: '4px 6px' }}>{h.recv}</td>
                      <td style={{ padding: '4px 6px' }}>{h.bestMs}</td>
                      <td style={{ padding: '4px 6px' }}>{h.avgMs}</td>
                      <td style={{ padding: '4px 6px' }}>{h.worstMs}</td>
                      <td style={{ padding: '4px 6px' }}>{h.lastMs}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p style={{ margin: 0, fontSize: 11, color: MUTED }}>
            Sonda {d.probeCode} · {when(d.startedAt)} a {when(d.finishedAt).slice(-5)} (hora de Lima) · tiempos en ms. Un salto intermedio con pérdida pero sin pérdida en los siguientes suele ser un router que limita los ping, no una falla.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" style={btn} onClick={download}>Descargar .txt</button>
            <button type="button" style={primary} onClick={copy}>Copiar para el proveedor</button>
          </div>
        </div>
      )}
    </section>
  );
}
