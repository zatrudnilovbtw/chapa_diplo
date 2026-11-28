import type { Frame, Settings } from "./model.ts";

export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function addNoise(frame: Frame, settings: Settings): Frame {
  const { noise, intensity, seed } = settings;
  if (noise === "none" || intensity === 0) return { ...frame, pixels: frame.pixels.slice() };

  const random = seededRandom(seed);
  const samples = new Uint8ClampedArray(frame.pixels.length);
  const level = intensity / 100;
  if (noise === "impulse") {
    for (let i = 0; i < samples.length; i++) {
      const draw = random();
      samples[i] = draw < level / 2 ? 0 : draw < level ? 255 : frame.pixels[i];
    }
  } else {
    for (let i = 0; i < samples.length; i += 2) {
      const radius = Math.sqrt(-2 * Math.log(1 - random()));
      const angle = 2 * Math.PI * random();
      samples[i] = frame.pixels[i] * (1 + level * radius * Math.cos(angle));
      if (i + 1 < samples.length) samples[i + 1] = frame.pixels[i + 1] * (1 + level * radius * Math.sin(angle));
    }
  }
  return { ...frame, pixels: new Uint8Array(samples.buffer) };
}
