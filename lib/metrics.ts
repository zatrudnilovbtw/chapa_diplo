import { clamp } from "./filters.ts";
import type { Frame, Metrics, Region } from "./model.ts";

const C1 = (0.01 * 255) ** 2;
const C2 = (0.03 * 255) ** 2;
const radius = 5;
const gaussian = Array.from({ length: 11 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * 1.5 ** 2)));
const gaussianSum = gaussian.reduce((sum, weight) => sum + weight, 0);
const weights = gaussian.flatMap((vertical) => gaussian.map((horizontal) => vertical * horizontal / gaussianSum ** 2));

export function quality(reference: Frame, candidate: Frame): Metrics {
  if (reference.width !== candidate.width || reference.height !== candidate.height) {
    throw new RangeError("Изображения для сравнения должны иметь одинаковый размер.");
  }
  let error = 0;
  for (let i = 0; i < reference.pixels.length; i++) error += (reference.pixels[i] - candidate.pixels[i]) ** 2;
  const mse = error / reference.pixels.length;
  return {
    mse,
    rmse: Math.sqrt(mse),
    psnr: mse === 0 ? Infinity : 10 * Math.log10(255 ** 2 / mse),
    ssim: mse === 0 ? 1 : structuralSimilarity(reference, candidate),
  };
}

function structuralSimilarity(reference: Frame, candidate: Frame) {
  const { width, height } = reference;
  const small = width < 11 || height < 11;
  const step = reference.pixels.length > 65536 ? 4 : 1;
  const border = small ? 0 : radius;
  const offsetX = Math.min(width - 1 - border, border + Math.floor((width - 1 - 2 * border) % step / 2));
  const offsetY = Math.min(height - 1 - border, border + Math.floor((height - 1 - 2 * border) % step / 2));
  let sum = 0;
  let count = 0;

  for (let y = offsetY; y < height - border; y += step) {
    for (let x = offsetX; x < width - border; x += step) {
      let meanA = 0;
      let meanB = 0;
      let squareA = 0;
      let squareB = 0;
      let product = 0;
      let index = 0;

      for (let dy = -radius; dy <= radius; dy++) {
        const row = (small ? clamp(y + dy, 0, height - 1) : y + dy) * width;
        for (let dx = -radius; dx <= radius; dx++) {
          const pixel = row + (small ? clamp(x + dx, 0, width - 1) : x + dx);
          const a = reference.pixels[pixel];
          const b = candidate.pixels[pixel];
          const weight = weights[index++];
          meanA += weight * a;
          meanB += weight * b;
          squareA += weight * a * a;
          squareB += weight * b * b;
          product += weight * a * b;
        }
      }

      const variance = Math.max(0, squareA - meanA ** 2) + Math.max(0, squareB - meanB ** 2);
      sum += ((2 * meanA * meanB + C1) * (2 * (product - meanA * meanB) + C2))
        / ((meanA ** 2 + meanB ** 2 + C1) * (variance + C2));
      count++;
    }
  }

  return clamp(sum / count, -1, 1);
}

export function histogram(frame: Frame): number[] {
  const bins = Array<number>(256).fill(0);
  for (const pixel of frame.pixels) bins[pixel]++;
  return bins;
}

export function equivalentLooks(frame: Frame, region: Region): number | null {
  const { x, y, width, height } = region;
  if (x < 0 || y < 0 || x + width > frame.width || y + height > frame.height || width < 1 || height < 1) return null;
  let sum = 0;
  let squares = 0;
  for (let row = y; row < y + height; row++) {
    for (let col = x; col < x + width; col++) {
      const value = frame.pixels[row * frame.width + col];
      sum += value;
      squares += value ** 2;
    }
  }
  const count = width * height;
  const mean = sum / count;
  const variance = Math.max(0, squares / count - mean ** 2);
  return variance === 0 ? null : mean ** 2 / variance;
}
