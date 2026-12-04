import { Crosshair, Trash2 } from 'lucide-react';
import type { BandData, FlatMode, PixelResult, Point, Region, RegionStats } from '../../core/types';
import { effectiveFlat, evaluateRegion, formatT } from '../../core/engine';

export function RegionProbePanel({ band, mode, regions, probe, probePixel, onRemove }: {
  band: BandData;
  mode: FlatMode;
  regions: Region[];
  probe: Point | undefined;
  probePixel: PixelResult | undefined;
  onRemove: (regionId: string) => void;
}) {
  const stats = regions.map(region => evaluateRegion(region, band, mode));
  return (
    <section className="panel">
      <h2>选区统计与点查</h2>
      <div className="region-stats">
        {stats.length === 0 && <p className="hint">在热力图上拖框，为 A、B 各圈选一个区域。</p>}
        {stats.map(s => <RegionCard key={s.regionId} stats={s} region={regions.find(r => r.id === s.regionId)!} onRemove={onRemove} />)}
      </div>
      <div className="probe-card">
        <h3><Crosshair size={14} /> 像素回查</h3>
        {!probe && <p className="hint">点击热力图读取单像素。</p>}
        {probe && probePixel && (
          <dl>
            <dt>坐标</dt><dd className="mono">({probe.x}, {probe.y})</dd>
            <dt>试片读数 s</dt><dd className="mono">{probePixel.s}</dd>
            <dt>暗场 d</dt><dd className="mono">{probePixel.d}</dd>
            <dt>参考空场 f</dt><dd className="mono">{probePixel.f}</dd>
            {probePixel.valid ? <>
              <dt>名义透射率</dt><dd className="mono">{formatT(probePixel.t)}</dd>
              <dt>同时可行区间</dt>
              <dd className="mono">[{formatT(Math.max(0, probePixel.t - probePixel.halfWidth))}, {formatT(probePixel.t + probePixel.halfWidth)}]</dd>
            </> : <dt className="no-evidence">缺证：参考净信号不足</dt>}
          </dl>
        )}
      </div>
      <p className="hint">参考片：A → {effectiveFlat(band, mode, 'A').name}；B → {effectiveFlat(band, mode, 'B').name}</p>
    </section>
  );
}

function RegionCard({ stats, region, onRemove }: { stats: RegionStats; region: Region; onRemove: (id: string) => void }) {
  const tint = region.mineral === 'A' ? 'var(--tint-a)' : 'var(--tint-b)';
  return (
    <div className="region-card" style={{ borderLeftColor: tint }}>
      <header>
        <strong>矿物 {region.mineral} 选区</strong>
        <button type="button" className="icon-button" title="删除选区" onClick={() => onRemove(region.id)}><Trash2 size={14} /></button>
      </header>
      <p className="mono dim">{region.bounds.x},{region.bounds.y} · {region.bounds.width}×{region.bounds.height}</p>
      {stats.interval.feasible ? <>
        <p>均值 t̄ = <span className="mono">{formatT(stats.meanT)}</span></p>
        <p>区间 <span className="mono">[{formatT(stats.interval.low)}, {formatT(stats.interval.high)}]</span></p>
        <p className="dim">有效 {stats.validPixels}/{stats.totalPixels} 像素 · 参考 {stats.referenceName}</p>
      </> : <p className="no-evidence">该选区无有效像素（参考净信号不足）</p>}
    </div>
  );
}
