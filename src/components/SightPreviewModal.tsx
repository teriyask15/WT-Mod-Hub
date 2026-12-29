import React, { useEffect, useRef, useState } from 'react';
import { Lightbulb, X } from 'lucide-react';
import type { ParsedSightData } from '../../electron/core/types.ts';

interface SightPreviewModalProps {
  sight: ParsedSightData | null;
  onClose: () => void;
}

export const SightPreviewModal: React.FC<SightPreviewModalProps> = ({ sight, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [illuminated, setIlluminated] = useState(false);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sight) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;

    // Background (olive-gray daylight or dark night gunnery optics)
    ctx.fillStyle = illuminated ? '#0d1112' : '#7b8378';
    ctx.fillRect(0, 0, w, h);

    // Subtle circular optic vignette
    const grad = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.28, cx, cy, Math.min(w, h) * 0.56);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, illuminated ? 'rgba(0,0,0,0.85)' : 'rgba(10,14,10,0.68)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const col = illuminated ? sight.crosshairLightColor : sight.crosshairColor;
    const strokeCol = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${Math.max(0.4, (col[3] ?? 255) / 255)})`;

    const milScale = 6.5 * zoom;
    const relScale = (Math.min(w, h) / 2) * zoom;

    const toPx = (x: number, y: number, thousandth: boolean) => {
      if (thousandth) {
        return [cx + x * milScale, cy + y * milScale];
      }
      return [cx + x * relScale, cy + y * relScale];
    };

    ctx.strokeStyle = strokeCol;
    ctx.fillStyle = strokeCol;
    ctx.lineWidth = illuminated ? 1.5 : 1.3;

    // Basic center reference crosshair if file has no custom lines
    if (sight.lines.length === 0) {
      ctx.beginPath();
      ctx.moveTo(cx - 120, cy);
      ctx.lineTo(cx - 10, cy);
      ctx.moveTo(cx + 10, cy);
      ctx.lineTo(cx + 120, cy);
      ctx.moveTo(cx, cy - 80);
      ctx.lineTo(cx, cy - 10);
      ctx.moveTo(cx, cy + 10);
      ctx.lineTo(cx, cy + 120);
      ctx.stroke();
    }

    // Draw parsed lines
    for (const l of sight.lines) {
      const [x1, y1] = toPx(l.x1, l.y1, l.thousandth);
      const [x2, y2] = toPx(l.x2, l.y2, l.thousandth);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Draw parsed circles
    for (const c of sight.circles) {
      const [px, py] = toPx(c.x, c.y, c.thousandth);
      const r = c.thousandth ? (c.diameter / 2) * milScale : (c.diameter / 2) * relScale;
      if (r > 0.5 && r < w) {
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Draw parsed texts
    ctx.font = `${Math.max(10, Math.round(11 * zoom))}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const txt of sight.texts) {
      const [px, py] = toPx(txt.x, txt.y, true);
      ctx.fillText(txt.text, px, py);
    }

    // Draw distance ticks preview on right
    if (sight.distances.length > 0) {
      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      sight.distances.slice(0, 10).forEach((d, idx) => {
        const y = cy + 20 + idx * 14 * zoom;
        if (y < h - 14) {
          ctx.beginPath();
          ctx.moveTo(cx + 12, y);
          ctx.lineTo(cx + 26, y);
          ctx.stroke();
          if (d.label) {
            ctx.fillText(String(d.label), cx + 30, y);
          }
        }
      });
    }

    // Center dot
    ctx.beginPath();
    ctx.arc(cx, cy, 2, 0, Math.PI * 2);
    ctx.fill();
  }, [sight, illuminated, zoom]);

  if (!sight) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        className="border rounded-2xl w-full max-w-2xl p-5 shadow-2xl animate-modal"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-bold">Предпросмотр прицела</h3>
            <p className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
              {sight.fileName} · линий: {sight.lines.length} · кругов: {sight.circles.length} · меток: {sight.distances.length}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-100 pressable"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl overflow-hidden border" style={{ borderColor: 'var(--border-subtle)' }}>
          <canvas ref={canvasRef} width={640} height={420} className="w-full h-auto block" />
        </div>

        <div className="flex items-center justify-between gap-4 mt-4">
          <button
            onClick={() => setIlluminated((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold pressable ${
              illuminated
                ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                : 'bg-white/5 border-white/10 text-zinc-300'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5" />
            {illuminated ? 'Подсветка: Вкл' : 'Подсветка: Выкл'}
          </button>

          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <span>Масштаб</span>
            <input
              type="range"
              min="0.6"
              max="2.2"
              step="0.1"
              value={zoom}
              onChange={(e) => setZoom(Number.parseFloat(e.target.value))}
              className="w-32 accent-amber-500"
            />
            <span className="font-mono tabular-nums w-9 text-right">{zoom.toFixed(1)}×</span>
          </div>
        </div>
      </div>
    </div>
  );
};
