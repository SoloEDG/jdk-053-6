import type { BandData, ErrorBudget, Frame, Project, Rect } from '../core/types';
import { gaussian, smoothField } from './random';

const WIDTH = 560;
const HEIGHT = 420;

/** 误差预算（8 位码值）：增益误差占主导且整幅相关，凸显共享/独立空场的差异。 */
export const DEMO_ERRORS: ErrorBudget = { gainError: 14, readError: 2 };

const DARK_LEVEL = 12;
const FLAT_LEVEL = 208;
const NOISE_SIGMA = 1.6;

/** 近暗场边角：空场在此处被遮挡，净信号低于置信阈值 → 缺证区域。 */
export const DEAD_CORNER: Rect = { x: 0, y: HEIGHT - 110, width: 120, height: 110 };

/** 两块矿物的目标名义透射率（两个波段）。区域单独看区间重叠，差值可判定。 */
const TARGETS = {
  b550: { A: 0.44, B: 0.40 },
  b650: { A: 0.35, B: 0.395 },
};

const BANDS = [
  { id: 'b550', label: '550 nm', seed: 5501 },
  { id: 'b650', label: '650 nm', seed: 6501 },
] as const;

function makeThumbnail(gray: Uint16Array, width: number, height: number): string {
  const scale = 96 / width;
  const tw = 96;
  const th = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(width, height);
  for (let i = 0; i < gray.length; i += 1) {
    const v = gray[i];
    image.data[i * 4] = v;
    image.data[i * 4 + 1] = v;
    image.data[i * 4 + 2] = v;
    image.data[i * 4 + 3] = 255;
  }
  const full = document.createElement('canvas');
  full.width = width;
  full.height = height;
  full.getContext('2d')!.putImageData(image, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(full, 0, 0, tw, th);
  return canvas.toDataURL('image/webp');
}

function buildFrame(
  name: string,
  width: number,
  height: number,
  valueAt: (x: number, y: number, field: (x: number, y: number) => number) => number,
  seed: number,
): Frame {
  const rand = (() => {
    let s = seed >>> 0;
    return () => {
      s += 0x6D2B79F5;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();
  const field = smoothField(width, height, 26, seed ^ 0x9e3779b9);
  const gray = new Uint16Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const ideal = valueAt(x, y, field);
      const noisy = ideal + gaussian(rand) * NOISE_SIGMA;
      gray[y * width + x] = Math.max(0, Math.min(255, Math.round(noisy)));
    }
  }
  return { id: crypto.randomUUID(), name, width, height, gray, thumbnail: makeThumbnail(gray, width, height) };
}

function inDeadCorner(x: number, y: number) {
  return x < DEAD_CORNER.x + DEAD_CORNER.width && y >= DEAD_CORNER.y;
}

/** 生成单个波段：共享空场、B 独立空场、暗场、两块试片。 */
function buildBand(band: { id: string; label: string; seed: number }): BandData {
  const target = TARGETS[band.id as keyof typeof TARGETS];
  const seed = band.seed;

  const dark = buildFrame(`${band.label} 暗场`, WIDTH, HEIGHT, () => DARK_LEVEL, seed + 1);

  // 共享空场：均匀照度 + 缓慢照明不均；死角落回暗场附近。
  const flat = buildFrame(`${band.label} 空场（共享）`, WIDTH, HEIGHT, (x, y, field) => {
    if (inDeadCorner(x, y)) return DARK_LEVEL + 1.5;
    const vignette = 1 - 0.06 * Math.hypot(x / WIDTH - 0.5, y / HEIGHT - 0.5);
    return FLAT_LEVEL * vignette + (field(x, y) - 0.5) * 10;
  }, seed + 2);

  // B 的独立空场：另一套照明实现（均值偏移 + 独立不均场）。
  const flatB = buildFrame(`${band.label} 空场（B 独立）`, WIDTH, HEIGHT, (x, y, field) => {
    if (inDeadCorner(x, y)) return DARK_LEVEL + 2;
    const vignette = 1 - 0.05 * Math.hypot(x / WIDTH - 0.55, y / HEIGHT - 0.45);
    return (FLAT_LEVEL - 4) * vignette + (field(x, y) - 0.5) * 12;
  }, seed + 3);

  const specimen = (mineral: 'A' | 'B', offset: number) =>
    buildFrame(`${band.label} 试片 ${mineral}`, WIDTH, HEIGHT, (x, y, field) => {
      if (inDeadCorner(x, y)) return DARK_LEVEL + 1.5;
      const t = target[mineral] * (1 + (field(x, y) - 0.5) * 0.12);
      return DARK_LEVEL + t * (FLAT_LEVEL - DARK_LEVEL) * (1 - 0.05 * Math.hypot(x / WIDTH - 0.5, y / HEIGHT - 0.5));
    }, seed + offset);

  return {
    id: band.id,
    label: band.label,
    flat,
    dark,
    flatBIndependent: flatB,
    specimens: { A: specimen('A', 10), B: specimen('B', 20) },
    errors: { ...DEMO_ERRORS },
  };
}

/** 两块矿物的默认选区（矩形，落在有效区且避开死角落）。 */
function defaultRegions(): Project['regions'] {
  const box = (mineral: 'A' | 'B', x: number): Project['regions'][number] => ({
    id: crypto.randomUUID(),
    mineral,
    bounds: { x, y: 150, width: 90, height: 70 },
  });
  return [box('A', 170), box('B', 320)];
}

export function buildDemoProject(): Project {
  const bands = BANDS.map(buildBand);
  return {
    bands,
    activeBandId: bands[0].id,
    flatMode: 'shared',
    regions: defaultRegions(),
  };
}

export const DEMO_SIZE = { width: WIDTH, height: HEIGHT };
