import {
  HOT_SHIFT_MEDALS,
  RUSH_PASS_CHALLENGE_XP,
  RUSH_PASS_HOT_SHIFT_MEDAL_XP,
  activeChallenges,
  currentRushSeason,
  hotShiftEarnedMedals,
  periodKey,
  type ChallengePeriod,
} from "@taxiworld/shared";
import type { Pool } from "pg";
import type { AdPerksStore } from "../game/adPerksStore.ts";
import { shiftWalletRef, type ShiftOutcome, type ShiftSink } from "../game/progress.ts";
import { ChallengeRepository } from "./challenges.ts";
import { HotShiftRepository } from "./hotShift.ts";
import { MetricsRepository } from "./metrics.ts";
import { ProgressionRepository } from "./progression.ts";
import { RushPassRepository } from "./rushPass.ts";
import { ShiftRepository } from "./shifts.ts";
import { inTransaction, lockOwner, type Queryable } from "./transaction.ts";
import { UserRepository } from "./users.ts";
import { WalletRepository } from "./wallet.ts";

export interface SinkLogger {
  error(details: object, message: string): void;
}

const PERIODS: readonly ChallengePeriod[] = ["day", "week"];

export class DatabaseShiftSink implements ShiftSink {
  private readonly shifts: ShiftRepository;
  private readonly metrics: MetricsRepository;
  private readonly wallet: WalletRepository;
  private readonly challenges: ChallengeRepository;
  private readonly progression: ProgressionRepository;
  private readonly rushPass: RushPassRepository;
  private readonly hotShift: HotShiftRepository;
  private readonly users: UserRepository;
  private readonly inFlight = new Set<Promise<void>>();

  constructor(
    private readonly pool: Pool,
    private readonly log: SinkLogger,
    private readonly adPerks?: Pick<AdPerksStore, "consumeCoinBoost">,
  ) {
    this.shifts = new ShiftRepository(pool);
    this.metrics = new MetricsRepository(pool);
    this.wallet = new WalletRepository(pool);
    this.challenges = new ChallengeRepository(pool);
    this.progression = new ProgressionRepository(pool);
    this.rushPass = new RushPassRepository(pool);
    this.hotShift = new HotShiftRepository(pool);
    this.users = new UserRepository(pool);
  }

  record(outcome: ShiftOutcome): void {
    const pending = inTransaction(this.pool, (client) => this.persist(client, outcome))
      .catch((error: unknown) => {
        this.log.error({ err: error, ownerId: outcome.ownerId }, "failed to persist shift");
      })
      .finally(() => this.inFlight.delete(pending));
    this.inFlight.add(pending);
  }

  async flush(): Promise<void> {
    await Promise.all(this.inFlight);
  }

  private async resolveOwner(client: Queryable, outcome: ShiftOutcome): Promise<ShiftOutcome> {
    await lockOwner(client, outcome.ownerId);
    if (!outcome.guest) return outcome;
    const userId = await this.users.aliasOf(client, outcome.ownerId);
    if (!userId) return outcome;
    await lockOwner(client, userId);
    return { ...outcome, ownerId: userId, guest: false };
  }

  private async persist(client: Queryable, shift: ShiftOutcome): Promise<void> {
    const outcome = await this.resolveOwner(client, shift);
    if (!(await this.metrics.recordShift(client, outcome))) return;
    const seasonId = currentRushSeason(outcome.playedAt).seasonId;
    if (!outcome.party) {
      const rep = await this.progression.recordShift(client, outcome.ownerId, outcome);
      await this.rushPass.addXp(client, outcome.ownerId, seasonId, rep);
    }
    if (outcome.hotShiftDay) {
      await this.hotShift.recordAttempt(client, outcome);
      const earnedMedals = hotShiftEarnedMedals(outcome.money);
      for (const medalId of earnedMedals) {
        const newlyAwarded = await this.hotShift.awardMedal(
          client,
          outcome.ownerId,
          outcome.hotShiftDay,
          medalId,
        );
        if (!newlyAwarded) continue;
        const spec = HOT_SHIFT_MEDALS.find((m) => m.id === medalId);
        if (spec && spec.coins > 0) {
          await this.wallet.credit(
            client,
            outcome.ownerId,
            spec.coins,
            "hotShift",
            `${outcome.hotShiftDay}:${medalId}`,
          );
        }
        await this.rushPass.addXp(client, outcome.ownerId, seasonId, RUSH_PASS_HOT_SHIFT_MEDAL_XP);
      }
    }
    if (!outcome.guest && outcome.money > 0 && !outcome.hotShiftDay) {
      await this.shifts.record({ ...outcome, userId: outcome.ownerId }, client);
    }
    const earned = outcome.walletEarned + outcome.payout;
    if (earned > 0) {
      await this.wallet.credit(client, outcome.ownerId, earned, "shift", shiftWalletRef(outcome));
    }
    if (outcome.firstShiftBonus && outcome.firstShiftBonus > 0) {
      await this.wallet.credit(
        client,
        outcome.ownerId,
        outcome.firstShiftBonus,
        "firstShift",
        "first-shift",
      );
    }
    if (outcome.coinBoostBonus && outcome.coinBoostBonus > 0) {
      const credited = await this.wallet.credit(
        client,
        outcome.ownerId,
        outcome.coinBoostBonus,
        "coinBoost",
        shiftWalletRef(outcome),
      );
      if (credited) void this.adPerks?.consumeCoinBoost(outcome.ownerId).catch(() => undefined);
    }
    for (const period of PERIODS) {
      const key = periodKey(period, outcome.playedAt);
      const goals = activeChallenges(period, outcome.playedAt);
      const completed = await this.challenges.advance(
        client,
        outcome.ownerId,
        goals,
        key,
        outcome.stats,
      );
      for (const goal of completed) {
        await this.wallet.credit(
          client,
          outcome.ownerId,
          goal.reward,
          "challenge",
          `${key}:${goal.id}`,
        );
        await this.rushPass.addXp(
          client,
          outcome.ownerId,
          seasonId,
          RUSH_PASS_CHALLENGE_XP[period],
        );
      }
    }
  }
}
