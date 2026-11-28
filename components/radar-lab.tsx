"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type DragEvent } from "react";
import {
  Activity, Aperture, ArrowDownToLine, Binary, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, Columns3,
  Crosshair, FlaskConical, ImageIcon, Layers3, Maximize, Play, Radar, RotateCcw,
  Scan, SlidersHorizontal, SplitSquareHorizontal, UploadCloud, Waves,
} from "lucide-react";
import exampleImage from "../test-images/PIA01751-san-francisco.jpg";
import { Dialog } from "radix-ui";
import { downloadFrame, readImage } from "../lib/browser-image";
import { createDemo } from "../lib/demo";
import {
  DEFAULT_SETTINGS, KERNELS, NOISES, type Frame, type ProcessingResult,
  type Settings, type Sweep, type WorkerReply, type WorkerRequest,
} from "../lib/model";
import { Histogram } from "./charts";
import { Experiments, type CompletedExperiment } from "./experiment";
import { FrameCanvas, RegionDialog } from "./image-view";
import { CloseDialog, MethodDialog, number, Picker } from "./ui";

const DEMO_SOURCE = { name: "Синтетическая сцена", demo: true };
const PREVIEWS = [
  { label: "Исходное", detail: "Эталон эксперимента", color: "var(--reference)" },
  { label: "С шумом", detail: "Вход фильтра", color: "var(--purple)" },
  { label: "Результат", detail: "Медианный фильтр", color: "var(--accent)" },
];
const METRICS = [
  { key: "mse", label: "MSE", icon: Crosshair, digits: 2, unit: "", info: "Среднеквадратическая ошибка" },
  { key: "psnr", label: "PSNR", icon: Activity, digits: 2, unit: "дБ", info: "Пиковое отношение сигнала к шуму" },
  { key: "ssim", label: "SSIM", icon: Layers3, digits: 4, unit: "", info: "Индекс структурного сходства" },
  { key: "duration", label: "Время", icon: Clock3, digits: 1, unit: "мс", info: "Время работы медианного фильтра" },
] as const;

function Comparison({ frame, result, pending }: { frame: Frame | null; result: ProcessingResult | null; pending: boolean }) {
  const [view, setView] = useState<"grid" | "split">("grid");
  const [split, setSplit] = useState(50);
  const [expanded, setExpanded] = useState<number | null>(null);
  const expandButton = useRef<HTMLButtonElement | null>(null);
  const frames = [frame ?? undefined, result?.noisy, result?.filtered];
  const appliedNoise = NOISES.find(({ id }) => id === result?.settings.noise);

  return (
    <section className="panel comparison-panel" aria-labelledby="comparison-title">
      <div className="panel-heading comparison-heading">
        <div>
          <h2 id="comparison-title"><Scan size={18} />Сравнение изображений</h2>
          <p>{result ? `Медиана ${result.settings.kernel}×${result.settings.kernel} · ${appliedNoise?.name}${result.settings.noise === "none" ? "" : `, ${result.settings.intensity}%`}` : "Исходный кадр, шум и результат фильтрации"}</p>
        </div>
        <div className="segmented view-toggle" role="group" aria-label="Вид сравнения">
          <button aria-label="Три кадра" title="Три кадра" aria-pressed={view === "grid"} onClick={() => setView("grid")}><Columns3 size={17} /></button>
          <button aria-label="Шторка сравнения" title="Шторка сравнения" aria-pressed={view === "split"} onClick={() => setView("split")} disabled={!result}><SplitSquareHorizontal size={17} /></button>
        </div>
      </div>
      {pending && result && <div className="pending-note">Показан предыдущий результат. Обработайте кадр, чтобы применить новые параметры.</div>}
      {view === "split" && result ? (
        <div className="split-view" style={{ "--split": `${split}%` } as CSSProperties}>
          <div className="split-canvas">
            <FrameCanvas frame={result.noisy} label="Кадр с шумом" />
            <div className="split-reveal"><FrameCanvas frame={result.filtered} label="Кадр после фильтрации" /></div>
            <span className="split-rule" />
            <span className="split-handle"><SplitSquareHorizontal size={20} /></span>
            <span className="split-label left">Результат</span><span className="split-label right">С шумом</span>
          </div>
          <input aria-label="Положение шторки" type="range" min="0" max="100" value={split} onChange={(event) => setSplit(Number(event.target.value))} />
        </div>
      ) : (
        <div className="preview-grid">
          {PREVIEWS.map(({ label, detail, color }, index) => (
            <article className={`preview-card preview-${index}`} style={{ "--frame-color": color } as CSSProperties} key={label}>
              <div className="preview-header">
                <div><span className="preview-dot" />{label}</div>
                <button className="icon-button small-icon" aria-label={`Увеличить: ${label}`} disabled={!frames[index]} onClick={(event) => {
                  expandButton.current = event.currentTarget;
                  setExpanded(index);
                }}><Maximize size={14} /></button>
              </div>
              <div className="preview-picture">
                <FrameCanvas frame={frames[index]} label={label} />
              </div>
              <div className="preview-caption"><span>{detail}</span><span className="mono">8 bit</span></div>
            </article>
          ))}
        </div>
      )}
      <Dialog.Root open={expanded !== null} onOpenChange={(open) => { if (!open) setExpanded(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog-content frame-dialog" onCloseAutoFocus={(event) => {
            event.preventDefault();
            expandButton.current?.focus();
          }}>
            <CloseDialog />
            <Dialog.Title>{expanded === null ? "Просмотр изображения" : PREVIEWS[expanded].label}</Dialog.Title>
            <Dialog.Description>{frame ? `${frame.width} × ${frame.height} px · оттенки серого` : "Кадр"}</Dialog.Description>
            {expanded !== null && <FrameCanvas frame={frames[expanded]} label={PREVIEWS[expanded].label} />}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}

function Quality({ frame, result }: { frame: Frame | null; result: ProcessingResult | null }) {
  return (
    <section className="quality-section" aria-labelledby="quality-title">
      <div className="quality-heading">
        <h2 id="quality-title"><Activity size={18} />Метрики качества</h2>
        <Dialog.Root>
          <Dialog.Trigger className="text-button" disabled={!frame || !result}><Crosshair size={15} />Оценить ENL</Dialog.Trigger>
          {frame && result && <RegionDialog frame={frame} result={[result.noisy, result.filtered]} />}
        </Dialog.Root>
      </div>
      <div className="metrics-grid">
        {METRICS.map(({ key, label, icon: Icon, digits, unit, info }) => {
          const value = result ? (key === "duration" ? result.duration : result.after[key]) : null;
          const before = result && key !== "duration" ? result.before[key] : null;
          const delta = before !== null && value !== null && value !== before ? value - before : 0;
          const favorable = key === "mse" ? delta < 0 : delta > 0;
          const isMeasurable = Number.isFinite(delta) && Math.abs(delta) >= 0.5 * 10 ** -digits;
          const secondary = key === "duration" ? "Только фильтрация" : before === null ? "Относительно эталона" : `До: ${number(before, digits)}`;
          return (
            <article key={key} className="metric-card">
              <div className="metric-top"><span className="metric-icon"><Icon size={16} /></span><h3 title={info}>{label}</h3></div>
              <div className="metric-value mono" data-testid={`metric-${key}`}>{value === null ? "—" : number(value, digits)}{unit && <small>{unit}</small>}</div>
              <div className="metric-foot">
                <span>{secondary}</span>
                {key !== "duration" && isMeasurable && <span className={`metric-delta ${favorable ? "improved" : "degraded"}`} title="Изменение после фильтрации">{delta > 0 ? "+" : ""}{number(delta, digits)}</span>}
              </div>
              {key === "mse" && result && <div className="rmse">RMSE <span className="mono">{number(result.after.rmse, 2)}</span></div>}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function RadarLab() {
  const [tab, setTab] = useState<"lab" | "experiment">("lab");
  const [controlsOpen, setControlsOpen] = useState(false);
  const [sweep, setSweep] = useState<Sweep>("window");
  const [source, setSource] = useState(DEMO_SOURCE);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [result, setResult] = useState<ProcessingResult | null>(null);
  const [experiment, setExperiment] = useState<CompletedExperiment | null>(null);
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null);
  const [busy, setBusy] = useState<"loading" | "process" | "experiment" | null>("loading");
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const worker = useRef<Worker | null>(null);
  const request = useRef(0);
  const experimentContext = useRef<Omit<CompletedExperiment, "rows"> | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const send = useCallback((kind: "process" | Sweep, current: Frame, configuration: Settings, name: string) => {
    setError(null);
    setBusy(kind === "process" ? "process" : "experiment");
    if (kind !== "process") {
      setProgress(null);
      experimentContext.current = { settings: configuration, sweep: kind, source: name };
    }
    const id = ++request.current;
    try {
      if (!worker.current) {
        const instance = new Worker(new URL("../workers/filter.worker.ts", import.meta.url));
        worker.current = instance;
        instance.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
          if (data.id !== request.current) return;
          if (data.kind === "progress") {
            setProgress({ completed: data.completed, total: data.total });
            return;
          }
          setBusy(null);
          if (data.kind === "process") setResult(data.result);
          if (data.kind === "experiment" && experimentContext.current) setExperiment({ ...experimentContext.current, rows: data.rows });
          if (data.kind === "error") setError(data.error);
        };
        instance.onerror = () => {
          if (worker.current !== instance) return;
          instance.terminate();
          worker.current = null;
          setBusy(null);
          setError("Вычислительный модуль остановился. Попробуйте запустить обработку снова.");
        };
      }
      const copy = { ...current, pixels: current.pixels.slice() };
      const message: WorkerRequest = {
        id, frame: copy, settings: configuration,
        ...(kind === "process" ? { kind } : { kind: "experiment", sweep: kind }),
      };
      worker.current.postMessage(message, [copy.pixels.buffer]);
    } catch {
      setBusy(null);
      setError("Не удалось запустить вычисления. Проверьте поддержку Web Workers.");
    }
  }, []);

  useEffect(() => {
    const demo = createDemo();
    setFrame(demo);
    send("process", demo, DEFAULT_SETTINGS, DEMO_SOURCE.name);
    return () => {
      request.current++;
      worker.current?.terminate();
      worker.current = null;
    };
  }, [send]);

  function replaceSource(next: Frame, image: typeof DEMO_SOURCE, configuration: Settings) {
    setFrame(next);
    setSource(image);
    setResult(null);
    setExperiment(null);
    send("process", next, configuration, image.name);
  }

  async function load(file?: File | "example") {
    if (!file || busy) return;
    setError(null);
    setBusy("loading");
    try {
      let image: File;
      if (file === "example") {
        const response = await fetch(exampleImage.src);
        if (!response.ok) throw new Error("Не удалось загрузить снимок Сан-Франциско.");
        image = new File([await response.blob()], "PIA01751-san-francisco.jpg", { type: "image/jpeg" });
      } else {
        image = file;
      }
      const next = await readImage(image);
      replaceSource(next, { name: image.name, demo: false }, settings);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка загрузки.");
      setBusy(null);
    }
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void load(event.dataTransfer.files[0]);
  }

  const pending = !!result && Object.entries(settings).some(([key, value]) => result.settings[key as keyof Settings] !== value);

  return (
    <>
      <header className="topbar">
        <div className="shell topbar-inner">
          <button className="brand" onClick={() => setTab("lab")} aria-label="Radar Lab — лаборатория">
            <span className="brand-mark"><Radar size={24} strokeWidth={1.8} /></span>
            <span>Radar<span className="brand-accent">Lab</span></span>
          </button>
          <nav className="topnav" aria-label="Режим работы">
            <button aria-current={tab === "lab" ? "page" : undefined} onClick={() => setTab("lab")}><Aperture size={17} />Лаборатория</button>
            <button aria-current={tab === "experiment" ? "page" : undefined} onClick={() => setTab("experiment")}><FlaskConical size={17} />Эксперименты</button>
          </nav>
          <MethodDialog />
        </div>
      </header>

      <main className="shell main-shell">
        <div className="hero">
          <div className="hero-copy">
            <h1>{tab === "lab" ? "Медианная фильтрация" : "Сравнение фильтров"}</h1>
            <p>{tab === "lab" ? "Подавление шума на радиолокационном изображении." : "Исследуйте, как шум, размер окна и разрешение влияют на результат."}</p>
          </div>
          <button className="sample-image" disabled={!!busy} onClick={() => void load("example")} aria-label="Загрузить снимок Сан-Франциско PIA01751">
            <img src={exampleImage.src} alt="" width={692} height={1024} />
            <span className="sample-caption"><span><small>NASA/JPL · PIA01751</small>Сан-Франциско</span><span>Открыть ↗</span></span>
          </button>
        </div>

        <div className="workspace">
          <aside className="panel control-panel" aria-labelledby="settings-title">
            <div className="control-heading">
              <span className="control-icon"><SlidersHorizontal size={18} /></span>
              <h2 id="settings-title">Параметры</h2>
              <button className="control-toggle" aria-expanded={controlsOpen} aria-controls="control-fields"
                onClick={() => setControlsOpen(!controlsOpen)}>
                {controlsOpen ? "Свернуть" : "Настроить"}<ChevronDown size={15} />
              </button>
            </div>
            <div id="control-fields" className="control-fields" data-open={controlsOpen}>
              <fieldset>
                <legend><ImageIcon size={16} />Входное изображение</legend>
                <input ref={input} className="sr-only" tabIndex={-1} type="file" aria-label="Файл изображения" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                  onChange={(event) => { void load(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
                <button type="button" className={`dropzone ${dragging ? "dragging" : ""}`} disabled={!!busy}
                  onClick={() => input.current?.click()}
                  onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={drop}>
                  <span className="upload-icon"><UploadCloud size={21} /></span>
                  <strong>Загрузить изображение</strong>
                  <small>PNG, JPEG, WebP · до 25 МБ</small>
                </button>
                <div className="source-file">
                  <div className="source-icon"><ImageIcon size={17} /></div>
                  <div className="source-text"><strong title={source.name}>{source.name}</strong><small className="mono">{frame ? `${frame.width} × ${frame.height} px` : "—"}</small></div>
                  {source.demo ? <Check className="source-check" size={16} /> : <button className="icon-button small-icon" aria-label="Открыть демосцену" disabled={!!busy}
                    onClick={() => replaceSource(createDemo(), DEMO_SOURCE, settings)}><RotateCcw size={15} /></button>}
                </div>
              </fieldset>

              <fieldset>
                <legend><Waves size={16} />Модель шума</legend>
                <Picker label="Тип шума" value={settings.noise} options={NOISES} disabled={!!busy} onChange={(noise) => setSettings({ ...settings, noise })} />
                <div className="slider-label"><label htmlFor="intensity">Интенсивность</label><output htmlFor="intensity" className="mono">{settings.noise === "none" ? "—" : `${settings.intensity}%`}</output></div>
                <input id="intensity" className="intensity-slider" type="range" min="0" max="50" value={settings.intensity}
                  style={{ "--fill": `${settings.noise === "none" ? 0 : settings.intensity * 2}%` } as CSSProperties}
                  disabled={!!busy || settings.noise === "none"}
                  onChange={(event) => setSettings({ ...settings, intensity: Number(event.target.value) })} />
                <div className="range-ends mono"><span>0%</span><span>50%</span></div>
                <div className="seed-row">
                  <label htmlFor="seed" title="Число для воспроизведения случайного шума"><Binary size={15} />Seed</label>
                  <input id="seed" className="mono" type="number" min={0} max={4294967295} value={settings.seed} disabled={!!busy || settings.noise === "none"} onChange={(event) => {
                    const next = Math.trunc(Number(event.target.value));
                    setSettings({ ...settings, seed: Math.min(4294967295, Math.max(0, next)) });
                  }} />
                  <button className="icon-button small-icon" aria-label="Сгенерировать новый seed" title="Сгенерировать новый seed" disabled={!!busy || settings.noise === "none"} onClick={() => setSettings({ ...settings, seed: crypto.getRandomValues(new Uint32Array(1))[0] })}><RotateCcw size={14} /></button>
                </div>
              </fieldset>

              <fieldset>
                <legend><Layers3 size={16} />Размер окна</legend>
                <div className="kernel-grid" role="group" aria-label="Размер окна">
                  {KERNELS.map((kernel) => <button type="button" key={kernel} className="mono" aria-pressed={settings.kernel === kernel} disabled={!!busy}
                    onClick={() => setSettings({ ...settings, kernel })}>{kernel}×{kernel}</button>)}
                </div>
                {tab === "experiment" && <p className="window-hint">В серии по размеру окна используются все четыре значения.</p>}
              </fieldset>

              <div className="control-actions">
                <button className="button primary process-button" disabled={!frame || !!busy} onClick={() => {
                  if (frame) { setTab("lab"); send("process", frame, settings, source.name); }
                }}>
                  {busy === "process" ? <span className="spinner" /> : <Play size={17} fill="currentColor" />}
                  {busy === "process" ? "Обработка…" : "Обработать"}
                </button>
                <button className="button download-button" disabled={!result || !!busy} onClick={async () => {
                  if (result) {
                    const name = source.demo ? "radar-demo" : source.name.replace(/\.[^.]+$/, "");
                    try {
                      await downloadFrame(result.filtered, `${name}-median-${result.settings.kernel}x${result.settings.kernel}.png`);
                    } catch {
                      setError("Не удалось сохранить PNG. Попробуйте ещё раз.");
                    }
                  }
                }}><ArrowDownToLine size={17} />Скачать PNG</button>
              </div>
            </div>
          </aside>

          <div className="main-content">
            {error && <div className="error-banner" role="alert"><CircleHelp size={18} /><span>{error}</span></div>}
            {tab === "lab" ? (
              <>
                <Comparison frame={frame} result={result} pending={pending} />
                <Quality frame={frame} result={result} />
                <Histogram histograms={result?.histograms} />
              </>
            ) : (
              <Experiments sweep={sweep} setSweep={setSweep} settings={settings} disabled={!frame || !!busy} busy={busy === "experiment"} result={experiment} progress={progress} run={(sweep) => {
                if (frame) send(sweep, frame, settings, source.name);
              }} />
            )}
          </div>
        </div>
        <footer className="footer">
          <span><Radar size={15} />RadarLab <ChevronRight size={13} /> Цифровая обработка изображений</span>
          <span className="local-status"><i />Вычисления в браузере</span>
        </footer>
      </main>
    </>
  );
}
