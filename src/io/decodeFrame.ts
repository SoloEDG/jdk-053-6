import type { Frame } from '../core/types';

export const MAX_FRAME_PIXELS = 16_777_216;

/** 把任意浏览器可读图像解码为 8 位灰度线性读数帧。 */
export async function decodeGrayFrame(blob: Blob, name: string): Promise<Frame> {
  const bitmap = await createImageBitmap(blob);
  try {
    const { width, height } = bitmap;
    if (width * height > MAX_FRAME_PIXELS) {
      throw Error(`${name} 的像素尺寸超出单张上限（1600 万像素）。`);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const gray = new Uint16Array(width * height);
    for (let i = 0; i < gray.length; i += 1) {
      // ITU-R BT.601 亮度，保持线性码值口径。
      gray[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
    }
    const thumb = document.createElement('canvas');
    const scale = Math.min(1, 96 / width);
    thumb.width = Math.max(1, Math.round(width * scale));
    thumb.height = Math.max(1, Math.round(height * scale));
    thumb.getContext('2d')!.drawImage(canvas, 0, 0, thumb.width, thumb.height);
    return { id: crypto.randomUUID(), name, width, height, gray, thumbnail: thumb.toDataURL('image/webp') };
  } finally {
    bitmap.close();
  }
}
