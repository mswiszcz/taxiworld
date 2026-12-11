import type {
  CarId,
  CityId,
  CosmeticLoadout,
  LicenceGrade,
  ShiftStats,
  StampView,
  TuningLoadout,
} from "@taxiworld/shared";

export interface ShiftMetrics {
  carryingSeconds: number;
  contestedPickups: number;
  crowdAvg: number;
}

export interface ShiftOutcome {
  ownerId: string;
  displayName?: string;
  guest: boolean;
  city: CityId;
  car: CarId;
  money: number;
  fares: number;
  poaches: number;
  grade: LicenceGrade;
  rank: number;
  ranked: number;
  durationSeconds: number;
  sessionShift: number;
  stats: ShiftStats;
  walletEarned: number;
  payout: number;
  firstShiftBonus?: number;
  coinBoostBonus?: number;
  party: boolean;
  hotShiftDay?: string;
  playedAt: Date;
  metrics: ShiftMetrics;
  stamps: StampView[];
}

export interface PassportSource {
  /** Stamps `ownerId` holds in `city`. Guests included. */
  load(ownerId: string, city: CityId): Promise<StampView[]>;
}

export interface ShiftSink {
  record(outcome: ShiftOutcome): void;
}

export interface AdBonusIssuer {
  issue(outcome: ShiftOutcome): string | undefined;
}

export function shiftWalletRef({ ownerId, playedAt }: Pick<ShiftOutcome, "ownerId" | "playedAt">) {
  return `${ownerId}:${playedAt.toISOString()}`;
}

export interface Loadout {
  tuning: TuningLoadout;
  cosmetics: CosmeticLoadout;
  plate?: string;
}

export interface AccountLoadout {
  loadout: Loadout;
  owned: ReadonlySet<string>;
  rep?: number;
}

export interface LoadoutSource {
  load(ownerId: string, car: CarId): Promise<AccountLoadout>;
}
