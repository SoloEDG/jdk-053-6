// 透射率测绘领域模型 —— 全部围绕“线性试片 / 关灯暗场 / 空场”三元组组织。

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Rect = Point & Size;

/** 8 位线性读数（同曝光、同增益设置下采集）。 */
export type Frame = Size & {
  id: string;
  name: string;
  /** 长度 width*height 的灰度线性读数，取值 0..255。 */
  gray: Uint16Array;
  thumbnail: string;
};

export type FrameRole = 'specimen' | 'dark' | 'flat';

/** 同一参考图（空场）的全幅增益误差界，以及像素读数误差界，单位均为 8 位灰度码值。 */
export type ErrorBudget = {
  /** 全幅增益误差 ε_g：参考图整幅共享同一个（已实现的）乘性误差码值界。 */
  gainError: number;
  /** 像素读数误差 ε_r：每次像素读取独立的加性码值界。 */
  readError: number;
};

/** 一个波段内的采集单元。两个矿块可各自带试片，暗场通常共享，空场可共享或独立。 */
export type BandData = {
  id: string;
  label: string;
  /** 主参考空场（共享模式下 A、B 都用它）。 */
  flat: Frame;
  dark: Frame;
  specimens: Record<MineralId, Frame>;
  /** B 矿块的独立空场；仅在 flatMode='independent' 时启用。 */
  flatBIndependent?: Frame;
  errors: ErrorBudget;
};

export type MineralId = 'A' | 'B';

export type FlatMode = 'shared' | 'independent';

export type Region = {
  id: string;
  mineral: MineralId;
  bounds: Rect;
};

/** 像素级透射率结果。 */
export type PixelResult = {
  /** 名义透射率 t = (s-d)/(f-d)。 */
  t: number;
  /** 同时可行的透射率区间半宽（围绕 t），NaN 表示缺证。 */
  halfWidth: number;
  /** 是否为有效像素（参考净信号高于置信阈值）。 */
  valid: boolean;
  /** 调试回查用的原始码值。 */
  s: number;
  d: number;
  f: number;
};

export type Interval = { low: number; high: number; feasible: boolean };

/** 区域统计（按波段、按矿块）。 */
export type RegionStats = {
  regionId: string;
  mineral: MineralId;
  bandId: string;
  bounds: Rect;
  totalPixels: number;
  validPixels: number;
  /** 区域内有效像素的平均名义透射率。 */
  meanT: number;
  /** 均值透射率的同时可行区间。 */
  interval: Interval;
  /** 回查：区域中心点的原始像素结果。 */
  center: Point;
  centerPixel: PixelResult | null;
  referenceName: string;
  /** 均值半宽分量：读数项（已按 √N 收敛）。 */
  readHalf: number;
  /** 均值半宽分量：整幅相关的增益项（不随 N 收敛）。 */
  gainHalf: number;
};

export type ComparisonVerdict = 'A_higher' | 'B_higher' | 'indeterminate';

/** 两矿块在一个波段上的配对比较结果。 */
export type Comparison = {
  bandId: string;
  bandLabel: string;
  a: RegionStats;
  b: RegionStats;
  /** 名义差值 Δ = meanT(A) - meanT(B)。 */
  delta: number;
  /** 差值的同时可行区间（已按增益是否共享做相关性处理）。 */
  deltaInterval: Interval;
  verdict: ComparisonVerdict;
  sharedFlat: boolean;
};

export type Project = {
  bands: BandData[];
  activeBandId: string;
  flatMode: FlatMode;
  regions: Region[];
};
