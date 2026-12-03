import type { CityId } from "@taxiworld/shared";
import type { CatalogState } from "../../../ads/catalog.ts";
import type {
  AdCatalogView,
  AdServing,
  ImpressionRecorder,
  ServableCampaign,
} from "../../../ads/types.ts";
import { adBonusClaim, newAdBonusToken } from "../../adBonusStore.ts";
import type { AdBonusIssuer, ShiftOutcome, ShiftSink } from "../../progress.ts";
import type { LogLevel, SerializedError } from "../protocol.ts";
import type { Outbox } from "./outbox.ts";

export class RelayShiftSink implements ShiftSink {
  constructor(private readonly outbox: Outbox) {}

  record(outcome: ShiftOutcome): void {
    this.outbox.push({ t: "shift", outcome });
  }
}

export class RelayAdBonusIssuer implements AdBonusIssuer {
  constructor(private readonly outbox: Outbox) {}

  issue(outcome: ShiftOutcome): string | undefined {
    const claim = adBonusClaim(outcome);
    if (!claim) return undefined;
    const token = newAdBonusToken();
    this.outbox.push({ t: "adBonus", token, claim });
    return token;
  }
}

export class ImpressionRelay implements ImpressionRecorder {
  constructor(private readonly outbox: Outbox) {}

  record(playerId: string, city: CityId, slotId: number, campaignId: string): Promise<void> {
    this.outbox.push({ t: "impression", playerId, city, slotId, campaignId });
    return Promise.resolve();
  }
}

export class CatalogMirror implements AdCatalogView {
  constructor(private state: CatalogState) {}

  get version(): number {
    return this.state.version;
  }

  campaigns(): readonly ServableCampaign[] {
    return this.state.campaigns;
  }

  update(state: CatalogState): void {
    this.state = state;
  }
}

export type PortLogger = Record<LogLevel, (details: unknown, message?: string) => void>;

export function serializeError(error: unknown): SerializedError {
  if (error instanceof Error)
    return { name: error.name, message: error.message, stack: error.stack };
  return { name: "Error", message: String(error) };
}

export function portLogger(outbox: Outbox): PortLogger {
  const write = (level: LogLevel) => (details: unknown, message?: string) => {
    if (typeof details === "string") {
      outbox.push({ t: "log", level, message: details, details: {} });
      return;
    }
    if (details instanceof Error) {
      const err = serializeError(details);
      outbox.push({ t: "log", level, message: message ?? err.message, details: {}, err });
      return;
    }
    const { err, ...rest } = (details ?? {}) as Record<string, unknown>;
    outbox.push({
      t: "log",
      level,
      message: message ?? "",
      details: JSON.parse(JSON.stringify(rest)) as Record<string, unknown>,
      ...(err !== undefined && { err: serializeError(err) }),
    });
  };
  return { error: write("error"), warn: write("warn"), info: write("info") };
}

export interface WorkerServices {
  outbox: Outbox;
  shifts: ShiftSink;
  adBonus: AdBonusIssuer;
  catalog: CatalogMirror;
  ads: AdServing;
  log: PortLogger;
}

export function workerServices(outbox: Outbox, catalog: CatalogState): WorkerServices {
  const mirror = new CatalogMirror(catalog);
  return {
    outbox,
    shifts: new RelayShiftSink(outbox),
    adBonus: new RelayAdBonusIssuer(outbox),
    catalog: mirror,
    ads: { catalog: mirror, impressions: new ImpressionRelay(outbox) },
    log: portLogger(outbox),
  };
}
