import { MAX_FILE_SIZE, MAX_SIDE, type Frame } from "./model.ts";

export async function readImage(file: File): Promise<Frame> {
  if (file.size > MAX_FILE_SIZE) throw new Error("Размер файла превышает 25 МБ.");
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const startsWith = (bytes: number[], offset = 0) =>
    bytes.every((byte, index) => header[offset + index] === byte);
  const png = startsWith([137, 80, 78, 71, 13, 10, 26, 10]);
  const jpeg = startsWith([255, 216, 255]);
  const webp = startsWith([82, 73, 70, 70]) && startsWith([87, 69, 66, 80], 8);
  if (!png && !jpeg && !webp) throw new Error("Выберите изображение в формате PNG, JPEG или WebP.");

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Изображение не удалось открыть. Проверьте файл.");
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas недоступен в этом браузере.");
    context.fillStyle = "#000";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    const pixels = new Uint8Array(width * height);
    for (let i = 0; i < pixels.length; i++) {
      const offset = i * 4;
      pixels[i] = Math.round(0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2]);
    }
    return { width, height, pixels };
  } finally {
    bitmap.close();
  }
}

export function paintFrame(canvas: HTMLCanvasElement, frame: Frame) {
  canvas.width = frame.width;
  canvas.height = frame.height;
  const context = canvas.getContext("2d");
  if (!context) return;
  const image = context.createImageData(frame.width, frame.height);
  for (let i = 0; i < frame.pixels.length; i++) {
    const offset = i * 4;
    image.data[offset] = image.data[offset + 1] = image.data[offset + 2] = frame.pixels[i];
    image.data[offset + 3] = 255;
  }
  context.putImageData(image, 0, 0);
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadFrame(frame: Frame, name: string) {
  const canvas = document.createElement("canvas");
  paintFrame(canvas, frame);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Не удалось создать PNG.");
  downloadBlob(blob, name);
}
