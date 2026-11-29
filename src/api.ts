/** Cliente HTTP de `/api/v1/dev/*` en Kubo DevDocs, autenticado con la clave `kdev_`. */
import type { EntregableView, ExpedienteView } from './expediente.js';

export interface ContextoView {
  cliente: string;
  sistema: string;
  repositorio: string;
  usuario: string;
}

export interface PendienteView {
  tipo: 'TICKET' | 'REQUERIMIENTO';
  codigo: string;
  titulo: string;
  estado: string;
  prioridad: string;
  asignado: string | null;
  esMio: boolean;
  vence: string | null;
}

export interface PendientesView {
  cliente: string;
  sistema: string;
  total: number;
  items: PendienteView[];
}

export interface ItemView {
  tipo: 'TICKET' | 'REQUERIMIENTO';
  codigo: string;
  titulo: string;
  estado: string;
  prioridad: string;
  esMio: boolean;
  descripcion: string | null;
  criteriosAceptacion: string[];
  vence: string | null;
  conversacion: Array<{ fecha: string; autor: 'EQUIPO' | 'CLIENTE'; visibilidad: 'PUBLICA' | 'INTERNA'; texto: string }>;
  /** `id` y `tipo` los manda DevDocs desde que existe `ver_adjunto`. */
  adjuntos: Array<{ id?: number; nombre: string; tipo?: string; tamanoBytes: number; documento?: string; estado?: string }>;
  codigoVinculado: Array<{ tipo: 'BRANCH' | 'COMMIT' | 'PR'; ref: string; titulo: string | null; url: string | null; estado: string | null }>;
  modulo?: string | null;
  pantalla?: string | null;
  tipoSolicitud?: string | null;
  textoOriginal?: string;
}

export interface AdjuntoView {
  id: number;
  nombre: string;
  tipo: string;
  tamanoBytes: number;
  base64: string;
  /** Solo en un Word de un requerimiento: su texto, ya extraído por DevDocs. */
  texto?: string;
}

export type LinkKind = 'BRANCH' | 'COMMIT' | 'PR';

/** Un error que el MCP devuelve tal cual al modelo: ya viene redactado para él. */
export class DevDocsError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'DevDocsError';
  }
}

const TIMEOUT_MS = 20_000;

export class DevDocsApi {
  private readonly base: string;

  constructor(
    baseUrl: string,
    private readonly key: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    if (!key) throw new Error('Falta DEVDOCS_DEV_KEY: genera una clave en DevDocs → Mis claves de desarrollo.');
    if (!baseUrl) throw new Error('Falta DEVDOCS_URL (por ejemplo https://docs.kuboti.com).');
    this.base = baseUrl.replace(/\/+$/, '') + '/api/v1/dev';
  }

  contexto(): Promise<ContextoView> {
    return this.call('GET', '/contexto');
  }

  pendientes(): Promise<PendientesView> {
    return this.call('GET', '/pendientes');
  }

  item(codigo: string): Promise<ItemView> {
    return this.call('GET', `/items/${encodeURIComponent(codigo)}`);
  }

  adjunto(codigo: string, id: number): Promise<AdjuntoView> {
    return this.call('GET', `/items/${encodeURIComponent(codigo)}/adjuntos/${encodeURIComponent(String(id))}`);
  }

  nota(codigo: string, texto: string): Promise<{ ok: true }> {
    return this.call('POST', `/items/${encodeURIComponent(codigo)}/nota`, { texto });
  }

  estado(codigo: string, estado: string, motivo?: string): Promise<{ codigo: string; estado: string }> {
    return this.call('POST', `/items/${encodeURIComponent(codigo)}/estado`, motivo ? { estado, motivo } : { estado });
  }

  /** A quién se asignaría «q» (correo o nombre), para enseñarlo en la confirmación. */
  persona(q: string): Promise<{ ok: true; nombre: string; correo: string } | { ok: false; motivo: string }> {
    return this.call('GET', `/personas?q=${encodeURIComponent(q)}`);
  }

  asignar(codigo: string, persona: string): Promise<{ codigo: string; estado: string; asignadoA: string }> {
    return this.call('POST', `/items/${encodeURIComponent(codigo)}/asignar`, { persona });
  }

  responder(codigo: string, texto: string): Promise<{ ok: true; codigo: string }> {
    return this.call('POST', `/items/${encodeURIComponent(codigo)}/responder`, { texto });
  }

  tomar(codigo: string): Promise<{ codigo: string; estado: string; aviso?: string }> {
    return this.call('POST', `/items/${encodeURIComponent(codigo)}/tomar`, {});
  }

  resolver(
    codigo: string,
    e: { solucion: string; causaRaiz: string; accionCorrectiva: string },
  ): Promise<{ codigo: string; estado: string }> {
    return this.call('POST', `/items/${encodeURIComponent(codigo)}/resolver`, e);
  }

  entregar(
    codigo: string,
    e: { solucion: string; comoProbar: string; manual: string },
  ): Promise<{ codigo: string; estado: string; manualId: number }> {
    return this.call('POST', `/items/${encodeURIComponent(codigo)}/entregar`, e);
  }

  borrador(codigo: string, texto: string): Promise<{ ok: true }> {
    return this.call('POST', `/items/${encodeURIComponent(codigo)}/borrador`, { texto });
  }

  /** Expediente del proyecto vinculado al repo. */
  expediente(): Promise<ExpedienteView> {
    return this.call('GET', '/expediente');
  }

  entregable(id: number): Promise<EntregableView> {
    return this.call('GET', `/expediente/${encodeURIComponent(String(id))}`);
  }

  /** Guarda un borrador: solo las secciones enviadas cambian. */
  guardarEntregable(id: number, body: { secciones: Array<{ key: string; body: string }>; baseVersion: string; nota?: string }): Promise<EntregableView> {
    return this.call('PUT', `/expediente/${encodeURIComponent(String(id))}`, body);
  }

  /** Multipart (campo «file»): el servidor la valida después de comprobar la clave. */
  imagenEntregable(id: number, img: { seccion: string; leyenda?: string; bytes: Buffer; mime: string; nombre: string }): Promise<{ id: number }> {
    const form = new FormData();
    form.append('seccion', img.seccion);
    if (img.leyenda) form.append('leyenda', img.leyenda);
    form.append('file', new Blob([new Uint8Array(img.bytes)], { type: img.mime }), img.nombre);
    return this.call('POST', `/expediente/${encodeURIComponent(String(id))}/imagenes`, form);
  }

  vincular(codigo: string, v: { kind: LinkKind; ref: string; title?: string; url?: string }): Promise<{ ok: true }> {
    return this.call('POST', `/items/${encodeURIComponent(codigo)}/vinculos`, v);
  }

  private async call<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchImpl(this.base + path, {
        method,
        headers: {
          'X-Kubo-Dev-Key': this.key,
          Accept: 'application/json',
          ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      throw new DevDocsError(`No se pudo conectar con DevDocs (${this.base}): ${(e as Error).message}`, 0);
    }

    const text = await res.text();
    let data: unknown = undefined;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      data = text;
    }
    if (res.ok) return data as T;

    const serverMsg = (data as { message?: unknown } | undefined)?.message;
    const msg = Array.isArray(serverMsg) ? serverMsg.join('; ') : typeof serverMsg === 'string' ? serverMsg : '';
    switch (res.status) {
      case 401:
        throw new DevDocsError('Clave inválida o revocada: genera otra en DevDocs → Mis claves de desarrollo y vuelve a ejecutar `claude mcp add`.', 401);
      case 404:
        if (path.startsWith('/expediente')) throw new DevDocsError(msg || 'Ese entregable no existe en el proyecto.', 404);
        throw new DevDocsError('Ese código no existe en este cliente/sistema (o no tiene sistema asignado).', 404);
      case 429:
        throw new DevDocsError(`Demasiadas peticiones seguidas. ${msg}`.trim(), 429);
      default:
        throw new DevDocsError(msg || `DevDocs respondió ${res.status}.`, res.status);
    }
  }
}
