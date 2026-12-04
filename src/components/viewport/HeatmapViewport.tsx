import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import type { MineralId, PixelResult, Point, Rect, Region, Size } from '../../core/types';
import { heatmapImageData, INVALID_HATCH } from '../../core/colormap';
import { clampPixel, fitInside, rectangleBetween } from '../../shared/geometry';

type Props = {
  size: Size;
  mineral: MineralId;
  pixels: PixelResult[] | undefined;
  regions: Region[];
  editing: boolean;
  onAddRegion: (bounds: Rect) => void;
  onProbe: (point: Point) => void;
  probe: Point | undefined;
};

const MINERAL_TINT: Record<MineralId, string> = { A: '#7cc4ff', B: '#ff9d7c' };

export function HeatmapViewport({ size, mineral, pixels, regions, editing, onAddRegion, onProbe, probe }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<Size>({ width: 720, height: 520 });
  const [draft, setDraft] = useState<{ pointer: number; first: Point; last: Point }>();

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setViewport({
      width: Math.max(220, entry.contentRect.width - 32),
      height: Math.max(220, entry.contentRect.height - 32),
    }));
    if (surfaceRef.current) observer.observe(surfaceRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !pixels) return;
    const ctx = canvas.getContext('2d')!;
    ctx.putImageData(heatmapImageData(pixels, size.width, size.height), 0, 0);
    // 仅在缺证像素上叠加橙色斜纹，低透射有效像素保持 viridis 深色。
    ctx.save();
    ctx.strokeStyle = INVALID_HATCH;
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    for (let i = 0; i < pixels.length; i += 1) {
      if (pixels[i].valid) continue;
      const x = i % size.width;
      const y = Math.floor(i / size.width);
      ctx.moveTo(x - 0.5, y + 0.5);
      ctx.lineTo(x + 0.5, y - 0.5);
    }
    ctx.stroke();
    ctx.restore();
  }, [pixels, size]);

  const fit = useMemo(() => fitInside(size, viewport), [size, viewport]);
  const mine = regions.filter(r => r.mineral === mineral);

  function toPixel(event: MouseEvent<HTMLDivElement> | PointerEvent<HTMLDivElement>): Point {
    const box = event.currentTarget.getBoundingClientRect();
    return clampPixel({
      x: (event.clientX - box.left) * size.width / box.width,
      y: (event.clientY - box.top) * size.height / box.height,
    }, size);
  }
  const pct = (bounds: Rect) => ({
    left: `${bounds.x / size.width * 100}%`,
    top: `${bounds.y / size.height * 100}%`,
    width: `${bounds.width / size.width * 100}%`,
    height: `${bounds.height / size.height * 100}%`,
  });

  return (
    <div className="viewport-surface" ref={surfaceRef}>
      <div
        className={`map-frame${editing ? ' editing' : ''}`}
        style={{ width: fit.width, height: fit.height }}
        onPointerDown={event => {
          if (!editing || event.button !== 0 || !event.isPrimary) return;
          const first = toPixel(event);
          event.currentTarget.setPointerCapture(event.pointerId);
          setDraft({ pointer: event.pointerId, first, last: first });
        }}
        onPointerMove={event => {
          if (!draft || draft.pointer !== event.pointerId) return;
          setDraft({ ...draft, last: toPixel(event) });
        }}
        onPointerUp={event => {
          if (!draft || draft.pointer !== event.pointerId) return;
          const bounds = rectangleBetween(draft.first, toPixel(event));
          setDraft(undefined);
          if (bounds.width >= 4 && bounds.height >= 4) onAddRegion(bounds);
        }}
        onPointerCancel={() => setDraft(undefined)}
        onPointerLeave={() => undefined}
        onClick={event => { if (!editing) onProbe(toPixel(event)); }}
        role="img"
        aria-label={`矿物 ${mineral} 透射率热力图`}
      >
        <canvas ref={canvasRef} width={size.width} height={size.height} className="map-canvas" />
        {mine.map((region, index) => (
          <div key={region.id} className="region-outline" style={{ ...pct(region.bounds), borderColor: MINERAL_TINT[mineral] }}>
            <span style={{ background: MINERAL_TINT[mineral] }}>{index + 1}</span>
          </div>
        ))}
        {draft && <div className="region-outline draft" style={pct(rectangleBetween(draft.first, draft.last))} />}
        {probe && (
          <div className="probe-marker" style={{
            left: `${probe.x / size.width * 100}%`, top: `${probe.y / size.height * 100}%`,
          }} title={`(${probe.x}, ${probe.y})`} />
        )}
      </div>
    </div>
  );
}
