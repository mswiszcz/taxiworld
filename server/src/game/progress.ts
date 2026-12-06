import type {
  CarId,
  CityId,
  CosmeticLoadout,
  LicenceGrade,
  ShiftStats,
  TuningLoadout,
} from "@taxiworld/shared";

export interface ShiftMetrics {
  carryingSeconds: number;
  contestedPickups: number;
  crowdAvg: number;
}

export interface ShiftOutcome {
  ownerId: string;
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
  party: boolean;
  playedAt: Date;
  metrics: ShiftMetrics;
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
}

export interface LoadoutSource {
  load(ownerId: string, guest: boolean, car: CarId): Promise<AccountLoadout>;
}
