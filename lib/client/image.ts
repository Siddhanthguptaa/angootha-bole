"use client";
// On-device photo quality gate: blur (variance of Laplacian), darkness, and size.
// Runs before upload so a bad photo is caught in a second, not after a 20-second read.

export interface Quality {
  ok: boolean;
  sharpness: number;
  brightness: number;
  reason?: "blurry" | "dark" | "small";
}

export const SHARPNESS_MIN = 35; // tuned on the sample set: clean ≈ 150+, blurred sample ≈ <20

export async function assessAndCompress(source: Blob | HTMLCanvasElement): Promise<{ quality: Quality; jpeg: Blob }> {
  const canvas = source instanceof HTMLCanvasElement ? source : await blobToCanvas(source);
  const quality = assess(canvas);
  const jpeg = await toJpeg(canvas, 2000, 0.85);
  return { quality, jpeg };
}

async function blobToCanvas(b: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(b, { imageOrientation: "from-image" } as ImageBitmapOptions);
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  return c;
}

function assess(src: HTMLCanvasElement): Quality {
  if (src.width < 600 || src.height < 400) return { ok: false, sharpness: 0, brightness: 0, reason: "small" };
  const W = 640;
  const H = Math.round((src.height / src.width) * W);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, W, H);
  const { data } = ctx.getImageData(0, 0, W, H);
  const g = new Float32Array(W * H);
  let sum = 0;
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    g[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    sum += g[p];
  }
  const brightness = sum / g.length;
  let n = 0;
  let mean = 0;
  let m2 = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const lap = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - W] - g[i + W];
      n++;
      const d = lap - mean;
      mean += d / n;
      m2 += d * (lap - mean);
    }
  }
  const sharpness = m2 / n;
  if (brightness < 45) return { ok: false, sharpness, brightness, reason: "dark" };
  if (sharpness < SHARPNESS_MIN) return { ok: false, sharpness, brightness, reason: "blurry" };
  return { ok: true, sharpness, brightness };
}

function toJpeg(src: HTMLCanvasElement, maxSide: number, q: number): Promise<Blob> {
  const s = Math.min(1, maxSide / Math.max(src.width, src.height));
  const c = document.createElement("canvas");
  c.width = Math.round(src.width * s);
  c.height = Math.round(src.height * s);
  c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", q));
}
