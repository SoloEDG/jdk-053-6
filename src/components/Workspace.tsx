import { useMemo, useReducer, useState } from 'react';
import { Download, FlaskConical, Layers, Link2, Unlink } from 'lucide-react';
import type { FlatMode, Frame, MineralId, Point, Rect } from '../core/types';
import { projectReducer } from '../core/reducer';
import { buildDemoProject } from '../demo/synthetic';
import { evaluateProject, effectiveFlat } from '../core/engine';
import { useBandMaps } from '../core/useBandMaps';
import { HeatmapViewport } from './viewport/HeatmapViewport';
import { AcquisitionPanel, type Role } from './panels/AcquisitionPanel';
import { RegionProbePanel } from './panels/RegionProbePanel';
import { ComparisonReport } from './report/ComparisonReport';
import { comparisonToCsv, downloadBlob, exportHeatmapPng } from '../export/exportReport';

export function Workspace() {
  const [project, dispatch] = useReducer(projectReducer, undefined, buildDemoProject);
  const [mineral, setMineral] = useState<MineralId>('A');
  const [editing, setEditing] = useState(false);
  const [probe, setProbe] = useState<Point>();

  const band = project.bands.find(b => b.id === project.activeBandId) ?? project.bands[0];
  const maps = useBandMaps(band, project.flatMode);
  const activeMap = maps?.maps[mineral];
  const comparisons = useMemo(() => evaluateProject(project), [project]);

  const probePixel = probe && activeMap ? activeMap.pixels[probe.y * band.specimens[mineral].width + probe.x] : undefined;
  const frameSize = { width: band.flat.width, height: band.flat.height };

  function addRegion(bounds: Rect) {
    dispatch({ type: 'addRegion', region: { id: crypto.randomUUID(), mineral, bounds } });
    setEditing(false);
  }
  function replaceFrame(bandId: string, role: Role, frame: Frame) {
    setProbe(undefined);
    dispatch({ type: 'replaceFrame', bandId, role, frame });
  }
  async function downloadHeatmap() {
    if (!activeMap) return;
    const blob = await exportHeatmapPng(
      activeMap.pixels, frameSize,
      `${band.label} 矿物${mineral} 透射率（${project.flatMode === 'shared' ? '共享空场' : '独立空场'}；斜纹=缺证）`,
    );
    downloadBlob(blob, `transmittance-${band.id}-${mineral}-${project.flatMode}.png`);
  }
  function downloadCsv() {
    const blob = new Blob([comparisonToCsv(comparisons)], { type: 'text/csv;charset=utf-8' });
    downloadBlob(blob, `transmittance-comparison-${project.flatMode}.csv`);
  }

  return (
    <div className="workspace">
      <header className="masthead">
        <div className="brand">
          <span className="brand-symbol"><FlaskConical size={22} strokeWidth={1.7} /></span>
          <div><h1>透射率测绘台</h1><p>矿物薄片 · 同曝光线性试片 / 暗场 / 空场区间分析</p></div>
        </div>
        <div className="header-actions">
          <button type="button" className="ghost-button" onClick={downloadCsv}><Download size={14} /> 导出 CSV</button>
          <button type="button" className="primary-button" onClick={downloadHeatmap}><Download size={14} /> 导出热力图 PNG</button>
        </div>
      </header>

      <div className="band-bar">
        <span className="bar-label">波段</span>
        <div className="segmented">
          {project.bands.map(b => (
            <button key={b.id} type="button" aria-pressed={b.id === band.id}
              onClick={() => { dispatch({ type: 'selectBand', bandId: b.id }); setProbe(undefined); }}>
              {b.label}
            </button>
          ))}
        </div>
        <span className="bar-label">空场相关性</span>
        <div className="segmented">
          <button type="button" aria-pressed={project.flatMode === 'shared'}
            onClick={() => dispatch({ type: 'setFlatMode', mode: 'shared' as FlatMode })}>
            <Link2 size={14} /> 共享空场
          </button>
          <button type="button" aria-pressed={project.flatMode === 'independent'}
            onClick={() => dispatch({ type: 'setFlatMode', mode: 'independent' as FlatMode })}>
            <Unlink size={14} /> 独立空场
          </button>
        </div>
      </div>

      <main className="work-grid">
        <div className="column left">
          <AcquisitionPanel band={band} flatMode={project.flatMode} errors={band.errors}
            onReplace={replaceFrame}
            onErrors={(bandId, errors) => dispatch({ type: 'setErrors', bandId, errors })} />
        </div>

        <div className="column center">
          <section className="panel viewport-panel">
            <div className="viewport-head">
              <div className="segmented">
                <button type="button" aria-pressed={mineral === 'A'} onClick={() => { setMineral('A'); setProbe(undefined); }}>矿物 A</button>
                <button type="button" aria-pressed={mineral === 'B'} onClick={() => { setMineral('B'); setProbe(undefined); }}>矿物 B</button>
              </div>
              <div className="viewport-tools">
                <span className="legend"><i className="swatch invalid" /> 斜纹=缺证</span>
                <span className="legend"><i className="swatch low" /> 深色=低透射（有效）</span>
                <button type="button" className={editing ? 'primary-button' : 'ghost-button'}
                  onClick={() => setEditing(v => !v)}>
                  <Layers size={14} /> {editing ? '完成框选' : '框选区域'}
                </button>
              </div>
            </div>
            <HeatmapViewport size={frameSize} mineral={mineral} pixels={activeMap?.pixels}
              regions={project.regions} editing={editing} onAddRegion={addRegion}
              onProbe={setProbe} probe={probe} />
            <div className="map-footer">
              <span>参考片：{effectiveFlat(band, project.flatMode, mineral).name}</span>
              <span className="mono dim">覆盖率 {activeMap ? (activeMap.coverage * 100).toFixed(1) : '—'}%</span>
            </div>
          </section>
          <ComparisonReport comparisons={comparisons} />
        </div>

        <div className="column right">
          <RegionProbePanel band={band} mode={project.flatMode} regions={project.regions}
            probe={probe} probePixel={probePixel}
            onRemove={id => dispatch({ type: 'removeRegion', regionId: id })} />
        </div>
      </main>
    </div>
  );
}
