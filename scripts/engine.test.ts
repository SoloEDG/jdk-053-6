// 针对真实 src/core/engine.ts 源码的端到端测试（esbuild 转译后在 Node 运行）。
import {
  confidenceFloor, evaluatePixel, evaluateRegion, compareRegions, effectiveFlat,
} from '../src/core/engine.ts';
import type { BandData, Frame, Project, Region } from '../src/core/types.ts';

const W = 200, H = 160;
const errors = { gainError: 14, readError: 2 };
let idc = 0;
const nid = () => `f${idc++}`;

function frame(name, level, overrides = {}) {
  const gray = new Uint16Array(W * H);
  gray.fill(level); // Uint16Array 仅对写入值取整；level 为整数时无损
  for (const [i, v] of Object.entries(overrides)) gray[Number(i)] = v as number;
  return { id: nid(), name, width: W, height: H, gray, thumbnail: '' } as Frame;
}

// 浮点码值帧（测试用，普通数组保持 double 精度，绕过 Uint16 量化以隔离区间传播逻辑）
function fframe(name, level) {
  const gray = new Array(W * H).fill(level);
  return { id: nid(), name, width: W, height: H, gray, thumbnail: '' } as unknown as Frame;
}

// t=0.44 试片：s = d + t(f-d)，用精确浮点码值构造，避免量化噪声干扰断言
const D = 12, Fv = 208;
const spec = (t) => fframe('s', D + t * (Fv - D));
const dark = fframe('dark', D);
const flat = fframe('flat', Fv);
const flatB = fframe('flatB', Fv - 4);

const band: BandData = {
  id: 'b', label: '550', flat, dark, flatBIndependent: flatB,
  specimens: { A: spec(0.44), B: spec(0.40) }, errors,
};
// 选区尺寸与演示默认一致（N 较大，读数项充分收敛，增益项主导）
const regionA: Region = { id: 'rA', mineral: 'A', bounds: { x: 4, y: 4, width: 90, height: 70 } };
const regionB: Region = { id: 'rB', mineral: 'B', bounds: { x: 100, y: 4, width: 90, height: 70 } };

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name, extra); }
};

console.log('1) 像素级评估');
const px = evaluatePixel(band.specimens.A.gray[0], dark.gray[0], flat.gray[0], errors);
check('名义透射率 ≈ 0.44', Math.abs(px.t - 0.44) < 1e-6, `t=${px.t}`);
check('有效像素', px.valid === true);
const dead = evaluatePixel(D + 1, D, D + 2, errors);
check('近暗场像素判缺证', dead.valid === false && Number.isNaN(dead.t));
check('置信阈值 = g+2r = 18', confidenceFloor(errors) === 18);

console.log('2) 区域统计（读数项按 √N 收敛，增益项不收敛）');
const sA = evaluateRegion(regionA, band, 'shared');
const sB = evaluateRegion(regionB, band, 'shared');
check('A 均值 ≈ 0.44', Math.abs(sA.meanT - 0.44) < 1e-6);
check('A 区间包含 0.44', sA.interval.low <= 0.44 && sA.interval.high >= 0.44);
check('单独区间重叠', sA.interval.low < sB.interval.high && sB.interval.low < sA.interval.high);
check('增益半宽 > 读数半宽（增益主导）', sA.gainHalf > sA.readHalf);
check('回查中心像素存在', sA.centerPixel !== null && sA.centerPixel.valid);
check('参考片名称回查', sA.referenceName === 'flat');

console.log('3) 共享空场：同一次增益误差，差值中相消');
const shared = compareRegions(regionA, regionB, band, 'shared');
check('Δ ≈ 0.04', Math.abs(shared.delta - 0.04) < 1e-6);
check('差值区间不跨 0 → 判定 A 更高', shared.deltaInterval.low > 0 && shared.verdict === 'A_higher',
  JSON.stringify(shared.deltaInterval));
check('sharedFlat 标记为 true', shared.sharedFlat === true);

console.log('4) 独立空场：两次增益误差叠加，区间变宽且跨 0');
const indep = compareRegions(regionA, regionB, band, 'independent');
check('参考片 B 切换为独立空场', indep.b.referenceName === 'flatB');
check('独立区间宽于共享区间',
  (indep.deltaInterval.high - indep.deltaInterval.low) > (shared.deltaInterval.high - shared.deltaInterval.low));
check('独立差值区间跨 0 → 不可判定', indep.verdict === 'indeterminate'
  && indep.deltaInterval.low < 0 && indep.deltaInterval.high > 0);

console.log('5) 空场选择联动');
check('共享模式 A/B 都用主空场', effectiveFlat(band, 'shared', 'A') === flat && effectiveFlat(band, 'shared', 'B') === flat);
check('独立模式 B 用独立空场', effectiveFlat(band, 'independent', 'B') === flatB);
check('独立模式 A 仍用主空场', effectiveFlat(band, 'independent', 'A') === flat);

console.log('6) 全缺证区域优雅降级');
const deadBand: BandData = { ...band, flat: frame('deadflat', D + 2) };
const sDead = evaluateRegion(regionA, deadBand, 'shared');
check('无有效像素 → feasible=false', sDead.interval.feasible === false && sDead.validPixels === 0);
const cmpDead = compareRegions(regionA, regionB, deadBand, 'shared');
check('缺证比较 → indeterminate', cmpDead.verdict === 'indeterminate');

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
