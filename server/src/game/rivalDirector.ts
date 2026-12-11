import { INTEREST_RADIUS, RIVAL_DIRECTOR, type Vec2 } from "@taxiworld/shared";
import type { Cab } from "./cab.ts";
import { carriesVip } from "./poaching.ts";

interface MatchedRoute {
  destinationIndex: number;
  expiresAt: number;
}

export interface RelocationOrder {
  bot: Cab;
  position: Vec2;
}

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function nearestHumanDistance(pos: Vec2, humans: readonly Cab[]): number {
  let best = Infinity;
  for (const human of humans) {
    const gap = Math.hypot(pos[0] - human.car.x, pos[1] - human.car.y);
    if (gap < best) best = gap;
  }
  return best;
}

export class RivalDirector {
  private readonly matched = new Map<number, MatchedRoute>();
  private readonly relocateCooldownUntil = new Map<number, number>();
  private lastRelocateAt = 0;

  reset(): void {
    this.matched.clear();
    this.relocateCooldownUntil.clear();
    this.lastRelocateAt = 0;
  }

  selectEvictionOrder(
    bots: readonly Cab[],
    humans: readonly Cab[],
    crownNet: number | null,
  ): Cab[] {
    const activeHumans = humans.filter((human) => !human.parked);
    return [...bots].sort((a, b) => {
      const scoreA = this.evictionScore(a, activeHumans, crownNet);
      const scoreB = this.evictionScore(b, activeHumans, crownNet);
      return scoreA.tier - scoreB.tier || scoreB.dist - scoreA.dist;
    });
  }

  private evictionScore(
    bot: Cab,
    humans: readonly Cab[],
    crownNet: number | null,
  ): { tier: number; dist: number } {
    const dist =
      humans.length > 0 ? nearestHumanDistance([bot.car.x, bot.car.y], humans) : Infinity;
    const inSight = dist <= INTEREST_RADIUS;
    const important = bot.net === crownNet || carriesVip(bot);
    if (!inSight && !bot.fare && !important) return { tier: 0, dist };
    if (!inSight && !important) return { tier: 1, dist };
    if (!important) return { tier: 2, dist };
    return { tier: 3, dist };
  }

  recordHumanPickup(
    humanPos: Vec2,
    destinationIndex: number,
    bots: readonly Cab[],
    now: number,
  ): void {
    const candidates = bots
      .filter((bot) => bot.profile.bot && bot.onShift && !bot.parked && !bot.fare)
      .map((bot) => ({
        bot,
        gap: dist(humanPos, [bot.car.x, bot.car.y]),
      }))
      .filter(
        ({ gap }) =>
          gap >= RIVAL_DIRECTOR.matchMinDistance && gap <= RIVAL_DIRECTOR.matchMaxDistance,
      )
      .sort((a, b) => a.gap - b.gap)
      .slice(0, RIVAL_DIRECTOR.matchMaxBots);

    for (const { bot } of candidates) {
      this.matched.set(bot.net, {
        destinationIndex,
        expiresAt: now + RIVAL_DIRECTOR.matchWindowSeconds,
      });
    }
  }

  consumeMatchedDestination(botNet: number, now: number): number | null {
    const entry = this.matched.get(botNet);
    if (!entry) return null;
    this.matched.delete(botNet);
    return now < entry.expiresAt ? entry.destinationIndex : null;
  }

  planRelocations(
    bots: readonly Cab[],
    humans: readonly Cab[],
    crownNet: number | null,
    spawns: readonly Vec2[],
    corridorHubs: readonly Vec2[],
    now: number,
    random: () => number,
  ): RelocationOrder[] {
    if (now - this.lastRelocateAt < RIVAL_DIRECTOR.relocateIntervalSeconds) return [];
    const activeHumans = humans.filter((human) => human.onShift && !human.parked);
    if (activeHumans.length === 0 || spawns.length === 0) return [];
    this.lastRelocateAt = now;

    const distantIdleBots = bots
      .filter(
        (bot) =>
          bot.profile.bot &&
          bot.onShift &&
          !bot.parked &&
          !bot.fare &&
          bot.net !== crownNet &&
          now >= (this.relocateCooldownUntil.get(bot.net) ?? -Infinity),
      )
      .map((bot) => ({
        bot,
        gap: nearestHumanDistance([bot.car.x, bot.car.y], activeHumans),
      }))
      .filter(({ gap }) => gap > RIVAL_DIRECTOR.relocateBeyondMeters)
      .sort((a, b) => b.gap - a.gap)
      .slice(0, RIVAL_DIRECTOR.relocateMaxPerPulse);

    if (distantIdleBots.length === 0) return [];

    const offscreenSpawns = spawns.filter((spawn) => {
      let minDist = Infinity;
      for (const human of activeHumans) {
        const gap = Math.hypot(spawn[0] - human.car.x, spawn[1] - human.car.y);
        if (gap < RIVAL_DIRECTOR.relocateMinFromHuman) return false;
        if (gap < minDist) minDist = gap;
      }
      return minDist <= RIVAL_DIRECTOR.relocateMaxFromHuman;
    });
    if (offscreenSpawns.length === 0) return [];

    const scored = offscreenSpawns
      .map((spawn) => ({
        spawn,
        score: this.spawnScore(spawn, activeHumans, corridorHubs),
      }))
      .sort((a, b) => b.score - a.score);

    const orders: RelocationOrder[] = [];
    const topPool = scored.slice(0, Math.max(4, Math.min(12, scored.length)));
    for (const { bot } of distantIdleBots) {
      const picked = topPool[Math.floor(random() * topPool.length)]!.spawn;
      this.relocateCooldownUntil.set(bot.net, now + RIVAL_DIRECTOR.relocateCooldownSeconds);
      orders.push({ bot, position: picked });
    }
    return orders;
  }

  private spawnScore(spawn: Vec2, humans: readonly Cab[], corridorHubs: readonly Vec2[]): number {
    let best = -Infinity;
    for (const human of humans) {
      const dx = spawn[0] - human.car.x;
      const dy = spawn[1] - human.car.y;
      const gap = Math.hypot(dx, dy);
      if (gap > RIVAL_DIRECTOR.relocateMaxFromHuman) continue;
      const forwardDot =
        gap > 1e-6
          ? (dx * Math.cos(human.car.heading) + dy * Math.sin(human.car.heading)) / gap
          : 0;
      let hubBonus = 0;
      for (const hub of corridorHubs) {
        if (dist(spawn, hub) <= 300) {
          hubBonus = 0.5;
          break;
        }
      }
      const candidateScore = forwardDot + hubBonus;
      if (candidateScore > best) best = candidateScore;
    }
    return best;
  }
}
