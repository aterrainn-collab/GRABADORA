import { useRef, useState } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import type { PolygonPoint } from '../types/recorder';

interface PolygonVertexEditorProps {
  points: PolygonPoint[];
  onChange: (points: PolygonPoint[]) => void;
}

const DEFAULT_PENTAGON: PolygonPoint[] = [
  { x: 0.5, y: 0.05 },
  { x: 0.95, y: 0.38 },
  { x: 0.78, y: 0.93 },
  { x: 0.22, y: 0.93 },
  { x: 0.05, y: 0.38 },
];

export function PolygonVertexEditor({ points, onChange }: PolygonVertexEditorProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);

  const updatePointFromEvent = (idx: number, clientX: number, clientY: number) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(0.02, Math.min(0.98, (clientX - rect.left) / rect.width));
    const y = Math.max(0.02, Math.min(0.98, (clientY - rect.top) / rect.height));
    const next = points.map((p, i) => (i === idx ? { x, y } : p));
    onChange(next);
  };

  const addVertex = () => {
    if (points.length >= 12) return;
    const last = points[points.length - 1];
    const first = points[0];
    const mid = {
      x: Math.max(0.05, Math.min(0.95, (last.x + first.x) / 2)),
      y: Math.max(0.05, Math.min(0.95, (last.y + first.y) / 2)),
    };
    onChange([...points, mid]);
  };

  const removeVertex = (idx: number) => {
    if (points.length <= 3) return;
    onChange(points.filter((_, i) => i !== idx));
  };

  const svgPoints = points.map((p) => `${(p.x * 100).toFixed(1)},${(p.y * 100).toFixed(1)}`).join(' ');

  return (
    <div className="space-y-2.5 pt-1">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Arrastra los vértices (doble clic para quitar)</span>
        <span className="font-mono text-slate-300">{points.length} pts</span>
      </div>

      <div
        ref={padRef}
        className="relative w-full aspect-square max-w-[180px] mx-auto bg-[#0C0E12] border border-white/10 rounded-lg overflow-hidden select-none touch-none"
      >
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" />
          <line x1="0" y1="50" x2="100" y2="50" stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" />
          <polygon
            points={svgPoints}
            fill="rgba(59, 130, 246, 0.2)"
            stroke="#3B82F6"
            strokeWidth="1.5"
          />
        </svg>

        {points.map((pt, idx) => (
          <button
            key={idx}
            type="button"
            title={`Vértice ${idx + 1} (doble clic para eliminar)`}
            onDoubleClick={(e) => {
              e.stopPropagation();
              removeVertex(idx);
            }}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              setDraggingIdx(idx);
            }}
            onPointerMove={(e) => {
              if (draggingIdx !== idx) return;
              updatePointFromEvent(idx, e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              if (draggingIdx === idx) {
                e.currentTarget.releasePointerCapture(e.pointerId);
                setDraggingIdx(null);
              }
            }}
            style={{
              left: `${pt.x * 100}%`,
              top: `${pt.y * 100}%`,
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 transition-transform cursor-grab active:cursor-grabbing ${
              draggingIdx === idx
                ? 'bg-blue-400 border-white scale-125'
                : 'bg-[#F4F5F7] border-blue-500 hover:scale-110'
            }`}
          />
        ))}
      </div>

      <div className="flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={addVertex}
          disabled={points.length >= 12}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.1] disabled:opacity-40 rounded-md transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Añadir vértice
        </button>
        <button
          type="button"
          onClick={() => onChange(DEFAULT_PENTAGON)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 bg-white/[0.04] hover:bg-white/[0.08] rounded-md transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reiniciar
        </button>
      </div>
    </div>
  );
}
