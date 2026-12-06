import {
  CARS,
  COSMETIC_IDS,
  COSMETICS,
  LONDON_KINDS,
  PASSPORT,
  PART_SLOTS,
  TUNING_PARTS,
  WALLET,
  cabBody,
  cabBuild,
  fitsCar,
  isTuningPart,
  shopPrice,
  tunedSpec,
  type CabBody,
  type CabBuild,
  type CarId,
  type CarSpec,
  type ChallengeView,
  type CosmeticId,
  type CosmeticKind,
  type CosmeticLoadout,
  type PassportResponse,
  type ShopItemId,
  type ShopState,
  type StatKey,
  type TunableStat,
  type TuningPartId,
} from "@taxiworld/shared";

export type ItemAction = "buy" | "short" | "equip" | "unequip" | "register";

export interface ItemView {
  action: ItemAction;
  status: string;
  price: string;
}

const coinFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });

export function formatCoins(amount: number): string {
  return `${coinFormat.format(amount)} ${WALLET.currency}`;
}

function isEquipped(shop: ShopState, item: ShopItemId, car: CarId): boolean {
  if (isTuningPart(item)) return shop.tuning[car]?.[TUNING_PARTS[item].slot] === item;
  return shopCosmetics(shop, car)[COSMETICS[item as CosmeticId].kind] === item;
}

export function shopCosmetics(shop: ShopState, car: CarId): CosmeticLoadout {
  return { ...shop.cosmetics, ...shop.parts[car] };
}

export const STYLE_TABS = {
  paint: ["paint", "finish", "windowTint", "lightTint"],
  decals: ["decalBand", "decalStripe", "decalGraphic"],
  bodyKit: PART_SLOTS,
  extras: ["roofSign", "trail", "horn", "outfit"],
} as const satisfies Record<string, readonly CosmeticKind[]>;
export type StyleTab = keyof typeof STYLE_TABS;

const CAR_LIMITED_TABS: Partial<Record<StyleTab, string>> = {
  decals: "Decals",
  bodyKit: "Body kits",
};

export function styleLock(tab: StyleTab, car: CarId, body: CabBody): string | undefined {
  const kinds: readonly CosmeticKind[] = STYLE_TABS[tab];
  if (cabBody(car, body) === "london" && kinds.some((kind) => !LONDON_KINDS.includes(kind))) {
    return "The London black cab keeps its black livery and stock body, so paint, decals and body kit are off. Pick the Hackney livery on the main screen to use them. Roof sign, trail and horn still apply.";
  }
  const limited = CAR_LIMITED_TABS[tab];
  if (
    limited &&
    !COSMETIC_IDS.some((id) => kinds.includes(COSMETICS[id].kind) && fitsCar(id, car))
  ) {
    return `${limited} fit the ${CARS.cabbie.name} only for now.`;
  }
  return undefined;
}

export function tryOn(shop: ShopState, car: CarId, item: CosmeticId): CosmeticLoadout {
  return { ...shopCosmetics(shop, car), [COSMETICS[item].kind]: item };
}

export function shopBuild(shop: ShopState, car: CarId, body: CabBody): CabBuild {
  return cabBuild(car, body, shopCosmetics(shop, car), shop.plate ?? undefined);
}

export function itemView(shop: ShopState, item: ShopItemId, car: CarId, guest: boolean): ItemView {
  const cost = shopPrice(item);
  const price = formatCoins(cost);
  if (guest) return { action: "register", status: "", price };
  if (isEquipped(shop, item, car)) return { action: "unequip", status: "Equipped", price };
  if (shop.owned.includes(item)) return { action: "equip", status: "Owned", price };
  if (shop.balance >= cost) return { action: "buy", status: "", price };
  return { action: "short", status: `Need ${coinFormat.format(cost - shop.balance)} more`, price };
}

export interface StatDelta {
  stat: TunableStat;
  label: string;
  percent: number;
  text: string;
}

const DELTA_LABELS: Partial<Record<TunableStat, string>> = {
  maxSpeed: "Top speed",
  acceleration: "Acceleration",
  turnRate: "Turning",
  grip: "Grip",
  driftGrip: "Drift",
  mass: "Weight",
};

function signedPercent(percent: number): string {
  return percent > 0 ? `+${percent}%` : `−${Math.abs(percent)}%`;
}

export function partDeltas(stock: CarSpec, part: TuningPartId): StatDelta[] {
  const tuned = tunedSpec(stock, { [TUNING_PARTS[part].slot]: part });
  return Object.entries(DELTA_LABELS).flatMap(([key, label]) => {
    const stat = key as TunableStat;
    const ratio = (tuned[stat] - stock[stat]) / stock[stat];
    const percent = Math.sign(ratio) * Math.round(Math.abs(ratio) * 100);
    return percent === 0 ? [] : [{ stat, label, percent, text: signedPercent(percent) }];
  });
}

export interface ChallengeRow {
  text: string;
  progress: string;
  fraction: number;
  reward: string;
  done: boolean;
}

const POUND_STATS: ReadonlySet<StatKey> = new Set(["money", "tipMoney"]);

export function challengeRow(goal: ChallengeView): ChallengeRow {
  const current = Math.floor(Math.min(goal.progress, goal.target));
  const unit = POUND_STATS.has(goal.stat) ? "£" : "";
  return {
    text: goal.text,
    progress: `${unit}${current} / ${unit}${goal.target}`,
    fraction: goal.target > 0 ? Math.min(1, goal.progress / goal.target) : 1,
    reward: `+${formatCoins(goal.reward)}`,
    done: goal.done,
  };
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function endsIn(endsAt: string, now: Date): string {
  const left = new Date(endsAt).getTime() - now.getTime();
  if (left <= 0) return "ended";
  if (left >= DAY_MS) return `ends in ${Math.floor(left / DAY_MS)} d`;
  if (left >= HOUR_MS) return `ends in ${Math.floor(left / HOUR_MS)} h`;
  return `ends in ${Math.max(1, Math.floor(left / MINUTE_MS))} min`;
}

export type StampState = "empty" | "stamped" | "gold";

export const STAMP_STATE_TEXT: Record<StampState, string> = {
  empty: "not stamped",
  stamped: "stamped",
  gold: "gold stamp",
};

export interface PassportTile {
  landmark: string;
  name: string;
  state: StampState;
  label: string;
}

export interface PassportPage {
  gold: number;
  progress: string;
  rewards: string;
  tiles: PassportTile[];
}

function stampState(gold: boolean | null): StampState {
  if (gold === null) return "empty";
  return gold ? "gold" : "stamped";
}

export function passportView(response: PassportResponse): PassportPage {
  const tiles = response.stamps.map((stamp) => {
    const state = stampState(stamp.gold);
    return {
      landmark: stamp.landmark,
      name: stamp.name,
      state,
      label: `${stamp.name}: ${STAMP_STATE_TEXT[state]}`,
    };
  });
  const stamped = tiles.filter((tile) => tile.state !== "empty").length;
  const gold = tiles.filter((tile) => tile.state === "gold").length;
  return {
    gold,
    progress: `${stamped} / ${response.total}`,
    rewards: [
      `Stamp +${PASSPORT.stampCoins}`,
      `Gold +${PASSPORT.goldCoins}`,
      `Full page +${PASSPORT.pageCoins}`,
      `All gold +${PASSPORT.goldPageCoins}`,
    ].join(" · "),
    tiles,
  };
}
