import type {
  BandData, Comparison, ComparisonVerdict, FlatMode, Frame, Interval,
  MineralId, PixelResult, Project, Region, RegionStats,
} from './types';

/** 有效像素阈值：参考净信号必须高于读数误差与增益误差的最坏叠加，否则判为缺证。 */
export function confidenceFloor(errors: { gainError: number; readError: number }) {
  return errors.gainError + 2 * errors.readError;
}

/** 选出某矿块在当前空场模式下实际使用的参考空场。 */
export function effectiveFlat(band: BandData, mode: FlatMode, mineral: MineralId): Frame {
  if (mode === 'independent' && mineral === 'B' && band.flatBIndependent) {
    return band.flatBIndependent;
  }
  return band.flat;
}

export function isSharedFlat(mode: FlatMode): boolean {
  return mode === 'shared';
}

/**
 * 单像素透射率与同时可行区间。
 * 误差模型（码值域）：
 *  - 读数误差 εr 独立作用于 s、d、f 三个读数；
 *  - 增益误差 εg 是参考空场“整幅同一个”的已实现误差，同一空场所有像素、
 *    （共享时）两块矿物完全相关。
 * 区间按最坏情形（线性）传播，保证同时可行。
 */
export function evaluatePixel(
  s: number, d: number, f: number,
  errors: { gainError: number; readError: number },
): PixelResult {
  const netFlat = f - d;
  const netSpec = s - d;
  const floor = confidenceFloor(errors);
  if (!(netFlat > floor)) {
    return { t: NaN, halfWidth: NaN, valid: false, s, d, f };
  }
  const t = netSpec / netFlat;
  // 净信号 S、F 各含两个独立读数 → 读数误差 √2·εr；线性保守相加。
  const readTerm = (Math.SQRT2 * errors.readError * (1 + t)) / netFlat;
  // 增益项：∂t/∂g = -S/F² = -t/F，整幅同一 g，不随像素平均而衰减。
  const gainTerm = (t * errors.gainError) / netFlat;
  const halfWidth = readTerm + gainTerm;
  return { t, halfWidth, valid: true, s, d, f };
}

/** 全幅像素结果，供热图与点查回查使用。 */
export function evaluateFrame(frame: Frame, dark: Frame, flat: Frame, errors: BandData['errors']): PixelResult[] {
  const n = frame.width * frame.height;
  const out: PixelResult[] = new Array(n);
  for (let i = 0; i < n; i += 1) {
    out[i] = evaluatePixel(frame.gray[i], dark.gray[i], flat.gray[i], errors);
  }
  return out;
}

/** 单矿物透射率区间：物理量非负，下界钳到 0。 */
function transmittanceInterval(center: number, halfWidth: number): Interval {
  return { low: Math.max(0, center - halfWidth), high: center + halfWidth, feasible: true };
}

/** 差值区间：Δ 可正可负，不做非负钳制，否则跨零区间会被压成贴零而误判。 */
function differenceInterval(center: number, halfWidth: number): Interval {
  return { low: center - halfWidth, high: center + halfWidth, feasible: true };
}

/**
 * 区域统计。读数误差在像素间独立 → 按 √N 收敛；
 * 增益误差整幅相关 → 不收敛，按像素增益项均值原样保留。
 */
export function evaluateRegion(
  region: Region, band: BandData, mode: FlatMode,
): RegionStats {
  const flat = effectiveFlat(band, mode, region.mineral);
  const specimen = band.specimens[region.mineral];
  const { bounds } = region;
  let sumT = 0;
  let sumRead = 0;
  let sumGain = 0;
  let valid = 0;
  let centerPixel: PixelResult | null = null;
  const center = {
    x: bounds.x + Math.floor(bounds.width / 2),
    y: bounds.y + Math.floor(bounds.height / 2),
  };
  for (let y = bounds.y; y < bounds.y + bounds.height; y += 1) {
    for (let x = bounds.x; x < bounds.x + bounds.width; x += 1) {
      const i = y * specimen.width + x;
      const px = evaluatePixel(specimen.gray[i], band.dark.gray[i], flat.gray[i], band.errors);
      if (!px.valid) continue;
      valid += 1;
      sumT += px.t;
      const netFlat = flat.gray[i] - band.dark.gray[i];
      sumRead += (Math.SQRT2 * band.errors.readError * (1 + px.t)) / netFlat;
      sumGain += (px.t * band.errors.gainError) / netFlat;
      if (x === center.x && y === center.y) centerPixel = px;
    }
  }
  const total = bounds.width * bounds.height;
  if (valid === 0) {
    return {
      regionId: region.id, mineral: region.mineral, bandId: band.id, bounds,
      totalPixels: total, validPixels: 0, meanT: NaN,
      interval: { low: NaN, high: NaN, feasible: false },
      center, centerPixel, referenceName: flat.name, readHalf: NaN, gainHalf: NaN,
    };
  }
  const meanT = sumT / valid;
  const readHalf = sumRead / valid / Math.sqrt(valid);
  const gainHalf = sumGain / valid; // 整幅同一增益实现，不除以 √N
  return {
    regionId: region.id, mineral: region.mineral, bandId: band.id, bounds,
    totalPixels: total, validPixels: valid, meanT,
    interval: transmittanceInterval(meanT, readHalf + gainHalf),
    center, centerPixel, referenceName: flat.name, readHalf, gainHalf,
  };
}

function verdictFrom(interval: Interval, delta: number): ComparisonVerdict {
  if (!interval.feasible || Number.isNaN(interval.low)) return 'indeterminate';
  if (interval.low > 0) return 'A_higher';
  if (interval.high < 0) return 'B_higher';
  return 'indeterminate';
}

/**
 * 配对比较。共享空场时两块承担同一次增益误差实现，差值中增益项相消；
 * 独立空场时两次增益误差各自实现，必须同时计入，区间变宽。
 */
export function compareRegions(a: Region, b: Region, band: BandData, mode: FlatMode): Comparison {
  const statsA = evaluateRegion(a, band, mode);
  const statsB = evaluateRegion(b, band, mode);
  const shared = isSharedFlat(mode);
  const feasible = statsA.interval.feasible && statsB.interval.feasible;
  const delta = feasible ? statsA.meanT - statsB.meanT : NaN;
  let deltaInterval: Interval;
  if (!feasible) {
    deltaInterval = { low: NaN, high: NaN, feasible: false };
  } else {
    const readHalf = statsA.readHalf + statsB.readHalf;
    const gainHalf = shared ? 0 : statsA.gainHalf + statsB.gainHalf;
    deltaInterval = differenceInterval(delta, readHalf + gainHalf);
  }
  return {
    bandId: band.id, bandLabel: band.label, a: statsA, b: statsB,
    delta, deltaInterval, verdict: verdictFrom(deltaInterval, delta),
    sharedFlat: shared,
  };
}

export function evaluateProject(project: Project): Comparison[] {
  const regionA = project.regions.find(r => r.mineral === 'A');
  const regionB = project.regions.find(r => r.mineral === 'B');
  if (!regionA || !regionB) return [];
  return project.bands.map(band => compareRegions(regionA, regionB, band, project.flatMode));
}

export function formatT(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return '缺证';
  return value.toFixed(digits);
}

export function formatPercent(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '缺证';
  return `${(value * 100).toFixed(digits)}%`;
}
