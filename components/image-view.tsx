"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ScanLine } from "lucide-react";
import { Dialog } from "radix-ui";
import { paintFrame } from "../lib/browser-image";
import { clamp } from "../lib/filters";
import { equivalentLooks } from "../lib/metrics";
import type { Frame, Region } from "../lib/model";
import { CloseDialog, number } from "./ui";

export function FrameCanvas({ frame, label, className }: { frame?: Frame; label: string; className?: string }) {
  const node = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (node.current && frame) paintFrame(node.current, frame);
  }, [frame]);

  if (!frame) return <div className="frame-empty"><ScanLine size={25} /> <span>Нет изображения</span></div>;
  return <canvas ref={node} className={className} role="img" aria-label={label} />;
}

function centeredRegion(frame: Frame): Region {
  const width = Math.max(1, Math.round(frame.width * 0.15));
  const height = Math.max(1, Math.round(frame.height * 0.15));
  return { width, height, x: Math.floor((frame.width - width) / 2), y: Math.floor((frame.height - height) / 2) };
}

export function RegionDialog({ frame, result }: { frame: Frame; result: [Frame, Frame] }) {
  const [region, setRegion] = useState(() => centeredRegion(frame));
  const anchor = useRef<{ x: number; y: number } | null>(null);
  const pointerPosition = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp(Math.floor((event.clientX - bounds.left) * frame.width / bounds.width), 0, frame.width - 1),
      y: clamp(Math.floor((event.clientY - bounds.top) * frame.height / bounds.height), 0, frame.height - 1),
    };
  };

  const changeRegion = (event: PointerEvent<HTMLDivElement>) => {
    if (!anchor.current) return;
    const point = pointerPosition(event);
    setRegion({
      x: Math.min(point.x, anchor.current.x),
      y: Math.min(point.y, anchor.current.y),
      width: Math.abs(point.x - anchor.current.x) + 1,
      height: Math.abs(point.y - anchor.current.y) + 1,
    });
  };

  const moveRegion = (event: KeyboardEvent<HTMLDivElement>) => {
    const directions: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    setRegion(({ x, y, width, height }) => ({
      x: clamp(x + direction[0] * step, 0, frame.width - width),
      y: clamp(y + direction[1] * step, 0, frame.height - height),
      width, height,
    }));
  };

  return (
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog-content">
        <CloseDialog />
        <Dialog.Title>Оценка ENL</Dialog.Title>
        <Dialog.Description>
          Выделите однородный участок перетаскиванием. Клавиши со стрелками перемещают выделение.
          На 8-битном кадре ENL служит ориентиром для сравнения.
        </Dialog.Description>
        <div className="roi-image" tabIndex={0} onKeyDown={moveRegion}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            anchor.current = pointerPosition(event);
            changeRegion(event);
          }}
          onPointerMove={changeRegion}
          onPointerUp={(event) => { changeRegion(event); anchor.current = null; }}
          onPointerCancel={() => { anchor.current = null; }}>
          <FrameCanvas frame={frame} label="Исходный кадр для выбора области ENL" />
          <div className="roi-region" style={{
            left: `${region.x * 100 / frame.width}%`, top: `${region.y * 100 / frame.height}%`,
            width: `${region.width * 100 / frame.width}%`, height: `${region.height * 100 / frame.height}%`,
          }} />
        </div>
        <div className="roi-meta">
          <span className="mono">x {region.x} · y {region.y} · {region.width} × {region.height} px</span>
          <button className="button compact" onClick={() => setRegion(centeredRegion(frame))}>По центру</button>
        </div>
        <div className="roi-results">
          {[frame, ...result].map((item, index) => {
            const value = equivalentLooks(item, region);
            return <div key={index}><span>{["Исходное", "С шумом", "После фильтра"][index]}</span><strong className="mono">{value === null ? "—" : number(value, 2)}</strong></div>;
          })}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
