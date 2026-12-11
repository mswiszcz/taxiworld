import {
  RUSH_PASS_TIERS,
  currentRushSeason,
  rushPassProgress,
  type RushPassState,
  type RushPassTrack,
} from "@taxiworld/shared";
import type { Pool } from "pg";
import type { Queryable } from "./transaction.ts";

interface ProgressRow {
  xp: number;
  premium_unlocked: boolean;
}

interface ClaimRow {
  tier: number;
  track: RushPassTrack;
}

export class RushPassRepository {
  constructor(private readonly pool: Pool) {}

  async state(
    ownerId: string,
    at: Date = new Date(),
    db: Queryable = this.pool,
  ): Promise<RushPassState> {
    const season = currentRushSeason(at);
    const [progressResult, claimsResult] = await Promise.all([
      db.query<ProgressRow>(
        "SELECT xp, premium_unlocked FROM rush_pass_progress WHERE owner_id = $1 AND season_id = $2",
        [ownerId, season.seasonId],
      ),
      db.query<ClaimRow>(
        "SELECT tier, track FROM rush_pass_claims WHERE owner_id = $1 AND season_id = $2 ORDER BY tier ASC",
        [ownerId, season.seasonId],
      ),
    ]);
    const xp = progressResult.rows[0]?.xp ?? 0;
    const premiumUnlocked = progressResult.rows[0]?.premium_unlocked ?? false;
    const claimedFree: number[] = [];
    const claimedPremium: number[] = [];
    for (const row of claimsResult.rows) {
      if (row.track === "free") claimedFree.push(row.tier);
      else claimedPremium.push(row.tier);
    }
    return {
      ...season,
      xp,
      ...rushPassProgress(xp),
      premiumUnlocked,
      claimedFree,
      claimedPremium,
      tiers: RUSH_PASS_TIERS,
    };
  }

  async addXp(client: Queryable, ownerId: string, seasonId: string, delta: number): Promise<void> {
    const amount = Math.floor(delta);
    if (amount <= 0) return;
    await client.query(
      `INSERT INTO rush_pass_progress (owner_id, season_id, xp, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (owner_id, season_id) DO UPDATE SET
         xp = rush_pass_progress.xp + EXCLUDED.xp,
         updated_at = now()`,
      [ownerId, seasonId, amount],
    );
  }

  async unlockPremium(client: Queryable, ownerId: string, seasonId: string): Promise<void> {
    await client.query(
      `INSERT INTO rush_pass_progress (owner_id, season_id, xp, premium_unlocked, updated_at)
       VALUES ($1, $2, 0, true, now())
       ON CONFLICT (owner_id, season_id) DO UPDATE SET
         premium_unlocked = true,
         updated_at = now()`,
      [ownerId, seasonId],
    );
  }

  async recordClaim(
    client: Queryable,
    ownerId: string,
    seasonId: string,
    tier: number,
    track: RushPassTrack,
  ): Promise<boolean> {
    const { rowCount } = await client.query(
      `INSERT INTO rush_pass_claims (owner_id, season_id, tier, track)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING`,
      [ownerId, seasonId, tier, track],
    );
    return (rowCount ?? 0) > 0;
  }

  async transferOwner(client: Queryable, fromOwner: string, toOwner: string): Promise<void> {
    await client.query(
      `INSERT INTO rush_pass_progress (owner_id, season_id, xp, premium_unlocked, updated_at)
       SELECT $2, season_id, xp, premium_unlocked, now()
       FROM rush_pass_progress WHERE owner_id = $1
       ON CONFLICT (owner_id, season_id) DO UPDATE SET
         xp = rush_pass_progress.xp + EXCLUDED.xp,
         premium_unlocked = rush_pass_progress.premium_unlocked OR EXCLUDED.premium_unlocked,
         updated_at = now()`,
      [fromOwner, toOwner],
    );
    await client.query(
      `INSERT INTO rush_pass_claims (owner_id, season_id, tier, track, claimed_at)
       SELECT $2, season_id, tier, track, claimed_at
       FROM rush_pass_claims WHERE owner_id = $1
       ON CONFLICT DO NOTHING`,
      [fromOwner, toOwner],
    );
    await client.query("DELETE FROM rush_pass_progress WHERE owner_id = $1", [fromOwner]);
    await client.query("DELETE FROM rush_pass_claims WHERE owner_id = $1", [fromOwner]);
  }
}
