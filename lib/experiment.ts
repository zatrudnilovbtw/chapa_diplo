import { applyFilter } from "./filters.ts";
import { histogram, quality } from "./metrics.ts";
import { FILTERS, KERNELS, type ExperimentRow, type Frame, type ProcessingResult, type Settings, type Sweep } from "./model.ts";
import { addNoise } from "./noise.ts";

export function processFrame(frame: Frame, settings: Settings): ProcessingResult {
  const noisy = addNoise(frame, settings);
  const start = performance.now();
  const filtered = applyFilter(noisy, "median", settings.kernel);
  const duration = performance.now() - start;
  return {
    settings, noisy, filtered, duration,
    before: quality(frame, noisy),
    after: quality(frame, filtered),
    histograms: [histogram(frame), histogram(noisy), histogram(filtered)],
  };
}

export function resizeFrame(frame: Frame, width: number, height: number): Frame {
  if (frame.width === width && frame.height === height) return frame;
  const pixels = new Uint8Array(width * height);
  // Average every footprint, weighted by overlap with source pixels.
  for (let y = 0; y < height; y++) {
    const y0 = y * frame.height / height;
    const y1 = (y + 1) * frame.height / height;
    for (let x = 0; x < width; x++) {
      const x0 = x * frame.width / width;
      const x1 = (x + 1) * frame.width / width;
      let sum = 0;
      for (let sy = Math.floor(y0); sy < Math.ceil(y1); sy++) {
        const wy = Math.min(sy + 1, y1) - Math.max(sy, y0);
        for (let sx = Math.floor(x0); sx < Math.ceil(x1); sx++) {
          const wx = Math.min(sx + 1, x1) - Math.max(sx, x0);
          sum += frame.pixels[sy * frame.width + sx] * wx * wy;
        }
      }
      pixels[y * width + x] = Math.round(sum / ((y1 - y0) * (x1 - x0)));
    }
  }
  return { width, height, pixels };
}

function experimentCases(frame: Frame, settings: Settings, sweep: Sweep) {
  if (sweep === "window") {
    return KERNELS.map((kernel) => ({ frame, settings: { ...settings, kernel }, point: kernel, label: `${kernel}×${kernel}` }));
  }
  if (sweep === "intensity") {
    if (settings.noise === "none") throw new Error("Выберите импульсный или спекл-шум для эксперимента.");
    return [5, 10, 20, 30, 40].map((intensity) => ({
      frame, settings: { ...settings, intensity }, point: intensity, label: `${intensity}%`,
    }));
  }

  const sizes = new Map<string, Frame>();
  for (const fraction of [0.25, 0.5, 0.75, 1]) {
    const width = Math.max(1, Math.round(frame.width * fraction));
    const height = Math.max(1, Math.round(frame.height * fraction));
    const label = `${width}×${height}`;
    if (!sizes.has(label)) sizes.set(label, resizeFrame(frame, width, height));
  }
  return [...sizes].map(([label, resized], point) => ({ frame: resized, settings, point, label }));
}

export function runExperiment(
  frame: Frame,
  settings: Settings,
  sweep: Sweep,
  onProgress?: (completed: number, total: number) => void,
): ExperimentRow[] {
  const cases = experimentCases(frame, settings, sweep);
  const total = cases.length * FILTERS.length;
  const rows: ExperimentRow[] = [];
  onProgress?.(0, total);

  for (const trial of cases) {
    const noisy = addNoise(trial.frame, trial.settings);
    const before = quality(trial.frame, noisy);
    for (const { id } of FILTERS) {
      const start = performance.now();
      const filtered = applyFilter(noisy, id, trial.settings.kernel,
        trial.settings.noise === "speckle" ? trial.settings.intensity / 100 : undefined);
      const duration = performance.now() - start;
      rows.push({
        filter: id, kernel: trial.settings.kernel,
        intensity: trial.settings.noise === "none" ? 0 : trial.settings.intensity,
        width: trial.frame.width, height: trial.frame.height,
        point: trial.point, label: trial.label, duration, before,
        after: quality(trial.frame, filtered),
      });
      onProgress?.(rows.length, total);
    }
  }
  return rows;
}

export function experimentCsv(rows: ExperimentRow[], settings: Settings, source: string) {
  const header = [
    "source", "noise", "seed", "filter", "window", "intensity_pct", "width", "height",
    "mse_before", "rmse_before", "psnr_before_db", "ssim_before",
    "mse_after", "rmse_after", "psnr_after_db", "ssim_after", "time_ms",
  ];
  const safeSource = /^[\s=+\-@]/.test(source) ? `'${source}` : source;
  const values = rows.map(({ filter, kernel, intensity, width, height, before, after, duration }) => [
    safeSource, settings.noise, settings.seed, filter, kernel, intensity, width, height,
    before.mse, before.rmse, before.psnr, before.ssim, after.mse, after.rmse, after.psnr, after.ssim, duration,
  ]);
  const escape = (value: string | number) => typeof value === "number" ? value : `"${value.replaceAll('"', '""')}"`;
  return [header, ...values].map((row) => row.map(escape).join(",")).join("\r\n") + "\r\n";
}
