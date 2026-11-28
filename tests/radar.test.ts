import assert from "node:assert/strict";
import { test } from "node:test";
import { createDemo } from "../lib/demo.ts";
import { experimentCsv, processFrame, resizeFrame, runExperiment } from "../lib/experiment.ts";
import { applyFilter, clamp } from "../lib/filters.ts";
import { equivalentLooks, histogram, quality } from "../lib/metrics.ts";
import { DEFAULT_SETTINGS, FILTERS, KERNELS, type Frame, type Kernel } from "../lib/model.ts";
import { addNoise, seededRandom } from "../lib/noise.ts";

function frame(width: number, height: number, pixels: number[]): Frame {
  assert.equal(pixels.length, width * height);
  return { width, height, pixels: Uint8Array.from(pixels) };
}

test("median replaces a salt impulse with the middle value", () => {
  const input = frame(3, 3, [12, 14, 15, 13, 255, 16, 11, 12, 14]);
  assert.equal(applyFilter(input, "median", 3).pixels[4], 14);
  assert.equal(input.pixels[4], 255);
});

test("sliding median matches the sorted reference for all windows and small borders", () => {
  const random = seededRandom(857);
  for (const [width, height] of [[1, 1], [1, 7], [8, 1], [3, 2], [13, 12]]) {
    const input = frame(width, height, Array.from({ length: width * height }, () => Math.floor(random() * 256)));
    for (const kernel of KERNELS) {
      const radius = kernel >> 1;
      const expected = input.pixels.map((_, index) => {
        const y = Math.floor(index / width);
        const x = index % width;
        const values = [];
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            values.push(input.pixels[clamp(y + dy, 0, height - 1) * width + clamp(x + dx, 0, width - 1)]);
          }
        }
        values.sort((a, b) => a - b);
        return values[values.length >> 1];
      });
      assert.deepEqual(applyFilter(input, "median", kernel).pixels, expected, `${width}×${height}, window ${kernel}`);
    }
  }
});

test("all filters preserve a constant frame, and an invalid window is rejected", () => {
  const input = frame(2, 3, [128, 128, 128, 128, 128, 128]);
  for (const filter of FILTERS) {
    for (const kernel of KERNELS) assert.deepEqual(applyFilter(input, filter.id, kernel), input);
  }
  assert.throws(() => applyFilter(input, "median", 4 as Kernel), RangeError);
});

test("mean, Gaussian and Lee on a known centered impulse", () => {
  const input = frame(3, 3, [0, 0, 0, 0, 255, 0, 0, 0, 0]);
  assert.equal(applyFilter(input, "mean", 3).pixels[4], 28);
  assert.equal(applyFilter(input, "gaussian", 3).pixels[4], 158);
  assert.deepEqual(applyFilter(input, "lee", 3, 0), input);
  const leeValue = applyFilter(input, "lee", 3, 0.5).pixels[4];
  assert.ok(leeValue > 28 && leeValue < 255);
});

test("impulse noise is reproducible and changes pixels only to black or white", () => {
  const input = frame(16, 8, Array(128).fill(112));
  const settings = { ...DEFAULT_SETTINGS, intensity: 50 };
  const a = addNoise(input, settings);
  assert.deepEqual(a, addNoise(input, settings));
  assert.notDeepEqual(a, addNoise(input, { ...settings, seed: settings.seed + 1 }));
  assert.ok(a.pixels.includes(0));
  assert.ok(a.pixels.includes(255));
  assert.ok(a.pixels.every((value) => [0, 112, 255].includes(value)));
  assert.ok(input.pixels.every((value) => value === 112));
});

test("speckle is deterministic, multiplicative and clipped to 8 bits", () => {
  const input = frame(17, 3, Array.from({ length: 51 }, (_, i) => i % 3 === 0 ? 0 : 221));
  const settings = { ...DEFAULT_SETTINGS, noise: "speckle" as const, intensity: 50 };
  const output = addNoise(input, settings);
  assert.deepEqual(output, addNoise(input, settings));
  assert.notDeepEqual(output, input);
  assert.ok(output.pixels.every((value, i) => i % 3 === 0 ? value === 0 : value >= 0 && value <= 255));
  assert.ok(output.pixels.includes(255));
});

test("zero intensity and no-noise mode copy the source", () => {
  const input = frame(2, 1, [21, 93]);
  for (const settings of [{ ...DEFAULT_SETTINGS, intensity: 0 }, { ...DEFAULT_SETTINGS, noise: "none" as const }]) {
    const copy = addNoise(input, settings);
    assert.deepEqual(copy, input);
    assert.notEqual(copy.pixels, input.pixels);
  }
});

test("metrics handle exact matches, known errors and inconsistent dimensions", () => {
  const black = frame(3, 2, Array(6).fill(0));
  const gray = frame(3, 2, Array(6).fill(10));
  assert.deepEqual(quality(black, black), { mse: 0, rmse: 0, psnr: Infinity, ssim: 1 });
  const metrics = quality(black, gray);
  assert.equal(metrics.mse, 100);
  assert.equal(metrics.rmse, 10);
  assert.ok(Math.abs(metrics.psnr - 28.1308036) < 1e-6);
  assert.ok(Math.abs(metrics.ssim - 6.5025 / 106.5025) < 1e-10);
  assert.throws(() => quality(black, frame(2, 3, Array(6).fill(0))), /одинаковый размер/);
});

test("histogram counts edge values and ENL measures the specified region", () => {
  const input = frame(4, 1, [0, 10, 20, 255]);
  const counts = histogram(input);
  assert.equal(counts.length, 256);
  assert.equal(counts[0], 1);
  assert.equal(counts[255], 1);
  assert.equal(counts.reduce((a, b) => a + b), 4);
  assert.equal(equivalentLooks(input, { x: 1, y: 0, width: 2, height: 1 }), 9);
  assert.equal(equivalentLooks(input, { x: 0, y: 0, width: 1, height: 1 }), null);
  assert.equal(equivalentLooks(input, { x: -1, y: 0, width: 2, height: 1 }), null);
});

test("processing reports coherent histograms, metrics and timing", () => {
  const input = createDemo(48, 24);
  const result = processFrame(input, DEFAULT_SETTINGS);
  assert.ok(result.after.psnr > result.before.psnr);
  assert.ok(result.after.ssim > result.before.ssim);
  assert.ok(result.duration >= 0);
  for (const counts of result.histograms) {
    assert.equal(counts.reduce((total, count) => total + count, 0), input.width * input.height);
  }
});

test("window sweep compares four filters against the same input and reports progress", () => {
  const input = createDemo(24, 20);
  const progress: number[][] = [];
  const rows = runExperiment(input, DEFAULT_SETTINGS, "window", (current, total) => progress.push([current, total]));
  assert.equal(rows.length, 16);
  assert.deepEqual(progress[0], [0, 16]);
  assert.deepEqual(progress.at(-1), [16, 16]);
  assert.equal(progress.length, 17);
  assert.deepEqual([...new Set(rows.map((row) => row.kernel))], KERNELS);
  assert.equal(new Set(rows.map((row) => row.before.psnr)).size, 1);
  assert.equal(new Set(rows.map((row) => row.filter)).size, 4);
});

test("noise and resolution sweeps cover their expected points and avoid duplicate dimensions", () => {
  const input = createDemo(20, 12);
  assert.deepEqual([...new Set(runExperiment(input, DEFAULT_SETTINGS, "intensity").map((row) => row.intensity))], [5, 10, 20, 30, 40]);
  assert.deepEqual([...new Set(runExperiment(input, DEFAULT_SETTINGS, "resolution").map((row) => row.label))], ["5×3", "10×6", "15×9", "20×12"]);
  assert.equal(runExperiment(frame(1, 1, [144]), DEFAULT_SETTINGS, "resolution").length, 4);
  assert.throws(() => runExperiment(input, { ...DEFAULT_SETTINGS, noise: "none" }, "intensity"), /Выберите/);
});

test("resolution sweep resamples by area and retains unchanged dimensions", () => {
  const input = frame(3, 2, [0, 120, 240, 0, 120, 240]);
  assert.deepEqual(resizeFrame(input, 2, 1).pixels, new Uint8Array([40, 200]));
  assert.equal(resizeFrame(input, 3, 2), input);
  assert.equal(resizeFrame(input, 1, 1).pixels[0], 120);
});

test("CSV retains setup and metric columns and escapes spreadsheet formula prefixes", () => {
  const settings = { ...DEFAULT_SETTINGS, noise: "none" as const };
  const rows = runExperiment(frame(1, 1, [10]), settings, "resolution");
  const csv = experimentCsv(rows, settings, '=HYPERLINK("unsafe")');
  const lines = csv.trimEnd().split("\r\n");
  assert.equal(lines.length, 5);
  assert.match(lines[0], /^"source","noise","seed","filter","window"/);
  assert.match(lines[0], /"psnr_after_db","ssim_after","time_ms"$/);
  assert.ok(lines[1].startsWith(`"'=HYPERLINK(""unsafe"")","none",42024,"median",3,0,1,1`));
  assert.match(lines[1], /,Infinity,/);
});
