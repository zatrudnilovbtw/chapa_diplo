import { KERNELS, type Filter, type Frame, type Kernel } from "./model.ts";

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function medianFilter(frame: Frame, kernel: Kernel): Frame {
  const { width, height, pixels } = frame;
  const output = new Uint8Array(pixels.length);
  const radius = kernel >> 1;
  const target = (kernel * kernel) >> 1;
  const histogram = new Uint16Array(256);
  const buckets = new Uint16Array(16);
  const rows = new Int32Array(kernel);

  for (let y = 0; y < height; y++) {
    histogram.fill(0);
    buckets.fill(0);
    for (let row = 0; row < kernel; row++) {
      rows[row] = clamp(y + row - radius, 0, height - 1) * width;
      for (let x = -radius; x <= radius; x++) {
        const value = pixels[rows[row] + clamp(x, 0, width - 1)];
        histogram[value]++;
        buckets[value >> 4]++;
      }
    }

    for (let x = 0; x < width; x++) {
      let count = 0;
      let bucket = 0;
      while (count + buckets[bucket] <= target) count += buckets[bucket++];
      let value = bucket << 4;
      while (count + histogram[value] <= target) count += histogram[value++];
      output[y * width + x] = value;

      const left = Math.max(0, x - radius);
      const right = Math.min(width - 1, x + radius + 1);
      if (left === right) continue;
      for (const offset of rows) {
        const removed = pixels[offset + left];
        const added = pixels[offset + right];
        histogram[removed]--;
        buckets[removed >> 4]--;
        histogram[added]++;
        buckets[added >> 4]++;
      }
    }
  }

  return { width, height, pixels: output };
}

function boxSum(frame: Frame, radius: number, squared: boolean) {
  const { width, height, pixels } = frame;
  const horizontal = new Float64Array(pixels.length);
  const result = new Float64Array(pixels.length);
  const read = (index: number) => squared ? pixels[index] ** 2 : pixels[index];

  for (let y = 0; y < height; y++) {
    const start = y * width;
    let sum = 0;
    for (let dx = -radius; dx <= radius; dx++) sum += read(start + clamp(dx, 0, width - 1));
    for (let x = 0; x < width; x++) {
      horizontal[start + x] = sum;
      sum += read(start + Math.min(width - 1, x + radius + 1)) - read(start + Math.max(0, x - radius));
    }
  }

  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let dy = -radius; dy <= radius; dy++) sum += horizontal[clamp(dy, 0, height - 1) * width + x];
    for (let y = 0; y < height; y++) {
      result[y * width + x] = sum;
      sum += horizontal[Math.min(height - 1, y + radius + 1) * width + x]
        - horizontal[Math.max(0, y - radius) * width + x];
    }
  }

  return result;
}

function gaussianFilter(frame: Frame, kernel: Kernel): Frame {
  const { width, height, pixels } = frame;
  const radius = kernel >> 1;
  const sigma = (kernel - 1) / 4;
  const weights = Array.from({ length: kernel }, (_, index) => Math.exp(-((index - radius) ** 2) / (2 * sigma ** 2)));
  const weightSum = weights.reduce((total, weight) => total + weight, 0);
  const horizontal = new Float64Array(pixels.length);
  const output = new Uint8Array(pixels.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let i = 0; i < kernel; i++) sum += weights[i] * pixels[y * width + clamp(x + i - radius, 0, width - 1)];
      horizontal[y * width + x] = sum / weightSum;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let i = 0; i < kernel; i++) sum += weights[i] * horizontal[clamp(y + i - radius, 0, height - 1) * width + x];
      output[y * width + x] = Math.round(sum / weightSum);
    }
  }
  return { width, height, pixels: output };
}

export function applyFilter(frame: Frame, filter: Filter, kernel: Kernel, speckleSigma?: number): Frame {
  if (!KERNELS.includes(kernel)) throw new RangeError("Размер окна должен быть 3, 5, 7 или 9.");
  if (filter === "median") return medianFilter(frame, kernel);
  if (filter === "gaussian") return gaussianFilter(frame, kernel);

  const area = kernel * kernel;
  const sums = boxSum(frame, kernel >> 1, false);
  const output = new Uint8Array(frame.pixels.length);
  if (filter === "mean") {
    for (let i = 0; i < output.length; i++) output[i] = Math.round(sums[i] / area);
    return { ...frame, pixels: output };
  }

  const squares = boxSum(frame, kernel >> 1, true);
  const noiseVariance = (speckleSigma ?? 0.25) ** 2;
  for (let i = 0; i < output.length; i++) {
    const mean = sums[i] / area;
    const variance = Math.max(0, squares[i] / area - mean ** 2);
    const signalVariance = Math.max(0, (variance - mean ** 2 * noiseVariance) / (1 + noiseVariance));
    const weight = variance > 0 ? signalVariance / variance : 0;
    output[i] = Math.round(mean + weight * (frame.pixels[i] - mean));
  }
  return { ...frame, pixels: output };
}
