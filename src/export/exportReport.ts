import type { Comparison, PixelResult, Size } from '../core/types';
import { heatmapImageData, INVALID_HATCH } from '../core/colormap';
import { formatT } from '../core/engine';

/**
 * 导出热力图 PNG：缺证像素叠加橙色斜纹遮罩，低透射的有效像素保持 viridis 深色，
 * 两者在下载图中可明确区分。
 */
export function exportHeatmapPng(pixels: PixelResult[], size: Size, title: string): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height + 46;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#101317';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.putImageData(heatmapImageData(pixels, size.width, size.height), 0, 0);

  // 缺证斜纹：先画连续斜纹图案，再用缺证像素遮罩裁掉有效区域，使斜纹只落在缺证像素上。
  const tile = document.createElement('canvas');
  tile.width = 12;
  tile.height = 12;
  const tctx = tile.getContext('2d')!;
  tctx.strokeStyle = INVALID_HATCH;
  tctx.lineWidth = 3;
  tctx.beginPath();
  tctx.moveTo(-3, 15);
  tctx.lineTo(15, -3);
  tctx.moveTo(-3, 3);
  tctx.lineTo(3, -3);
  tctx.moveTo(9, 15);
  tctx.lineTo(15, 9);
  tctx.stroke();
  const pattern = ctx.createPattern(tile, 'repeat');

  const mask = document.createElement('canvas');
  mask.width = size.width;
  mask.height = size.height;
  const mctx = mask.getContext('2d')!;
  const maskImage = mctx.createImageData(size.width, size.height);
  for (let i = 0; i < pixels.length; i += 1) {
    if (pixels[i].valid) continue;
    maskImage.data[i * 4] = 255;
    maskImage.data[i * 4 + 1] = 255;
    maskImage.data[i * 4 + 2] = 255;
    maskImage.data[i * 4 + 3] = 255;
  }
  mctx.putImageData(maskImage, 0, 0);

  const hatch = document.createElement('canvas');
  hatch.width = size.width;
  hatch.height = size.height;
  const hctx = hatch.getContext('2d')!;
  hctx.fillStyle = pattern!;
  hctx.fillRect(0, 0, size.width, size.height);
  hctx.globalCompositeOperation = 'destination-in';
  hctx.drawImage(mask, 0, 0);
  ctx.drawImage(hatch, 0, 0);

  ctx.fillStyle = '#e8edf2';
  ctx.font = '18px sans-serif';
  ctx.fillText(title, 12, size.height + 30);
  return new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(Error('PNG 编码失败')), 'image/png'));
}

export function comparisonToCsv(rows: Comparison[]): string {
  const header = ['band', 'shared_flat', 'meanT_A', 'meanT_B', 'delta_A_minus_B', 'delta_low', 'delta_high',
    'intervalA_low', 'intervalA_high', 'intervalB_low', 'intervalB_high',
    'valid_A', 'total_A', 'valid_B', 'total_B', 'verdict', 'reference_A', 'reference_B'];
  const lines = rows.map(c => [
    c.bandLabel, c.sharedFlat ? 'shared' : 'independent',
    formatT(c.a.meanT), formatT(c.b.meanT), formatT(c.delta),
    formatT(c.deltaInterval.low), formatT(c.deltaInterval.high),
    formatT(c.a.interval.low), formatT(c.a.interval.high),
    formatT(c.b.interval.low), formatT(c.b.interval.high),
    c.a.validPixels, c.a.totalPixels, c.b.validPixels, c.b.totalPixels,
    c.verdict, c.a.referenceName, c.b.referenceName,
  ].join(','));
  return [header.join(','), ...lines].join('\n');
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
