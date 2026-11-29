import { memo, useState } from 'react';

import type { LogLevel } from '../../api/monitoring.api';
import { LEVEL_STYLES } from './monitoring-ui';

/** Línea de búsqueda o en vivo: las de en vivo no traen `propiedades`. */
export interface LogRowData {
  key: string;
  ts: string;
  nivel: LogLevel;
  clienteId: number | null;
  aplicativo: string;
  servidor: string;
  logger: string;
  mensaje: string;
  excepcion: string | null;
  hilo: string | null;
  propiedades?: Record<string, string>;
  /** Hora que mandó el servidor si su reloj iba desfasado (la línea quedó a la hora de llegada). */
  horaOriginal?: string | null;
}

const fmtTime = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
};

const ellipsis: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

/**
 * Una línea de log. Todo el texto llega de aplicativos de terceros: se pinta
 * siempre como texto de React (nunca como HTML) y las excepciones, en `<pre>`.
 */
function LogLineRow({ line, clienteNombre }: { line: LogRowData; clienteNombre?: string | null }) {
  const [open, setOpen] = useState(false);
  const st = LEVEL_STYLES[line.nivel] ?? LEVEL_STYLES.INFO;
  const props = line.propiedades ? Object.entries(line.propiedades) : [];

  return (
    <div style={{ borderBottom: '1px solid var(--k-surface-2)', fontSize: 12 }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        style={{
          display: 'flex', gap: 10, alignItems: 'baseline', width: '100%', textAlign: 'left',
          padding: '4px 8px', background: open ? '#f6f8f8' : 'transparent', border: 0, cursor: 'pointer',
          fontFamily: 'inherit', fontSize: 'inherit',
        }}
      >
        <span style={{ fontFamily: 'monospace', color: 'var(--k-muted)', flex: 'none' }}>{fmtTime(line.ts)}</span>
        <span
          style={{
            flex: 'none', width: 52, textAlign: 'center', borderRadius: 4, padding: '1px 0',
            fontSize: 10, fontWeight: 700, background: st.bg, color: st.fg,
          }}
        >
          {line.nivel}
        </span>
        <span style={{ flex: 'none', maxWidth: 260, color: 'var(--k-ink-2)', ...ellipsis }}>
          {[clienteNombre, line.aplicativo, line.servidor].filter(Boolean).join(' · ')}
        </span>
        <span style={{ flex: 'none', maxWidth: 220, color: 'var(--k-muted)', ...ellipsis }}>{line.logger}</span>
        <span style={{ flex: 1, minWidth: 0, fontFamily: 'monospace', ...ellipsis }}>{line.mensaje}</span>
      </button>
      {open && (
        <div style={{ padding: '6px 12px 10px 24px', background: '#f6f8f8', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ color: 'var(--k-muted)' }}>Hilo: {line.hilo ?? '—'}</div>
          {line.horaOriginal && (
            <div style={{ color: '#a35c00' }}>
              Hora que mandó el servidor: {line.horaOriginal} (su reloj iba desfasado; la línea se guardó a la hora de llegada).
            </div>
          )}
          <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 12 }}>{line.mensaje}</pre>
          {line.excepcion && (
            <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 11, color: '#b3261e', maxHeight: 360, overflow: 'auto' }}>
              {line.excepcion}
            </pre>
          )}
          {props.length > 0 && (
            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '2px 12px' }}>
              {props.map(([k, v]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <dt style={{ color: 'var(--k-muted)' }}>{k}</dt>
                  <dd style={{ margin: 0, wordBreak: 'break-word' }}>{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </div>
  );
}

export default memo(LogLineRow);
