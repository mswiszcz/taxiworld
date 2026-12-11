import type { CityEvent, CityId, GameplayMessage } from "@taxiworld/shared";
import type { CatalogState } from "../../ads/catalog.ts";
import type { AdBonusClaim } from "../adBonusStore.ts";
import type { CabProfile } from "../cab.ts";
import type { ShiftOutcome } from "../progress.ts";
import type { RoundResult } from "../simulation.ts";
import type { HostedCab, HostedWorldOptions, LostReason } from "./types.ts";

export type WorldId = string;
export type ConnectionId = number;
export type RoundRequestId = number;

export type WorkerWorldOptions = Pick<
  HostedWorldOptions,
  "day" | "botTarget" | "party" | "mood" | "hotShift" | "adBonus"
>;

export interface WorkerInit {
  cityDirectory: string;
  catalog: CatalogState;
}

export type ToWorkerItem =
  | {
      t: "create";
      wid: WorldId;
      city: CityId;
      options: WorkerWorldOptions;
      events: CityEvent[];
    }
  | { t: "prewarm"; city: CityId; day: string; events: CityEvent[] }
  | { t: "add"; wid: WorldId; cid: ConnectionId; profile: CabProfile }
  | { t: "disconnect"; wid: WorldId; cid: ConnectionId; id: string }
  | { t: "raw"; wid: WorldId; id: string; raw: string }
  | { t: "msg"; wid: WorldId; id: string; message: GameplayMessage }
  | { t: "startRound"; wid: WorldId; rid: RoundRequestId; humans: readonly string[] }
  | { t: "start" | "destroy"; wid: WorldId }
  | { t: "catalog"; catalog: CatalogState }
  | { t: "shutdown" };

export interface ToWorkerBatch {
  t: "batch";
  items: ToWorkerItem[];
}

export interface WorldLoad {
  wid: WorldId;
  tickMeanMs: number;
}

export interface WorldStats extends WorldLoad {
  city: CityId;
  humans: number;
  bots: number;
  tickP50Ms: number;
  tickP95Ms: number;
  tickMaxMs: number;
  overruns: number;
  ticksPerSecond: number;
}

export type LogLevel = "error" | "warn" | "info";

export interface SerializedError {
  name: string;
  message: string;
  stack?: string;
}

export type FromWorkerItem =
  | { t: "ready"; wid: WorldId }
  | { t: "lost"; wid: WorldId; reason: LostReason; error?: SerializedError }
  | { t: "frame"; cid: ConnectionId; json: string; drop: boolean }
  | { t: "binFrame"; cid: ConnectionId; bytes: Uint8Array<ArrayBuffer>; drop: boolean }
  | { t: "bad"; cid: ConnectionId; text: string }
  | { t: "shift"; outcome: ShiftOutcome }
  | { t: "adBonus"; token: string; claim: AdBonusClaim }
  | { t: "impression"; playerId: string; city: CityId; slotId: number; campaignId: string }
  | { t: "cabLeft"; wid: WorldId; cid: ConnectionId; id: string }
  | { t: "empty"; wid: WorldId }
  | { t: "roundStarted"; wid: WorldId; rid: RoundRequestId; startTick: number }
  | { t: "roundFailed"; wid: WorldId; rid: RoundRequestId; message: string }
  | { t: "roundEnd"; wid: WorldId; result: RoundResult }
  | { t: "cabs"; wid: WorldId; cabs: readonly (HostedCab & { id: string })[] }
  | {
      t: "stats";
      eventLoopUtilization: number;
      worlds: readonly WorldLoad[];
      details?: readonly WorldStats[];
    }
  | {
      t: "log";
      level: LogLevel;
      message: string;
      details: Record<string, unknown>;
      err?: SerializedError;
    }
  | { t: "drained" };

export interface FromWorkerBatch {
  t: "batch";
  sentAt: number;
  items: FromWorkerItem[];
}
