import { ArrowDown, ArrowUp, HelpCircle, Link2, Unlink } from 'lucide-react';
import type { Comparison } from '../../core/types';
import { formatPercent, formatT } from '../../core/engine';

function IntervalLine({ low, high, feasible }: { low: number; high: number; feasible: boolean }) {
  if (!feasible) return <span className="no-evidence">缺证（无有效像素）</span>;
  return <span className="mono">[{formatT(low)}, {formatT(high)}]</span>;
}

export function ComparisonReport({ comparisons }: { comparisons: Comparison[] }) {
  return (
    <section className="panel report-panel">
      <h2>逐波段差值与同时可行区间</h2>
      <div className="report-table">
        <div className="report-row report-head">
          <span>波段</span><span>t̄ A</span><span>t̄ B</span><span>Δ = A − B</span><span>差值区间</span><span>判定</span>
        </div>
        {comparisons.map(cmp => (
          <div className="report-row" key={cmp.bandId}>
            <span className="band-cell">{cmp.bandLabel}</span>
            <span className="mono">{formatT(cmp.a.meanT)}</span>
            <span className="mono">{formatT(cmp.b.meanT)}</span>
            <span className={`mono delta ${cmp.delta > 0 ? 'pos' : 'neg'}`}>{formatT(cmp.delta)}</span>
            <span><IntervalLine {...cmp.deltaInterval} /></span>
            <span className="verdict-cell">
              <VerdictBadge cmp={cmp} />
            </span>
          </div>
        ))}
      </div>
      <div className="correlation-note">
        {comparisons.every(c => c.sharedFlat) ? (
          <p className="note shared"><Link2 size={14} /> 共享同一张空场：同一次增益误差同时作用于 A、B，在差值中相消，区间仅含读数项。</p>
        ) : (
          <p className="note independent"><Unlink size={14} /> 使用独立空场：两次增益误差各自实现，差值区间并入两个增益项，可能由可判定变为不可判定。</p>
        )}
      </div>
      <div className="coverage-grid">
        {comparisons.map(cmp => (
          <div className="coverage-card" key={cmp.bandId}>
            <strong>{cmp.bandLabel}</strong>
            <span>A 有效像素 {cmp.a.validPixels}/{cmp.a.totalPixels}（{formatPercent(cmp.a.validPixels / cmp.a.totalPixels, 1)}）</span>
            <span>B 有效像素 {cmp.b.validPixels}/{cmp.b.totalPixels}（{formatPercent(cmp.b.validPixels / cmp.b.totalPixels, 1)}）</span>
            <span className="dim">参考：{cmp.a.referenceName} / {cmp.b.referenceName}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function VerdictBadge({ cmp }: { cmp: Comparison }) {
  if (cmp.verdict === 'indeterminate') {
    return <span className="badge indeterminate"><HelpCircle size={13} /> 不可判定</span>;
  }
  const higher = cmp.verdict === 'A_higher' ? 'A' : 'B';
  return (
    <span className={`badge ${cmp.verdict === 'A_higher' ? 'a-high' : 'b-high'}`}>
      {cmp.verdict === 'A_higher' ? <ArrowUp size={13} /> : <ArrowDown size={13} />} {higher} 更高
    </span>
  );
}
