import { useMemo } from 'react';
import type { BandData, FlatMode, MineralId, PixelResult } from '../core/types';
import { effectiveFlat, evaluateFrame } from '../core/engine';

export type MineralMap = {
  mineral: MineralId;
  pixels: PixelResult[];
  validCount: number;
  total: number;
  coverage: number;
};

export type BandMaps = {
  band: BandData;
  maps: Record<MineralId, MineralMap>;
};

/** 计算当前波段两块矿物的全幅像素结果与覆盖率（输入不变则复用缓存）。 */
export function useBandMaps(band: BandData | undefined, flatMode: FlatMode): BandMaps | undefined {
  return useMemo(() => {
    if (!band) return undefined;
    const build = (mineral: MineralId): MineralMap => {
      const flat = effectiveFlat(band, flatMode, mineral);
      const frame = band.specimens[mineral];
      const pixels = evaluateFrame(frame, band.dark, flat, band.errors);
      let validCount = 0;
      for (const px of pixels) if (px.valid) validCount += 1;
      const total = frame.width * frame.height;
      return { mineral, pixels, validCount, total, coverage: validCount / total };
    };
    return { band, maps: { A: build('A'), B: build('B') } };
  }, [band, flatMode]);
}
