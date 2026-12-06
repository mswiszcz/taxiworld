import type { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import type { CityEvent, CityId } from "@taxiworld/shared";

const PICK_TIMEOUT_MS = 30_000;

export interface PickRequest {
  directory: string;
  id: CityId;
  day: string;
}

export type EventsHelper = EventEmitter & Pick<Worker, "terminate">;

export interface PickInHelperOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  spawn?: (request: PickRequest) => EventsHelper;
}

function spawnEventsHelper(request: PickRequest): EventsHelper {
  const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
  return new Worker(new URL("./eventsHelperThread.ts", import.meta.url), {
    execArgv: ["--import", tsx],
    workerData: request,
    name: `events-${request.id}-${request.day}`,
  });
}

export function pickInHelper(
  request: PickRequest,
  { signal, timeoutMs = PICK_TIMEOUT_MS, spawn = spawnEventsHelper }: PickInHelperOptions = {},
): Promise<CityEvent[]> {
  if (signal?.aborted) return Promise.reject(new Error("city events helper aborted"));
  return new Promise((resolve, reject) => {
    const helper = spawn(request);
    const timeout = setTimeout(() => stop(new Error("city events helper timed out")), timeoutMs);
    const abort = () => stop(new Error("city events helper aborted"));
    signal?.addEventListener("abort", abort, { once: true });
    let settled = false;

    function settle(): boolean {
      if (settled) return false;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      return true;
    }

    function stop(error: Error): void {
      if (!settle()) return;
      void helper.terminate();
      reject(error);
    }

    helper.on("message", (events: CityEvent[]) => {
      if (settle()) resolve(events);
    });
    helper.on("error", (error: Error) => stop(error));
    helper.on("exit", (code: number) =>
      stop(new Error(`city events helper exited with code ${code} before a result`)),
    );
  });
}
