import {
  COINS,
  INTEREST_RADIUS,
  coinInReach,
  type CoinGroupView,
  type CoinSite,
  type CoinSiteKind,
  type Vec2,
} from "@taxiworld/shared";

const SITE_WEIGHTS: Record<CoinSiteKind, number> = { ramp: 3, bridge: 3, major: 2, minor: 1 };
const HOTSPOT_FACTOR = 3;

export function coinTarget(cabs: number): number {
  const wanted = Math.round(COINS.base + COINS.perCab * cabs);
  return Math.min(COINS.max, Math.max(COINS.min, wanted));
}

export function siteWeight(site: CoinSite, hotspots: readonly Vec2[]): number {
  const [x, y] = site.anchor;
  const near = hotspots.some(([hx, hy]) => Math.hypot(hx - x, hy - y) <= COINS.hotspotRadius);
  return SITE_WEIGHTS[site.kind] * (near ? HOTSPOT_FACTOR : 1);
}

interface TrailRun {
  net: number;
  count: number;
  lastAt: number;
}

export interface CoinGroup {
  site: CoinSite;
  respawnAt: (number | null)[];
  run: TrailRun | null;
}

export interface CoinCollector {
  net: number;
  car: { x: number; y: number; z: number };
  radius: number;
  coinRadius?: number;
}

export interface CoinPickup {
  site: number;
  coin: number;
  bonus: boolean;
}

export interface CoinGroupState extends CoinGroupView {
  x: number;
  y: number;
}

export class CoinField {
  readonly groups: CoinGroup[] = [];
  private readonly weights: number[];

  constructor(
    private readonly sites: readonly CoinSite[],
    hotspots: readonly Vec2[],
    private readonly random: () => number,
  ) {
    this.weights = sites.map((site) => siteWeight(site, hotspots));
  }

  resize(target: number, viewers: readonly Vec2[], preferNear = false): void {
    const wanted = Math.min(target, this.sites.length);
    const near = preferNear ? viewers : undefined;
    while (this.groups.length < wanted) this.activate(near);
    while (this.groups.length > wanted) this.groups.splice(this.retiree(viewers), 1);
  }

  respawn(now: number): void {
    for (const group of this.groups) {
      group.respawnAt = group.respawnAt.map((at) => (at !== null && now >= at ? null : at));
    }
  }

  respawnAll(): void {
    for (const group of this.groups) {
      group.respawnAt = group.respawnAt.map(() => null);
    }
  }

  collect(collector: CoinCollector, now: number): CoinPickup[] {
    const { car, radius, coinRadius } = collector;
    const pickups: CoinPickup[] = [];
    for (const group of this.groups) {
      const { site } = group;
      const reach = site.reach + radius + COINS.reach + (coinRadius ?? 0);
      if (Math.hypot(site.anchor[0] - car.x, site.anchor[1] - car.y) > reach) continue;
      site.coins.forEach((coin, index) => {
        if (group.respawnAt[index] !== null) return;
        const inReach =
          coinRadius !== undefined
            ? Math.hypot(coin.x - car.x, coin.y - car.y) <= coinRadius &&
              Math.abs(car.z + COINS.bodyLift - coin.z) <= COINS.verticalReach
            : coinInReach(car, radius, coin);
        if (!inReach) return;
        const wasFull = group.respawnAt.every((at) => at === null);
        group.respawnAt[index] = now + COINS.respawnSeconds;
        const bonus = this.advanceRun(group, collector.net, now, wasFull);
        pickups.push({ site: site.index, coin: index, bonus });
      });
    }
    return pickups;
  }

  views(): CoinGroupState[] {
    return this.groups.flatMap((group) => {
      const mask = group.respawnAt.reduce<number>(
        (bits, at, index) => (at === null ? bits | (1 << index) : bits),
        0,
      );
      if (mask === 0) return [];
      const [x, y] = group.site.anchor;
      return [{ site: group.site.index, mask, x, y }];
    });
  }

  private advanceRun(group: CoinGroup, net: number, now: number, wasFull: boolean): boolean {
    const run = group.run;
    if (run && run.net === net && now - run.lastAt <= COINS.trailGapSeconds) {
      run.count++;
      run.lastAt = now;
    } else {
      group.run = wasFull ? { net, count: 1, lastAt: now } : null;
    }
    if (group.run?.count !== group.site.coins.length) return false;
    group.run = null;
    return true;
  }

  private activate(near?: readonly Vec2[]): void {
    const active = new Set(this.groups.map((group) => group.site.index));
    const inactive = this.sites.filter((site) => !active.has(site.index));
    if (inactive.length === 0) return;
    let pool = inactive;
    if (near && near.length > 0) {
      const close = inactive.filter((site) =>
        near.some(([x, y]) => Math.hypot(site.anchor[0] - x, site.anchor[1] - y) <= 200),
      );
      if (close.length > 0) {
        pool = close;
      } else {
        const visible = inactive.filter((site) =>
          near.some(
            ([x, y]) => Math.hypot(site.anchor[0] - x, site.anchor[1] - y) <= INTEREST_RADIUS,
          ),
        );
        if (visible.length > 0) pool = visible;
      }
    }
    let total = 0;
    for (const site of pool) total += this.weights[site.index]!;
    let roll = this.random() * total;
    const site = pool.find((candidate) => (roll -= this.weights[candidate.index]!) < 0) ?? pool[0]!;
    this.groups.push({ site, respawnAt: site.coins.map(() => null), run: null });
  }

  private retiree(viewers: readonly Vec2[]): number {
    const unseen = this.groups.findLastIndex(({ site }) =>
      viewers.every(
        ([x, y]) => Math.hypot(site.anchor[0] - x, site.anchor[1] - y) > INTEREST_RADIUS,
      ),
    );
    return unseen === -1 ? this.groups.length - 1 : unseen;
  }
}
