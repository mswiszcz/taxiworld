import { randomUUID } from "node:crypto";
import { AD_DEDUPE_SECONDS, MICROS_PER_PENNY, marketOf, type CityId } from "@taxiworld/shared";
import type { FastifyBaseLogger } from "fastify";
import type { Redis } from "ioredis";
import type { Pool, PoolClient } from "pg";
import { inTransaction } from "../db/transaction.ts";
import type { ImpressionRecorder } from "./types.ts";

export type ImpressionRedis = Pick<Redis, "set" | "incr" | "sadd" | "srem" | "smembers" | "getdel">;

const KEYS = "adimp:keys";
const DEFAULT_INTERVAL_MS = 60_000;
const MICROS_PER_IMPRESSION_PER_PENNY_CPM = MICROS_PER_PENNY / 1000;

interface ChargeRow {
  advertiser_id: string;
  cpm_pence: number;
  budget_micros: string;
  spent_micros: string;
  balance_micros: string;
}

export class ImpressionStore implements ImpressionRecorder {
  private readonly redis: ImpressionRedis;
  private readonly pool: Pool;
  private readonly log: Pick<FastifyBaseLogger, "error" | "info">;
  private readonly clock: () => number;
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;

  constructor(deps: {
    redis: ImpressionRedis;
    pool: Pool;
    log: Pick<FastifyBaseLogger, "error" | "info">;
    clock?: () => number;
  }) {
    this.redis = deps.redis;
    this.pool = deps.pool;
    this.log = deps.log;
    this.clock = deps.clock ?? Date.now;
  }

  async record(playerId: string, map: CityId, slotId: number, campaignId: string): Promise<void> {
    const seen = await this.redis.set(
      `adseen:${playerId}:${map}:${slotId}`,
      "1",
      "EX",
      AD_DEDUPE_SECONDS,
      "NX",
    );
    if (seen !== "OK") return;
    const day = new Date(this.clock()).toISOString().slice(0, 10);
    const key = `adimp:${campaignId}:${marketOf(map)}:${day}`;
    await this.redis.incr(key);
    await this.redis.sadd(KEYS, key);
  }

  async flush(): Promise<number> {
    const flushId = randomUUID();
    const keys = await this.redis.smembers(KEYS);
    let moved = 0;
    for (const key of keys) {
      await this.redis.srem(KEYS, key);
      const count = Number(await this.redis.getdel(key));
      if (!count) continue;
      try {
        const charged = await inTransaction(this.pool, (client) =>
          this.charge(client, key, count, flushId),
        );
        if (charged) moved += count;
      } catch (err) {
        this.log.error({ err, key, count }, "ad impressions lost");
      }
    }
    if (moved > 0) this.log.info({ impressions: moved }, "ad impressions flushed");
    return moved;
  }

  start(intervalMs = DEFAULT_INTERVAL_MS): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.running) return;
      this.running = this.safeFlush().finally(() => {
        this.running = null;
      });
    }, intervalMs);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.running;
    await this.safeFlush();
  }

  private async safeFlush(): Promise<void> {
    try {
      await this.flush();
    } catch (err) {
      this.log.error({ err }, "ad impression flush failed");
    }
  }

  private async charge(
    client: PoolClient,
    key: string,
    count: number,
    flushId: string,
  ): Promise<boolean> {
    const [, campaignId, market, day] = key.split(":");
    const { rows } = await client.query<ChargeRow>(
      `SELECT a.id AS advertiser_id, c.cpm_pence, c.budget_micros, c.spent_micros, a.balance_micros
       FROM ad_campaigns c JOIN advertisers a ON a.id = c.advertiser_id
       WHERE c.id = $1 FOR UPDATE OF c, a`,
      [campaignId],
    );
    const row = rows[0];
    if (!row) {
      this.log.error({ key, count }, "ad impressions for unknown campaign");
      return false;
    }
    const cost = count * row.cpm_pence * MICROS_PER_IMPRESSION_PER_PENNY_CPM;
    const remaining = Number(row.budget_micros) - Number(row.spent_micros);
    const charged = Math.max(0, Math.min(cost, remaining, Number(row.balance_micros)));
    await client.query(
      `INSERT INTO ad_impressions_daily (campaign_id, market, day, impressions, cost_micros)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (campaign_id, market, day) DO UPDATE SET
         impressions = ad_impressions_daily.impressions + EXCLUDED.impressions,
         cost_micros = ad_impressions_daily.cost_micros + EXCLUDED.cost_micros`,
      [campaignId, market, day, count, charged],
    );
    if (charged === 0) return true;
    await client.query("UPDATE ad_campaigns SET spent_micros = spent_micros + $2 WHERE id = $1", [
      campaignId,
      charged,
    ]);
    await client.query(
      "UPDATE advertisers SET balance_micros = balance_micros - $2 WHERE id = $1",
      [row.advertiser_id, charged],
    );
    await client.query(
      `INSERT INTO advertiser_ledger (advertiser_id, delta_micros, reason, ref)
       VALUES ($1, $2, 'impressions', $3)`,
      [row.advertiser_id, -charged, `${campaignId}:${market}:${day}:${flushId}`],
    );
    return true;
  }
}
