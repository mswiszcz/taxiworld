# T5 — advertiser ledger + impression store (opus)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-t5`, branch `ads-t5`, base `16ca3a069d42f71b689cd08285e87d33cb73bc3e`. Read `market-common.md` first, then spec "Calls" (money), "Impression pipeline", "Payments" (refund step 1).

Also read: `server/src/db/wallet.ts`, `server/src/db/transaction.ts`, `server/src/game/partyStore.ts` (Redis style), `server/migrations/005_advertising.sql`.

Money is integer micros everywhere; pg `bigint` returns strings — `Number()` at the edge (P3). Never let `balance_micros` or `spent_micros` go negative or above budget.

## 1. `server/src/ads/ledger.ts`

```ts
export type RefundReservation = "reserved" | "replayed" | "insufficient" | "unbacked";
export class AdLedger {
  constructor(pool: Pool);
  balance(advertiserId: string): Promise<number>;
  entries(advertiserId: string, limit?: number): Promise<LedgerEntryView[]>; // newest first (at desc, id desc), default/max 200
  creditTopup(
    client: Queryable,
    advertiserId: string,
    amountPence: number,
    checkoutSession: string,
  ): Promise<boolean>;
  // ledger 'topup' ref = checkoutSession, delta = amountPence * MICROS_PER_PENNY; ON CONFLICT DO NOTHING → false and no balance change
  reserveRefund(
    client: Queryable,
    advertiserId: string,
    amountPence: number,
    requestId: string,
  ): Promise<RefundReservation>;
  // spec "Payments" refund step 1, all inside the caller's transaction:
  // lock the advertiser row (SELECT … FOR UPDATE); ledger row 'refund' with ref = requestId already exists → "replayed" (no changes);
  // balance < amount*MICROS_PER_PENNY → "insufficient"; allocate across ad_topups status 'paid' of that advertiser ordered by paid_at DESC, checkout_session DESC,
  // taking min(remaining, amount_pence − refunded_pence) each; total available < amount → "unbacked" (make NO writes in that case);
  // else debit balance, insert ledger row (delta negative), bump refunded_pence, insert one ad_refund_parts row per allocation (sent_at NULL) → "reserved".
  refundParts(
    client: Queryable,
    requestId: string,
  ): Promise<
    { checkoutSession: string; paymentIntent: string; amountPence: number; sent: boolean }[]
  >;
  markRefundPartSent(client: Queryable, requestId: string, checkoutSession: string): Promise<void>;
}
```

`LedgerEntryView` from `@taxiworld/shared` (`at` as ISO string).

## 2. `server/src/ads/impressions.ts`

```ts
export type ImpressionRedis = Pick<Redis, "set" | "incr" | "sadd" | "srem" | "smembers" | "getdel">;
export class ImpressionStore implements ImpressionRecorder {
  constructor(deps: {
    redis: ImpressionRedis;
    pool: Pool;
    log: Pick<FastifyBaseLogger, "error" | "info">;
    clock?: () => number;
  });
  record(playerId: string, map: CityId, slotId: number, campaignId: string): Promise<void>;
  flush(): Promise<number>; // impressions moved to Postgres in this call
  start(intervalMs?: number): void; // default 60_000, unref'd interval, errors logged, never overlapping (skip a tick while a flush runs)
  stop(): Promise<void>; // clears the interval, then one final flush (errors logged, not thrown)
}
```

Keys and steps exactly as spec "Impression pipeline". `market = marketOf(map)`; `day` = UTC date of `clock()` at record time. `flushId = randomUUID()` per flush call. Per key: `SREM` first, then `GETDEL`; null/0 → skip. Parse the key back (`adimp:{campaign}:{market}:{day}`; campaign ids are UUIDs). Each key in its own `inTransaction`: `SELECT … FROM ad_campaigns c JOIN advertisers a … WHERE c.id = $1 FOR UPDATE OF c, a`; campaign missing → log and skip; `cost = count × cpm_pence × (MICROS_PER_PENNY / 1000)`; `charged = max(0, min(cost, budget − spent, balance))`; upsert `ad_impressions_daily` (impressions += count, cost_micros += charged); update campaign spent and advertiser balance; ledger row `impressions` with ref `{campaign}:{market}:{day}:{flushId}` and delta `−charged` only when `charged > 0`. A failing transaction logs `log.error({ err, key, count }, "ad impressions lost")` and the flush continues with the next key.
If `ioredis-mock` lacks `getdel`, use `redis.multi().get(k).del(k).exec()` instead and change the Pick type accordingly — check first, say which in the report.

## Tests

`ledger.test.ts`: credit is idempotent per session; entries newest first and limited; reserveRefund: reserved (balance, ledger, refunded_pence, parts newest top-up first and split across two top-ups), replayed (no double debit), insufficient (no writes), unbacked (balance enough but top-ups already refunded → no writes), open/expired top-ups never used.
`impressions.test.ts` (PGlite + `ioredis-mock`, fixed `clock`): same player+slot twice within 5 min counts once; different slots count separately; party map counts toward market `london`; flush charges `count × cpm × 10` micros and writes daily row + ledger; charge capped by remaining budget; capped by balance; balance 0 → impressions recorded with cost 0, no ledger row; two flushes accumulate into one daily row; a record after SREM/GETDEL of a key lands in the next flush (simulate by recording, flushing, recording, flushing); unknown campaign id → logged, other keys still flushed; `stop()` flushes.

## Fence

`server/src/ads/ledger.ts`, `ledger.test.ts`, `impressions.ts`, `impressions.test.ts`.

## Done check

`timeout 600 npx vitest run --project server server/src/ads`, `timeout 600 npx tsc -p server --noEmit`, `timeout 600 npx eslint server/src/ads` — exit 0.
