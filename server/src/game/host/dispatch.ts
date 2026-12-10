import type { FastifyBaseLogger } from "fastify";
import type { ImpressionRecorder } from "../../ads/types.ts";
import type { AdBonusStore } from "../adBonusStore.ts";
import type { ShiftSink } from "../progress.ts";
import type { FromWorkerBatch, LogLevel, SerializedError, WorldId } from "./protocol.ts";
import type { ConnectionRegistry, RemoteWorld } from "./remoteWorld.ts";

export interface WorkerEffects {
  shifts: ShiftSink;
  adBonus: Pick<AdBonusStore, "save">;
  impressions: ImpressionRecorder;
  log: Pick<FastifyBaseLogger, LogLevel>;
}

export function dispatchWorkerBatch(
  batch: FromWorkerBatch,
  connections: ConnectionRegistry,
  worlds: ReadonlyMap<WorldId, RemoteWorld>,
  effects: WorkerEffects,
): void {
  for (const item of batch.items) {
    switch (item.t) {
      case "frame":
        connections.get(item.cid)?.sendEncoded(item.json, item.drop, batch.sentAt);
        break;
      case "binFrame":
        connections.get(item.cid)?.sendEncoded(item.bytes, item.drop, batch.sentAt);
        break;
      case "bad":
        connections.get(item.cid)?.badMessage(item.text);
        break;
      case "shift":
        effects.shifts.record(item.outcome);
        break;
      case "adBonus":
        void effects.adBonus.save(item.token, item.claim);
        break;
      case "impression": {
        const { playerId, city, slotId, campaignId } = item;
        effects.impressions
          .record(playerId, city, slotId, campaignId)
          .catch((err: unknown) =>
            effects.log.error({ err, slotId, campaignId }, "ad impression not recorded"),
          );
        break;
      }
      case "log":
        effects.log[item.level](
          item.err ? { ...item.details, err: revive(item.err) } : item.details,
          item.message,
        );
        break;
      case "ready":
      case "lost":
      case "cabLeft":
      case "empty":
      case "roundStarted":
      case "roundFailed":
      case "roundEnd":
      case "cabs":
        worlds.get(item.wid)?.receive(item);
        break;
      case "stats":
      case "drained":
        break;
    }
  }
}

function revive({ name, message, stack }: SerializedError): Error {
  const error = new Error(message);
  error.name = name;
  error.stack = stack;
  return error;
}
