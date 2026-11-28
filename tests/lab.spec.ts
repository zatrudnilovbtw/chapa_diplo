import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("demo runs in a real worker, updates metrics and downloads a PNG", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const workers: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Медианная фильтрация" })).toBeVisible();
  const downloadButton = page.getByRole("button", { name: "Скачать PNG" });
  await expect(downloadButton).toBeEnabled();
  expect(workers).toHaveLength(1);
  await expect(page.getByTestId("metric-psnr")).toHaveText(/\d+,\d+дБ/);

  await page.getByRole("button", { name: "5×5", exact: true }).click();
  await expect(page.getByText("Показан предыдущий результат.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Обработать", exact: true }).click();
  await expect(page.getByText("Медиана 5×5 · Импульсный, 18%")).toBeVisible();

  await page.getByRole("button", { name: "Шторка сравнения" }).click();
  const slider = page.getByRole("slider", { name: "Положение шторки" });
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("51");
  await page.getByRole("button", { name: "Три кадра" }).click();

  const expand = page.getByRole("button", { name: "Увеличить: Результат" });
  await expand.click();
  await expect(page.getByRole("dialog", { name: "Результат" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(expand).toBeFocused();

  await page.getByRole("button", { name: "Оценить ENL" }).click();
  const dialog = page.getByRole("dialog", { name: "Оценка ENL" });
  await expect(dialog).toBeVisible();
  const selection = dialog.locator(".roi-image");
  await selection.press("ArrowRight");
  await expect(dialog.getByText(/x 327 · y/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  const download = page.waitForEvent("download");
  await downloadButton.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("radar-demo-median-5x5.png");
  const bytes = await readFile((await file.path())!);
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([768, 512]);
  expect(errors).toEqual([]);
});

test("validates uploads, converts colour to grayscale and resets to demo", async ({ page }) => {
  await page.goto("/");
  const input = page.getByLabel("Файл изображения");
  await expect(page.getByRole("button", { name: "Скачать PNG" })).toBeEnabled();

  await input.setInputFiles({ name: "test.txt", mimeType: "text/plain", buffer: Buffer.from("invalid") });
  await expect(page.getByRole("main").getByRole("alert")).toContainText("PNG, JPEG или WebP");
  await expect(page.getByText("Синтетическая сцена")).toBeVisible();

  await input.setInputFiles({ name: "wrong.png", mimeType: "image/png", buffer: Buffer.from("GIF89a") });
  await expect(page.getByRole("main").getByRole("alert")).toContainText("PNG, JPEG или WebP");

  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 3;
    canvas.height = 2;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#ff0000";
    context.fillRect(0, 0, 3, 2);
    return canvas.toDataURL().split(",")[1];
  });
  await input.setInputFiles({ name: "example.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") });
  await expect(page.getByText("example.png")).toBeVisible();
  await expect(page.getByText("3 × 2 px")).toBeVisible();
  const source = page.getByRole("img", { name: "Исходное", exact: true });
  await expect(source).toHaveJSProperty("width", 3);
  expect(await source.evaluate((canvas: HTMLCanvasElement) =>
    [...canvas.getContext("2d")!.getImageData(0, 0, 1, 1).data])).toEqual([76, 76, 76, 255]);

  await page.getByRole("combobox", { name: "Тип шума" }).click();
  await page.getByRole("option", { name: "Без шума" }).click();
  await expect(page.getByRole("slider", { name: "Интенсивность" })).toBeDisabled();
  await page.getByRole("button", { name: "Обработать", exact: true }).click();
  await expect(page.getByTestId("metric-psnr")).toHaveText("∞дБ");

  await page.getByRole("button", { name: "Открыть демосцену" }).click();
  await expect(page.getByText("Синтетическая сцена")).toBeVisible();
});

test("runs a series, draws the experiment chart and exports CSV", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Эксперименты" }).click();
  await expect(page.getByRole("heading", { name: "Сравнение фильтров" })).toBeVisible();
  await page.getByRole("button", { name: "Запустить серию" }).click();
  const table = page.getByRole("table");
  await expect(table.locator("tbody tr")).toHaveCount(16, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "График эксперимента" })).toBeVisible();
  await page.getByRole("button", { name: "Время, мс" }).click();
  await expect(page.getByRole("button", { name: "Время, мс" })).toHaveAttribute("aria-pressed", "true");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("radar-lab-window.csv");
  const csv = await readFile((await file.path())!, "utf-8");
  expect(csv.trim().split("\r\n")).toHaveLength(17);
  expect(csv).toContain('"Синтетическая сцена","impulse",42024,"median"');
});

test("mobile layout fits the viewport and methodology is keyboard dismissible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Настроить" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Обработать", exact: true })).toBeHidden();
  await toggle.click();
  await expect(page.getByRole("button", { name: "Скачать PNG" })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const preview = await page.getByRole("img", { name: "Результат", exact: true }).boundingBox();
  expect(Math.abs(preview!.height - preview!.width * 2 / 3)).toBeLessThan(3);
  await page.getByRole("button", { name: "Методика" }).click();
  await expect(page.getByRole("dialog", { name: "Методика эксперимента" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Методика" })).toBeFocused();
});

test("drag and drop scales large images and reproduces speckle with a fixed seed", async ({ page }) => {
  await page.goto("/");
  const download = page.getByRole("button", { name: "Скачать PNG" });
  await expect(download).toBeEnabled();

  const transfer = await page.evaluateHandle(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 800;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#808080";
    context.fillRect(0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Snapshot failed"))));
    const files = new DataTransfer();
    files.items.add(new File([blob], "large.png", { type: "image/png" }));
    return files;
  });
  const zone = page.getByRole("button", { name: "Загрузить изображение", exact: false });
  await zone.dispatchEvent("dragover", { dataTransfer: transfer });
  await zone.dispatchEvent("drop", { dataTransfer: transfer });
  await transfer.dispose();
  await expect(page.getByText("large.png")).toBeVisible();
  await expect(page.getByText("1024 × 512 px")).toBeVisible();
  await expect(download).toBeEnabled();

  await page.getByRole("combobox", { name: "Тип шума" }).click();
  await page.getByRole("option", { name: "Спекл-шум" }).click();
  await page.getByRole("spinbutton", { name: "Seed" }).fill("17");
  const run = page.getByRole("button", { name: "Обработать", exact: true });
  await run.click();
  await expect(page.getByText("Медиана 3×3 · Спекл-шум, 18%")).toBeVisible();

  const snapshot = () => page.getByRole("img", { name: "С шумом", exact: true }).evaluate((node) => (node as HTMLCanvasElement).toDataURL());
  const first = await snapshot();
  await run.click();
  await expect(run).toBeEnabled();
  expect(await snapshot()).toBe(first);

  await page.getByRole("spinbutton", { name: "Seed" }).fill("18");
  await run.click();
  await expect(run).toBeEnabled();
  expect(await snapshot()).not.toBe(first);
});

test("opens the reference photograph and keeps the selected series across tabs", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Загрузить снимок Сан-Франциско PIA01751" }).click();
  await expect(page.getByText("PIA01751-san-francisco.jpg", { exact: true })).toBeVisible();
  await expect(page.getByText("692 × 1024 px")).toBeVisible();
  const experiments = page.getByRole("button", { name: "Эксперименты" });
  await experiments.click();
  const resolution = page.getByRole("button", { name: /^Разрешение/ });
  await resolution.click();
  await page.getByRole("button", { name: "Запустить серию" }).click();
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(16, { timeout: 20000 });
  await page.getByRole("button", { name: "Лаборатория", exact: true }).click();
  await experiments.click();
  await expect(resolution).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /^Интенсивность/ }).click();
  await expect(page.getByText(/График и таблица относятся к предыдущей серии/)).toBeVisible();
});
