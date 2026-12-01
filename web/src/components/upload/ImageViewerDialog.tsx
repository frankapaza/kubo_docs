import { useEffect, useRef, useState } from 'react';

import { isPreviewableImage } from './attachment-screening';

export interface ViewableImage {
  id: number;
  filename: string;
  mimeType: string;
}

interface ImageViewerDialogProps {
  /** Solo las imágenes de la lista (ver `isPreviewableImage`); las flechas recorren estas. */
  images: ViewableImage[];
  /** La que se muestra; `null` = cerrado. */
  index: number | null;
  onIndexChange: (index: number | null) => void;
  /** Trae los bytes con la sesión de quien mira (panel o portal). */
  fetchBlob: (image: ViewableImage) => Promise<Blob>;
  onDownload: (image: ViewableImage) => void;
}

/**
 * Ver una imagen adjunta sin descargarla, en una ventana sobre la página.
 *
 * Igual que `AttachmentImage`: los bytes se piden por JavaScript (el endpoint
 * exige el token y un `<img src>` directo no lo manda) y la URL `blob:` se usa
 * **solo** como `src` del `<img>`: nunca se navega a ella. El tipo del Blob es
 * el que publicó el backend y solo si está en la lista blanca de imágenes.
 */
export function ImageViewerDialog({ images, index, onIndexChange, fetchBlob, onDownload }: ImageViewerDialogProps) {
  const current = index === null ? null : images[index] ?? null;
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  // En una ref: si el padre pasa una función nueva en cada render, el efecto no se relanza en bucle.
  const fetchRef = useRef(fetchBlob);
  fetchRef.current = fetchBlob;

  useEffect(() => {
    if (!current || !isPreviewableImage(current.mimeType)) return;
    let cancelled = false;
    let created: string | null = null;
    setUrl(null);
    setError(false);
    fetchRef
      .current(current)
      .then((blob) => {
        const u = URL.createObjectURL(new Blob([blob], { type: current.mimeType }));
        if (cancelled) {
          URL.revokeObjectURL(u);
          return;
        }
        created = u;
        setUrl(u);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [current?.id, current?.mimeType]); // eslint-disable-line react-hooks/exhaustive-deps

  const count = images.length;
  const go = (delta: number) => {
    if (index === null || count < 2) return;
    onIndexChange((index + delta + count) % count);
  };

  useEffect(() => {
    if (index === null) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onIndexChange(null);
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!current) return null;

  const arrow =
    'absolute top-1/2 -translate-y-1/2 rounded-full bg-white/90 px-3 py-2 text-lg font-semibold text-slate-700 shadow hover:bg-white';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-900/85 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Imagen: ${current.filename}`}
      onClick={(e) => e.target === e.currentTarget && onIndexChange(null)}
    >
      <div className="mb-3 flex items-center gap-2 text-sm text-white">
        <span className="min-w-0 flex-1 truncate font-medium" title={current.filename}>
          {current.filename}
          {count > 1 && <span className="ml-2 text-xs text-slate-300">{(index ?? 0) + 1} de {count}</span>}
        </span>
        <button
          type="button"
          onClick={() => onDownload(current)}
          className="rounded-md bg-white/15 px-3 py-1.5 text-xs font-semibold hover:bg-white/25"
        >
          Descargar
        </button>
        <button
          ref={closeRef}
          type="button"
          onClick={() => onIndexChange(null)}
          className="rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
        >
          Cerrar
        </button>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center"
        onClick={(e) => e.target === e.currentTarget && onIndexChange(null)}
      >
        {error && <p className="rounded-md bg-white px-4 py-3 text-sm text-red-600">No se pudo cargar la imagen. Pruebe con «Descargar».</p>}
        {!error && !url && <p className="text-sm text-slate-200" role="status">Cargando…</p>}
        {!error && url && <img src={url} alt={current.filename} className="max-h-full max-w-full rounded-md bg-white object-contain shadow-lg" />}

        {count > 1 && (
          <>
            <button type="button" aria-label="Imagen anterior" onClick={() => go(-1)} className={`${arrow} left-1 sm:left-3`}>
              ‹
            </button>
            <button type="button" aria-label="Imagen siguiente" onClick={() => go(1)} className={`${arrow} right-1 sm:right-3`}>
              ›
            </button>
          </>
        )}
      </div>
      <p className="mt-2 text-center text-xs text-slate-300">Esc para cerrar{count > 1 ? ' · flechas ← → para pasar de imagen' : ''}</p>
    </div>
  );
}
