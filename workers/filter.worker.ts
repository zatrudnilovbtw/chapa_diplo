import { processFrame, runExperiment } from "../lib/experiment.ts";
import type { WorkerReply, WorkerRequest } from "../lib/model.ts";

const worker = self as unknown as {
  postMessage: (message: WorkerReply, transfer?: Transferable[]) => void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

worker.onmessage = ({ data }) => {
  const { id, frame, settings } = data;
  try {
    if (data.kind === "process") {
      const result = processFrame(frame, settings);
      worker.postMessage({ id, kind: "process", result }, [result.noisy.pixels.buffer, result.filtered.pixels.buffer]);
    } else {
      const rows = runExperiment(frame, settings, data.sweep, (completed, total) => {
        worker.postMessage({ id, kind: "progress", completed, total });
      });
      worker.postMessage({ id, kind: "experiment", rows });
    }
  } catch (error) {
    worker.postMessage({ id, kind: "error", error: error instanceof Error ? error.message : "Ошибка обработки." });
  }
};
