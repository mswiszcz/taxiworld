---
title: Economy, measurement and nitro — design
tags:
  - spec
  - economy
created: 2026-11-23
status: approved-by-goal
---

# Economy, measurement and nitro — design

Goal set by the user: implement measurement, wallet, tuning parts, shop and cosmetics, challenges and missions, nitro meter. Intent and decided rules: [[Game Design Document#Economy and metaprogression]], [[Improvement Loop]]. Everything below marked _call_ was decided by the orchestrator without asking (the goal said not to pause); the user can overturn any of it.

## Calls

- _call_ Currency name **Cab Coins** (integer). Street coin = 1, completed trail/ring = +5. Street coins no longer add £ to shift money.
- _call_ Shift-end payout: grade S 40, A 30, B 20, C 12, D 8, E 4, only if the shift had at least one fare. Placement bonus when at least 5 cabs were ranked: #1 +20, top 3 +10, top 10 +5.
- _call_ **No premium currency and no real-money checkout yet.** Both need a payment provider choice and credentials (user decision). The shop sells for Cab Coins only. Nothing about premium currency is built (no phantom features).
- _call_ Shop needs an account. Guests earn Cab Coins and challenge progress under their guest id; registering while holding a guest session moves both to the new account.
- Tuning parts: 2 per slot (engine, suspension, tyres, body), multipliers on `CarSpec`. Every possible loadout keeps `performanceIndex` within ±3 % of stock (test-enforced). Parts fit any car, are equipped per car, and are server-authoritative: the server loads the loadout and sends the tuned spec in `welcome`.
- Cosmetics: paint, roof sign, trail, horn, outfit (emotes skipped). Equipped per account, visible to everyone via the roster.
- _call_ **Missions** = one goal per shift picked at shift start, shown on the HUD, paid on completion (`missionDone` event, reward added to the shift's wallet earnings). **Challenges** = 3 daily + 3 weekly goals, the same for everyone (deterministic by UTC date / ISO week), progress summed across shifts or best single shift, paid on completion.
- _call_ **Nitro extends Dash.** A nitro meter (0–1, starts full) pays for dashes (⅓ each, so 3 charges). It regenerates slowly and refills from tips — style feeds speed. Dash cooldown drops to 0.5 s.
- Measurement: per-shift metrics row for every human shift (guests too), time-to-first-drive posted by the client, and `npm run metrics` printing the [[Improvement Loop#What "better" means]] signals.

## Shared API (exact)

`shared/src/economy.ts`

```ts
export const WALLET = {
  currency: "Cab Coins",
  coin: 1,
  trailBonus: 5,
  gradePayout: { S: 40, A: 30, B: 20, C: 12, D: 8, E: 4 },
  placementPayout: [
    { maxRank: 1, coins: 20 },
    { maxRank: 3, coins: 10 },
    { maxRank: 10, coins: 5 },
  ],
  minRankedForPlacement: 5,
} as const;
export function shiftPayout(
  grade: LicenceGrade,
  rank: number,
  ranked: number,
  fares: number,
): number;
```

`shared/src/tuning.ts`

```ts
export const TUNING_SLOTS = ["engine", "suspension", "tyres", "body"] as const;
export type TuningSlot = (typeof TUNING_SLOTS)[number];
export type TunableStat =
  | "maxSpeed"
  | "acceleration"
  | "braking"
  | "turnRate"
  | "grip"
  | "driftGrip"
  | "mass"
  | "dashImpulse";
export const TUNING_PART_IDS = [
  "torqueCam",
  "longGears",
  "stiffSprings",
  "softDampers",
  "streetSlicks",
  "driftCompound",
  "bullBar",
  "carbonPanels",
] as const;
export type TuningPartId = (typeof TUNING_PART_IDS)[number];
export interface TuningPart {
  id: TuningPartId;
  slot: TuningSlot;
  name: string;
  blurb: string;
  price: number;
  modifiers: Partial<Record<TunableStat, number>>;
}
export const TUNING_PARTS: Record<TuningPartId, TuningPart>;
export type TuningLoadout = Partial<Record<TuningSlot, TuningPartId>>;
export function tunedSpec(base: CarSpec, loadout: TuningLoadout): CarSpec;
export function performanceIndex(spec: CarSpec): number;
export const MAX_TUNING_DRIFT = 0.03;
```

`shared/src/cosmetics.ts`

```ts
export const COSMETIC_KINDS = ["paint", "roofSign", "trail", "horn", "outfit"] as const;
export type CosmeticKind = (typeof COSMETIC_KINDS)[number];
export const COSMETIC_IDS = [...] as const; // 4 per kind
export type CosmeticId = (typeof COSMETIC_IDS)[number];
export interface Cosmetic { id: CosmeticId; kind: CosmeticKind; name: string; price: number; value: string; }
export const COSMETICS: Record<CosmeticId, Cosmetic>;
export type CosmeticLoadout = Partial<Record<CosmeticKind, CosmeticId>>;
export type ShopItemId = TuningPartId | CosmeticId;
export const SHOP_ITEM_IDS: readonly ShopItemId[];
export function isShopItemId(value: string): value is ShopItemId;
export function shopPrice(id: ShopItemId): number;
```

`shared/src/challenges.ts`

```ts
export interface ShiftStats {
  fares: number;
  speedy: number;
  tips: number;
  tipMoney: number;
  drifts: number;
  closeShaves: number;
  airTimes: number;
  hopOvers: number;
  smashes: number;
  poaches: number;
  coins: number;
  money: number;
}
export type StatKey = keyof ShiftStats;
export function emptyShiftStats(): ShiftStats;
export type GoalScope = "shift" | "total";
export interface Goal {
  id: string;
  text: string;
  stat: StatKey;
  target: number;
  reward: number;
  scope: GoalScope;
}
export const MISSIONS: readonly Goal[]; // scope "shift"
export const DAILY_CHALLENGES: readonly Goal[];
export const WEEKLY_CHALLENGES: readonly Goal[];
export const CHALLENGES_PER_PERIOD = 3;
export type ChallengePeriod = "day" | "week";
export function periodKey(period: ChallengePeriod, at: Date): string; // "d2026-11-23" | "w2026-W48" (UTC, ISO week)
export function periodEnd(period: ChallengePeriod, at: Date): Date;
export function activeChallenges(period: ChallengePeriod, at: Date): Goal[];
export function pickMission(seed: number): Goal;
export function advanceGoal(goal: Goal, current: number, shift: ShiftStats): number;
```

`shared/src/physics.ts` — nitro: `CarState.nitro` (0–1, `createCarState` starts at 1), exported `NITRO = { dashCost: 1/3, regenPerSecond: 0.05, tipRefill: 0.15 }`, dash needs `nitro >= dashCost` and spends it, `DASH_COOLDOWN` 0.5.

## Server

- `server/src/game/progress.ts` — `ShiftOutcome`, `ShiftSink`, `Loadout`, `LoadoutSource` (contract between the simulation and persistence).
- Migration `003_economy.sql`: `wallets`, `wallet_ledger` (unique `owner_id, reason, ref` for idempotency), `inventory`, `equipped_tuning`, `equipped_cosmetics`, `challenge_progress`, `shift_metrics`, `client_metrics`.
- Routes: `GET /api/shop`, `POST /api/shop/buy`, `POST /api/shop/equip`, `POST /api/shop/unequip`, `GET /api/challenges`, `POST /api/metrics/first-drive`; `GET /api/me` gains `wallet`; register moves a guest's wallet and challenge progress.
- Protocol: `SelfState` gains `nitro`, `wallet`, `mission`; events `missionDone`; `shiftOver` gains `payout`, `walletEarned`; `RosterEntry` gains `cosmetics`; `WelcomeMessage` gains `spec`.

## Client

Garage on the landing screen (shop, tuning per car, cosmetics, balance, challenges), HUD nitro bar + mission tracker + Cab Coins earned, results card payout, cosmetics rendered on every cab, first-drive metric.

## Non-goals

Premium currency and payments, emotes, city rotation/vote, retrying failed shift writes (separate backlog item).
