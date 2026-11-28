import { useEffect, useRef, useState } from 'react';

type Tool = 'PEN' | 'ARROW' | 'RECT' | 'TEXT';
type Shape =
  | { kind: 'PEN'; color: string; points: { x: number; y: number }[] }
  | { kind: 'ARROW' | 'RECT'; color: string; a: { x: number; y: number }; b: { x: number; y: number } }
  | { kind: 'TEXT'; color: string; at: { x: number; y: number }; text: string };

const COLORS = ['#e11d48', '#facc15', '#053777', '#16a34a'];
const TOOL_LABEL: Record<Tool, string> = { PEN: 'Lápiz', ARROW: 'Flecha', RECT: 'Recuadro', TEXT: 'Texto' };

/**
 * Anotar una foto antes de adjuntarla: lápiz, flecha, recuadro y texto, con el
 * dedo, el mouse o el Apple Pencil. Las anotaciones se dibujan sobre la imagen
 * a su resolución real y se entrega un JPEG.
 */
export default function ImageAnnotator({
  file,
  title = 'Anotar la foto',
  captionLabel = 'Leyenda',
  initialCaption = '',
  onCancel,
  onDone,
}: {
  file: Blob;
  title?: string;
  captionLabel?: string;
  initialCaption?: string;
  onCancel: () => void;
  onDone: (result: { blob: Blob; caption: string; annotated: boolean }) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [tool, setTool] = useState<Tool>('ARROW');
  const [color, setColor] = useState(COLORS[0]);
  const [caption, setCaption] = useState(initialCaption);
  const drawing = useRef<Shape | null>(null);
  const [, force] = useState(0);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Trazo proporcional a la imagen: se ve igual en una foto de 4000 px que en una de 800.
  const unit = img ? Math.max(2, Math.round(Math.max(img.naturalWidth, img.naturalHeight) / 300)) : 3;

  const paint = (ctx: CanvasRenderingContext2D, s: Shape) => {
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = unit;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (s.kind === 'PEN') {
      ctx.beginPath();
      s.points.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
    } else if (s.kind === 'RECT' && 'b' in s) {
      ctx.strokeRect(Math.min(s.a.x, s.b.x), Math.min(s.a.y, s.b.y), Math.abs(s.b.x - s.a.x), Math.abs(s.b.y - s.a.y));
    } else if (s.kind === 'ARROW' && 'b' in s) {
      const ang = Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x);
      const head = unit * 5;
      ctx.beginPath();
      ctx.moveTo(s.a.x, s.a.y);
      ctx.lineTo(s.b.x, s.b.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s.b.x, s.b.y);
      ctx.lineTo(s.b.x - head * Math.cos(ang - 0.45), s.b.y - head * Math.sin(ang - 0.45));
      ctx.lineTo(s.b.x - head * Math.cos(ang + 0.45), s.b.y - head * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    } else if (s.kind === 'TEXT') {
      ctx.font = `bold ${unit * 7}px sans-serif`;
      ctx.lineWidth = unit * 1.6;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(s.text, s.at.x, s.at.y);
      ctx.fillText(s.text, s.at.x, s.at.y);
    }
  };

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !img) return;
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0);
    shapes.forEach((s) => paint(ctx, s));
    if (drawing.current) paint(ctx, drawing.current);
  });

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const c = e.currentTarget;
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const p = point(e);
    if (tool === 'TEXT') {
      const text = window.prompt('Texto de la anotación')?.trim();
      if (text) setShapes((l) => [...l, { kind: 'TEXT', color, at: p, text: text.slice(0, 80) }]);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = tool === 'PEN' ? { kind: 'PEN', color, points: [p] } : { kind: tool, color, a: p, b: p };
    force((n) => n + 1);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drawing.current;
    if (!d) return;
    const p = point(e);
    if (d.kind === 'PEN') d.points.push(p);
    else if (d.kind === 'ARROW' || d.kind === 'RECT') d.b = p;
    force((n) => n + 1);
  };
  const up = () => {
    const d = drawing.current;
    drawing.current = null;
    if (d) setShapes((l) => [...l, d]);
  };

  const finish = (annotated: boolean) => {
    const c = canvasRef.current;
    if (!c || !annotated) {
      onDone({ blob: file, caption: caption.trim(), annotated: false });
      return;
    }
    c.toBlob((b) => onDone({ blob: b ?? file, caption: caption.trim(), annotated: true }), 'image/jpeg', 0.85);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3" role="dialog" aria-modal="true" aria-label={title}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl max-h-[95vh] flex flex-col">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold text-slate-900 mr-auto">{title}</h2>
          {(Object.keys(TOOL_LABEL) as Tool[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTool(t)}
              className={`text-xs px-2.5 py-1.5 rounded-md border ${tool === t ? 'bg-[#053777] text-white border-[#053777]' : 'bg-white border-slate-300'}`}
            >
              {TOOL_LABEL[t]}
            </button>
          ))}
          <span className="flex gap-1 ml-1" role="radiogroup" aria-label="Color">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={c}
                onClick={() => setColor(c)}
                className={`w-6 h-6 rounded-full border-2 ${color === c ? 'border-slate-900' : 'border-white'}`}
                style={{ background: c }}
              />
            ))}
          </span>
          <button type="button" className="text-xs px-2.5 py-1.5 rounded-md border border-slate-300" disabled={!shapes.length} onClick={() => setShapes((l) => l.slice(0, -1))}>
            Deshacer
          </button>
        </div>
        <div className="flex-1 overflow-auto bg-slate-100 p-2 flex items-center justify-center">
          {img ? (
            <canvas
              ref={canvasRef}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              style={{ maxWidth: '100%', maxHeight: '60vh', touchAction: 'none', cursor: 'crosshair' }}
            />
          ) : (
            <div className="text-sm text-slate-500 py-16">Cargando la imagen…</div>
          )}
        </div>
        <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-end gap-2">
          <label className="text-xs text-slate-600 flex flex-col gap-1 flex-1 min-w-[220px]">
            {captionLabel}
            <input className="border border-slate-300 rounded-md px-2 py-1.5 text-sm" maxLength={500} value={caption} onChange={(e) => setCaption(e.target.value)} />
          </label>
          <button type="button" className="text-sm px-3 py-2 rounded-md text-slate-600" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="text-sm px-3 py-2 rounded-md border border-slate-300" onClick={() => finish(false)}>
            Usar sin anotar
          </button>
          <button type="button" className="text-sm px-3 py-2 rounded-md bg-[#053777] text-white disabled:opacity-60" disabled={!img} onClick={() => finish(shapes.length > 0)}>
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}
