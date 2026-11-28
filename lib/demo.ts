import { clamp } from "./filters.ts";
import { seededRandom } from "./noise.ts";
import type { Frame } from "./model.ts";

export const DEMO_WIDTH = 768;
export const DEMO_HEIGHT = 512;

function ridge(x: number, y: number) {
  return Math.sin(x * 22 + 2.3 * Math.sin(y * 11)) * Math.cos(y * 17 - Math.sin(x * 8))
    + 0.5 * Math.sin(x * 65 + y * 55) * Math.cos(y * 53 - x * 24)
    + 0.27 * Math.sin(x * 127 - y * 88);
}

function lineDistance(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

export function createDemo(width = DEMO_WIDTH, height = DEMO_HEIGHT): Frame {
  const pixels = new Uint8Array(width * height);
  const random = seededRandom(87237);

  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const x = col / width;
      const y = row / height;
      const grain = (random() - 0.5) * 2;
      const coastline = 0.48 + 0.23 * Math.sin(4.7 * y - 0.65) + 0.065 * Math.sin(12 * y + 1.6)
        + 0.017 * Math.sin(39 * y) + 0.008 * Math.sin(105 * y + 2.5);
      const island = Math.hypot((x - 0.73) / 1.3, y - 0.61) - (0.082 + 0.008 * Math.sin(93 * x + 54 * y));
      const eastBank = 0.87 + 0.08 * Math.cos(5 * y + 0.4) + 0.019 * Math.sin(29 * y);
      const coastDistance = Math.min(coastline - x, 1);
      const mainland = coastDistance > 0 || x > eastBank || island < 0;
      let value = 13 + 3 * grain + 2 * Math.sin(110 * y + 2 * Math.sin(x * 18));

      if (mainland) {
        const terrain = ridge(x, y);
        const city = Math.exp(-((x - 0.44) ** 2 * 14 + (y - 0.49) ** 2 * 18))
          + 0.52 * Math.exp(-((x - 0.88) ** 2 * 58 + (y - 0.72) ** 2 * 24));
        const u = x * 895 + y * 446 + 4 * Math.sin(y * 19);
        const v = y * 785 - x * 326 + 3 * Math.cos(x * 23);
        const street = (Math.hypot(Math.sin(u), Math.sin(v * 0.72)) < 0.51 || Math.sin(v / 7) > 0.97);
        const block = Math.sin(u / 11) * Math.cos(v / 9) + 0.45 * Math.sin(u / 3 + v / 7);
        const upland = (1 - Math.min(city, 1)) * (17 + 34 * terrain);
        value = 47 + upland + city * (46 + 23 * block + (street ? 48 : 0)) + grain * (12 + 14 * city);
        if (Math.min(Math.abs(coastDistance), Math.abs(x - eastBank), Math.abs(island)) < 0.0029) value += 44;
        if (city > 0.55 && grain > 0.96) value += 61;
      } else {
        const dock = x - coastline;
        const pier = Math.abs(Math.sin(y * 383)) < 0.22 && Math.sin(y * 34) > 0.35;
        if (dock > 0 && dock < 0.028 && y > 0.33 && y < 0.52 && pier) value = 95 + 30 * grain;
        if (lineDistance(x, y, 0.61, 0.595, 0.89, 0.695) < 0.002) value = 115 + 32 * grain;
        if (grain > 0.9985) value += 55;
      }

      pixels[row * width + col] = clamp(Math.round(value), 0, 255);
    }
  }

  return { width, height, pixels };
}
