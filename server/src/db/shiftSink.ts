import { activeChallenges, periodKey, type ChallengePeriod } from "@taxiworld/shared";
import type { Pool } from "pg";
import type { ShiftOutcome, ShiftSink } from "../game/progress.ts";
import { ChallengeRepository } from "./challenges.ts";
import { MetricsRepository } from "./metrics.ts";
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
  private readonly users: UserRepository;
  private readonly inFlight = new Set<Promise<void>>();

  constructor(
    private readonly pool: Pool,
    private readonly log: SinkLogger,
  ) {
    this.shifts = new ShiftRepository(pool);
    this.metrics = new MetricsRepository(pool);
    this.wallet = new WalletRepository(pool);
    this.challenges = new ChallengeRepository(pool);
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
    if (!outcome.guest && outcome.money > 0) {
      await this.shifts.record({ ...outcome, userId: outcome.ownerId }, client);
    }
    const earned = outcome.walletEarned + outcome.payout;
    if (earned > 0) {
      const ref = `${outcome.ownerId}:${outcome.playedAt.toISOString()}`;
      await this.wallet.credit(client, outcome.ownerId, earned, "shift", ref);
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
      }
    }
  }
}
