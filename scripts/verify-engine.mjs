// 独立数值校验（node --experimental-vm 不依赖浏览器 API）：复刻 src/core/engine.ts 的区间传播，
// 验证“共享空场可判定 / 独立空场不可判定 / 单独区间重叠”三个关键命题。
const SQRT2 = Math.SQRT2;

function confidenceFloor(g, r) { return g + 2 * r; }

function evaluatePixel(s, d, f, g, r) {
  const netFlat = f - d;
  const netSpec = s - d;
  if (!(netFlat > confidenceFloor(g, r))) return { t: NaN, half: NaN, valid: false };
  const t = netSpec / netFlat;
  const readTerm = (SQRT2 * r * (1 + t)) / netFlat;
  const gainTerm = (t * g) / netFlat;
  return { t, readTerm, gainTerm, half: readTerm + gainTerm, valid: true };
}

function regionStats(t, F, g, r, N) {
  // 均匀区域：所有像素 t、F 近似相同
  const px = { readTerm: (SQRT2 * r * (1 + t)) / F, gainTerm: (t * g) / F };
  const readHalf = px.readTerm / Math.sqrt(N);
  const gainHalf = px.gainTerm; // 整幅相关，不收敛
  return { t, readHalf, gainHalf, half: readHalf + gainHalf };
}

// ---- 合成数据的实际参数 ----
const g = 14, r = 2;                // 误差预算（码值）
const D = 12, Flevel = 208;
const F = Flevel - D;              // 净参考 ≈ 196
const N = 90 * 70;                 // 默认选区像素数

// 550nm 波段目标
const tA = 0.44, tB = 0.40;
const A = regionStats(tA, F, g, r, N);
const B = regionStats(tB, F, g, r, N);

console.log('F(净参考) =', F, ' 置信阈值 =', confidenceFloor(g, r));
console.log('A 均值 =', A.t.toFixed(4), ' 区间 = [', (A.t-A.half).toFixed(4), ',', (A.t+A.half).toFixed(4), ']');
console.log('B 均值 =', B.t.toFixed(4), ' 区间 = [', (B.t-B.half).toFixed(4), ',', (B.t+B.half).toFixed(4), ']');
const overlap = !(A.t - A.half > B.t + B.half) && !(B.t - B.half > A.t + A.half);
console.log('单独区间重叠?', overlap);

const delta = tA - tB;
// 共享空场：增益相消
const sharedHalf = A.readHalf + B.readHalf;
const shared = { low: delta - sharedHalf, high: delta + sharedHalf };
// 独立空场：增益叠加
const indepHalf = A.readHalf + B.readHalf + A.gainHalf + B.gainHalf;
const indep = { low: delta - indepHalf, high: delta + indepHalf };

console.log('\nΔ = A - B =', delta.toFixed(4));
console.log('共享空场 差值区间 = [', shared.low.toFixed(4), ',', shared.high.toFixed(4), '] →',
  shared.low > 0 ? '可判定 A 更高 ✓' : '不可判定');
console.log('独立空场 差值区间 = [', indep.low.toFixed(4), ',', indep.high.toFixed(4), '] →',
  indep.low > 0 || indep.high < 0 ? '可判定' : '不可判定（跨 0）✓');

// ---- 缺证角落：空场净信号 ----
const deadFlat = (D + 1.5) - D; // ≈ 1.5
console.log('\n死角落净参考 =', deadFlat, ' ≤ 阈值', confidenceFloor(g, r), '→ 缺证?', deadFlat <= confidenceFloor(g, r));

// ---- 断言 ----
const ok = overlap && shared.low > 0 && !(indep.low > 0) && deadFlat <= confidenceFloor(g, r);
console.log('550nm 全部命题成立?', ok);

// ---- 650nm：反向，B 更高 ----
const tA2 = 0.35, tB2 = 0.395;
const A2 = regionStats(tA2, F, g, r, N);
const B2 = regionStats(tB2, F, g, r, N);
const overlap2 = !(A2.t - A2.half > B2.t + B2.half) && !(B2.t - B2.half > A2.t + A2.half);
const delta2 = tA2 - tB2;
const sh2 = A2.readHalf + B2.readHalf;
const ih2 = sh2 + A2.gainHalf + B2.gainHalf;
const shared2 = delta2 + sh2 < 0;           // 区间完全在 0 以下
const indep2 = (delta2 - ih2) < 0 && (delta2 + ih2) > 0;
console.log('\n650nm 单独区间重叠?', overlap2,
  '| 共享可判 B 更高?', shared2, '| 独立不可判?', indep2);

const all = ok && overlap2 && shared2 && indep2;
console.log('\n两波段全部命题成立?', all);
process.exit(all ? 0 : 1);
