"use client";

import { useMemo, useState } from "react";
import { Activity, ChartNoAxesColumnIncreasing } from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { FILTERS, type ExperimentRow, type Sweep } from "../lib/model";
import { number } from "./ui";

const SERIES = [
  { id: "reference", label: "Исходное", color: "#677369" },
  { id: "noisy", label: "С шумом", color: "#446684" },
  { id: "filtered", label: "Результат", color: "#a83e20" },
] as const;
type SeriesId = (typeof SERIES)[number]["id"];

const TICK = { fill: "var(--muted)", fontFamily: "var(--mono)", fontSize: 12 };
const TOOLTIP = {
  backgroundColor: "var(--surface-raised)", border: "1px solid var(--line-strong)",
  borderRadius: "9px", fontFamily: "var(--font)", color: "var(--text)", fontSize: "13px",
};

export function Histogram({ histograms }: { histograms?: [number[], number[], number[]] }) {
  const [hidden, setHidden] = useState<SeriesId[]>([]);
  const data = useMemo(() => {
    if (!histograms) return [];
    const totals = histograms.map((bins) => bins.reduce((sum, value) => sum + value, 0));
    return Array.from({ length: 64 }, (_, i) => {
      const start = i * 4;
      const [reference, noisy, filtered] = histograms.map((bins, index) =>
        100 * (bins[start] + bins[start + 1] + bins[start + 2] + bins[start + 3]) / totals[index]);
      return { start, reference, noisy, filtered };
    });
  }, [histograms]);

  return (
    <section className="panel histogram-panel" aria-labelledby="histogram-title">
      <div className="panel-heading histogram-heading">
        <div>
          <h2 id="histogram-title"><ChartNoAxesColumnIncreasing size={17} />Гистограмма яркости</h2>
          <p>Доля пикселей по диапазонам яркости</p>
        </div>
        <div className="chart-legend" aria-label="Ряды гистограммы">
          {SERIES.map(({ id, color, label }) => (
            <button key={id} type="button" aria-pressed={!hidden.includes(id)} style={{ "--series": color } as React.CSSProperties}
              onClick={() => setHidden((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])}>
              <span />{label}
            </button>
          ))}
        </div>
      </div>
      {data.length > 0 ? (
        <div className="histogram-chart" aria-label="График распределения яркости">
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 700, height: 200 }}>
            <AreaChart data={data} margin={{ left: 0, right: 14, top: 4, bottom: 6 }}>
              <defs>
                {SERIES.map(({ id, color }) => (
                  <linearGradient key={id} id={`hist-${id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={color} stopOpacity={0.025} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid stroke="var(--line)" strokeDasharray="4 5" vertical={false} />
              <XAxis dataKey="start" type="number" domain={[0, 255]} ticks={[0, 64, 128, 192, 255]} tick={TICK} tickLine={false} axisLine={false} tickMargin={9} />
              <YAxis width={38} tick={TICK} tickFormatter={(value) => `${value}%`} tickLine={false} axisLine={false} tickCount={5} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP} labelStyle={{ color: "var(--text)" }}
                labelFormatter={(start) => `Яркость ${start}–${Number(start) + 3}`}
                formatter={(value) => `${number(Number(value), 2)}%`} />
              {SERIES.map(({ id, color, label }) => (
                <Area key={id} hide={hidden.includes(id)} type="linear" dataKey={id} name={label} stroke={color} strokeWidth={1.8}
                  fill={`url(#hist-${id})`} isAnimationActive={false} />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : <div className="chart-empty">График появится после обработки</div>}
    </section>
  );
}

export function ExperimentChart({ rows, sweep }: { rows: ExperimentRow[]; sweep: Sweep }) {
  const [metric, setMetric] = useState<"psnr" | "ssim" | "mse" | "duration">(sweep === "resolution" ? "duration" : "psnr");
  const options = [
    { id: "psnr", label: "PSNR, дБ" }, { id: "ssim", label: "SSIM" },
    { id: "mse", label: "MSE" }, { id: "duration", label: "Время, мс" },
  ] as const;
  const grouped = new Map<number, Record<string, string | number | null>>();
  for (const row of rows) {
    const current = grouped.get(row.point) ?? { label: row.label };
    const value = metric === "duration" ? row.duration : row.after[metric];
    current[row.filter] = Number.isFinite(value) ? value : null;
    grouped.set(row.point, current);
  }
  const data = [...grouped.values()];
  const infinite = metric === "psnr" && rows.some((row) => row.after.psnr === Infinity);

  return (
    <section className="panel experiment-chart-panel">
      <div className="panel-heading experiment-chart-heading">
        <h2><Activity size={18} />График эксперимента</h2>
        <div className="segmented chart-metric">
          {options.map(({ id, label }) => <button key={id} aria-pressed={metric === id} onClick={() => setMetric(id)}>{label}</button>)}
        </div>
      </div>
      <div className="experiment-chart">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 700, height: 250 }}>
          <LineChart data={data} margin={{ top: 8, right: 23, bottom: 3, left: 0 }}>
            <CartesianGrid stroke="var(--line)" strokeDasharray="4 5" vertical={false} />
            <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis width={47} tick={TICK} tickLine={false} axisLine={false} tickFormatter={(value) => number(value, Math.abs(value) < 2 && value !== 0 ? 2 : 0)} />
            <Tooltip contentStyle={TOOLTIP} labelStyle={{ color: "var(--text)" }} formatter={(value) => number(Number(value), metric === "ssim" ? 4 : 2)} />
            {FILTERS.map(({ id, name, color }) => <Line key={id} type="linear" dataKey={id} name={name} stroke={color} strokeWidth={2}
              dot={{ r: 4, strokeWidth: 2, fill: "var(--surface)" }} activeDot={{ r: 6 }} isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {infinite && <p className="chart-note">Значения PSNR = ∞ при MSE = 0 приведены в таблице.</p>}
      <div className="chart-legend experiment-legend">
        {FILTERS.map(({ id, name, color }) => <span key={id} style={{ "--series": color } as React.CSSProperties}><i />{name}</span>)}
      </div>
    </section>
  );
}
