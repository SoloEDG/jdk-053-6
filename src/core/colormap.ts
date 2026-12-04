import type { PixelResult } from '../core/types';

/**
 * 透射率伪彩色。缺证像素统一渲染为斜纹遮罩色，与“低透射但有效”的深色明确区分。
 * 有效像素走 viridis 风格的明度/色相渐变，范围固定 0..1，便于跨波段对照。
 */
const STOPS: Array<[number, [number, number, number]]> = [
  [0.0, [68, 1, 84]],
  [0.25, [59, 82, 139]],
  [0.5, [33, 145, 140]],
  [0.75, [94, 201, 98]],
  [1.0, [253, 231, 37]],
];

function ramp(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  for (let i = 0; i < STOPS.length - 1; i += 1) {
    const [t0, c0] = STOPS[i];
    const [t1, c1] = STOPS[i + 1];
    if (x <= t1) {
      const k = (x - t0) / (t1 - t0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * k),
        Math.round(c0[1] + (c1[1] - c0[1]) * k),
        Math.round(c0[2] + (c1[2] - c0[2]) * k),
      ];
    }
  }
  return STOPS[STOPS.length - 1][1];
}

export const INVALID_RGBA: [number, number, number, number] = [18, 20, 24, 255];
export const INVALID_HATCH = 'rgba(226, 138, 66, 0.85)';

export function heatmapImageData(pixels: PixelResult[], width: number, height: number): ImageData {
  const image = new ImageData(width, height);
  for (let i = 0; i < pixels.length; i += 1) {
    const px = pixels[i];
    let rgba: [number, number, number, number];
    if (!px.valid || !Number.isFinite(px.t)) {
      rgba = INVALID_RGBA;
    } else {
      const [r, g, b] = ramp(px.t);
      rgba = [r, g, b, 255];
    }
    image.data[i * 4] = rgba[0];
    image.data[i * 4 + 1] = rgba[1];
    image.data[i * 4 + 2] = rgba[2];
    image.data[i * 4 + 3] = rgba[3];
  }
  return image;
}
