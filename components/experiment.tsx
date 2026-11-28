"use client";

import { Download, FlaskConical, Layers3, MoveHorizontal, Play, Scan, Table2 } from "lucide-react";
import { downloadBlob } from "../lib/browser-image";
import { experimentCsv } from "../lib/experiment";
import { FILTERS, NOISES, type ExperimentRow, type Settings, type Sweep } from "../lib/model";
import { ExperimentChart } from "./charts";
import { number } from "./ui";

export interface CompletedExperiment {
  rows: ExperimentRow[];
  settings: Settings;
  sweep: Sweep;
  source: string;
}

const SWEEPS = [
  { id: "window", name: "Размер окна", icon: Layers3, detail: "3×3, 5×5, 7×7, 9×9" },
  { id: "intensity", name: "Интенсивность", icon: MoveHorizontal, detail: "5%, 10%, 20%, 30%, 40%" },
  { id: "resolution", name: "Разрешение", icon: Scan, detail: "25%, 50%, 75%, 100% кадра" },
] as const;

export function Experiments({ sweep, setSweep, run, progress, result, disabled, busy, settings }: {
  sweep: Sweep;
  setSweep: (sweep: Sweep) => void;
  run: (sweep: Sweep) => void;
  progress: { completed: number; total: number } | null;
  result: CompletedExperiment | null;
  disabled: boolean;
  busy: boolean;
  settings: Settings;
}) {
  const stale = result && (result.sweep !== sweep || result.settings.noise !== settings.noise
    || (settings.noise !== "none" && (result.settings.seed !== settings.seed
      || (sweep !== "intensity" && result.settings.intensity !== settings.intensity)))
    || (sweep !== "window" && result.settings.kernel !== settings.kernel));
  const unsupported = settings.noise === "none" && sweep === "intensity";

  return (
    <div className="experiment-space">
      <section className="panel experiment-controls">
        <div className="panel-heading">
          <div>
            <h2><FlaskConical size={18} />Серия испытаний</h2>
            <p>Сравните медианный, усредняющий, гауссов и фильтр Ли на одном кадре.</p>
          </div>
          <button className="button primary experiment-run" onClick={() => run(sweep)} disabled={disabled || unsupported}>
            <Play size={17} fill="currentColor" />Запустить серию
          </button>
        </div>
        <div className="sweep-grid" role="group" aria-label="Параметр эксперимента">
          {SWEEPS.map(({ id, name, detail, icon: Icon }) => (
            <button key={id} type="button" className="sweep-option" aria-pressed={id === sweep} disabled={busy} onClick={() => setSweep(id)}>
              <Icon size={18} /><span><strong>{name}</strong><small>{detail}</small></span>
            </button>
          ))}
        </div>
        {unsupported && <p className="inline-note">Выберите тип шума, чтобы изменять его интенсивность.</p>}
        {busy && (
          <div className="progress-block" role="status">
            <span>{progress ? `Обработано ${progress.completed} из ${progress.total}` : "Подготовка серии…"}</span>
            <progress aria-label="Выполнение эксперимента" value={progress?.completed ?? 0} max={progress?.total ?? 1} />
          </div>
        )}
      </section>
      {result ? (
        <>
          {stale && <p className="pending-note" role="status">График и таблица относятся к предыдущей серии. Запустите серию с выбранными параметрами.</p>}
          <ExperimentChart key={result.sweep} rows={result.rows} sweep={result.sweep} />
          <section className="panel experiment-results">
            <div className="panel-heading">
              <div>
                <h2><Table2 size={17} />Результаты испытаний</h2>
                <p>{SWEEPS.find(({ id }) => id === result.sweep)?.name} · {result.rows.length} запусков · seed {result.settings.seed}</p>
              </div>
              <button className="button compact" onClick={() => downloadBlob(
                new Blob(["\uFEFF", experimentCsv(result.rows, result.settings, result.source)], { type: "text/csv;charset=utf-8" }),
                `radar-lab-${result.sweep}.csv`,
              )}><Download size={16} />CSV</button>
            </div>
            <div className="table-scroll">
              <table>
                <caption className="sr-only">Метрики после фильтрации. PSNR до фильтрации приведён для сравнения.</caption>
                <thead><tr><th>Фильтр</th><th>Окно</th><th>Шум</th><th>Размер</th><th>MSE</th><th>RMSE</th><th>PSNR до, дБ</th><th>PSNR после, дБ</th><th>SSIM</th><th>мс</th></tr></thead>
                <tbody>
                  {result.rows.map((row) => (
                    <tr key={`${row.point}-${row.filter}`}>
                      <th scope="row">{FILTERS.find(({ id }) => id === row.filter)?.name}</th>
                      <td>{row.kernel}×{row.kernel}</td><td>{row.intensity}%</td><td>{row.width}×{row.height}</td>
                      <td>{number(row.after.mse, 2)}</td><td>{number(row.after.rmse, 2)}</td>
                      <td>{number(row.before.psnr, 2)}</td><td>{number(row.after.psnr, 2)}</td>
                      <td>{number(row.after.ssim, 4)}</td><td>{number(row.duration, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="table-footnote">{result.source} · {NOISES.find(({ id }) => id === result.settings.noise)?.name}</p>
          </section>
        </>
      ) : (
        <section className="panel experiment-empty">
          <div className="empty-icon"><FlaskConical size={25} /></div>
          <h2>Здесь появятся результаты</h2>
          <p>Выберите параметр серии и запустите сравнение.</p>
        </section>
      )}
    </div>
  );
}
