export const KERNELS = [3, 5, 7, 9] as const;
export const NOISES = [
  { id: "impulse", name: "Импульсный", description: "Чёрные и белые точки на случайных пикселях." },
  { id: "speckle", name: "Спекл-шум", description: "Мультипликативный шум. Интенсивность задаёт относительное стандартное отклонение." },
  { id: "none", name: "Без шума", description: "Фильтрация яркости загруженного изображения." },
] as const;
export const FILTERS = [
  { id: "median", name: "Медианный", color: "#a83e20" },
  { id: "mean", name: "Усредняющий", color: "#486887" },
  { id: "gaussian", name: "Гауссов", color: "#5f7551" },
  { id: "lee", name: "Ли", color: "#886128" },
] as const;

export type Noise = (typeof NOISES)[number]["id"];
export type Filter = (typeof FILTERS)[number]["id"];
export type Kernel = (typeof KERNELS)[number];
export type Sweep = "window" | "intensity" | "resolution";

export interface Frame {
  width: number;
  height: number;
  pixels: Uint8Array<ArrayBuffer>;
}

export interface Settings {
  noise: Noise;
  intensity: number;
  kernel: Kernel;
  seed: number;
}

export interface Metrics {
  mse: number;
  rmse: number;
  psnr: number;
  ssim: number;
}

export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ProcessingResult {
  settings: Settings;
  noisy: Frame;
  filtered: Frame;
  before: Metrics;
  after: Metrics;
  duration: number;
  histograms: [number[], number[], number[]];
}

export interface ExperimentRow {
  filter: Filter;
  kernel: Kernel;
  intensity: number;
  width: number;
  height: number;
  point: number;
  label: string;
  duration: number;
  before: Metrics;
  after: Metrics;
}

export type WorkerRequest = {
  id: number;
  frame: Frame;
  settings: Settings;
} & ({ kind: "process" } | { kind: "experiment"; sweep: Sweep });

export type WorkerReply = { id: number } & (
  | { kind: "process"; result: ProcessingResult }
  | { kind: "experiment"; rows: ExperimentRow[] }
  | { kind: "progress"; completed: number; total: number }
  | { kind: "error"; error: string }
);

export const DEFAULT_SETTINGS: Settings = { noise: "impulse", intensity: 18, kernel: 3, seed: 42024 };
export const MAX_SIDE = 1024;
export const MAX_FILE_SIZE = 25 * 1024 * 1024;
