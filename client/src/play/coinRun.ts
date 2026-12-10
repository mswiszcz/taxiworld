import {
  COINS,
  WALLET,
  coinInReach,
  coinPresent,
  type CoinGroupView,
  type CoinPoint,
  type CoinSite,
  type GameEvent,
} from "@taxiworld/shared";
import type { Sound } from "../audio/sound.ts";
import { CoinPrediction, coinKey, splitCoinKey } from "../game/coinPrediction.ts";
import { formatCoins } from "../game/format.ts";
import { CoinView } from "../render/coinView.ts";
import type { Eye } from "../render/nearFade.ts";
import type { Particles } from "../render/particles.ts";
import type { CabEffects } from "../render/vfx/cabEffects.ts";
import type { Hud } from "../ui/hud.ts";
import type { WorldPopups } from "../ui/popups.ts";

const STREAK_WINDOW = 1.2;
const POPUP_LIFT = 0.9;
const REMOTE_SPARKS = ["#fff3b0", "#ffd23f"];
const MAGNET_FLIGHT_SECONDS = 0.28;
const MAGNET_ARC_LIFT = 1.4;
const MAGNET_SPIN_RATE = 14;

export interface CoinCollector {
  x: number;
  y: number;
  z: number;
  radius: number;
  magnet?: boolean;
}

interface FlyingCoin {
  coin: CoinPoint;
  startedAt: number;
  duration: number;
}

export interface CoinRunDeps {
  sites: readonly CoinSite[];
  sound: Sound;
  hud: Hud;
  popups: WorldPopups;
  particles: Particles;
  effects: () => CabEffects | undefined;
  reducedMotion: boolean;
  vfx: number;
  shadows: boolean;
}

type CoinEvent = Extract<GameEvent, { kind: "coin" | "coinTrail" }>;

export class CoinRun {
  readonly view: CoinView;
  private readonly prediction = new CoinPrediction();
  private groups: CoinGroupView[] = [];
  private masks = new Map<number, number>();
  private flying: FlyingCoin[] = [];
  private own: CoinCollector | undefined;
  private streak = 0;
  private lastCoinAt = -Infinity;

  constructor(private readonly deps: CoinRunDeps) {
    this.view = new CoinView(deps.sites, deps.reducedMotion, deps.vfx, deps.shadows);
  }

  reset(): void {
    this.prediction.clear();
    this.groups = [];
    this.masks.clear();
    this.flying = [];
    this.own = undefined;
  }

  snapshot(groups: CoinGroupView[], now: number): void {
    this.groups = groups;
    this.masks = new Map(groups.map((group) => [group.site, group.mask]));
    this.prediction.reconcile((key) => this.present(key), now);
  }

  predict(own: CoinCollector | undefined, now: number): void {
    this.own = own;
    if (!own) return;
    for (const group of this.groups) {
      const site = this.deps.sites[group.site];
      if (!site) continue;
      const reach = site.reach + own.radius + COINS.reach;
      if (Math.hypot(site.anchor[0] - own.x, site.anchor[1] - own.y) > reach) continue;
      site.coins.forEach((coin, index) => {
        const key = coinKey(site.index, index);
        if (!coinPresent(group.mask, index) || this.prediction.hidden(key)) return;
        if (!coinInReach(own, own.radius, coin)) return;
        if (this.prediction.predict(key, now)) {
          if (own.magnet && !this.deps.reducedMotion) this.pullCoin(coin, own, now);
          else this.collected(coin, now);
        }
      });
    }
  }

  event(event: CoinEvent, mine: boolean, now: number): void {
    const site = this.deps.sites[event.site];
    if (!site) return;
    if (event.kind === "coinTrail") {
      if (mine) this.bonus(site, event.amount, now);
      return;
    }
    const coin = site.coins[event.coin];
    if (!coin) return;
    if (!mine) {
      this.deps.particles.burst(coin.x, coin.z, -coin.y, 8, REMOTE_SPARKS, 4, 0.5, 0.3);
      return;
    }
    if (!this.prediction.confirm(coinKey(site.index, event.coin), now)) {
      if (this.own?.magnet && !this.deps.reducedMotion) this.pullCoin(coin, this.own, now);
      else this.collected(coin, now);
    }
  }

  draw(time: number, eye: Eye): void {
    const flyingPoses = [];
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const item = this.flying[i]!;
      const u = (time - item.startedAt) / item.duration;
      if (u >= 1 || !this.own) {
        const target = this.own ?? {
          x: item.coin.x,
          y: item.coin.y,
          z: item.coin.z,
        };
        this.collected({ x: target.x, y: target.y, z: target.z + 0.8 }, time);
        this.flying.splice(i, 1);
        continue;
      }
      const ease = u * u;
      const x = item.coin.x + (this.own.x - item.coin.x) * ease;
      const y = item.coin.y + (this.own.y - item.coin.y) * ease;
      const z =
        item.coin.z +
        (this.own.z + 0.8 - item.coin.z) * ease +
        Math.sin(u * Math.PI) * MAGNET_ARC_LIFT;
      flyingPoses.push({
        x,
        y,
        z,
        spin: time * MAGNET_SPIN_RATE + i,
        scale: 1 - 0.3 * u,
      });
    }
    this.view.update({
      time,
      groups: this.groups,
      hidden: (key) => this.prediction.hidden(key),
      flying: flyingPoses,
      eye,
    });
  }

  private pullCoin(coin: CoinPoint, target: CoinCollector, now: number): void {
    this.flying.push({ coin, startedAt: now, duration: MAGNET_FLIGHT_SECONDS });
    this.deps.effects()?.magnetPull(coin.x, coin.z, -coin.y, target.x, target.z + 0.8, -target.y);
  }

  dispose(): void {
    this.view.dispose();
  }

  private present(key: number): boolean {
    const [site, coin] = splitCoinKey(key);
    const mask = this.masks.get(site);
    return mask !== undefined && coinPresent(mask, coin);
  }

  private collected(coin: CoinPoint, now: number): void {
    this.streak = now - this.lastCoinAt < STREAK_WINDOW ? this.streak + 1 : 0;
    this.lastCoinAt = now;
    this.deps.effects()?.coinPop(coin.x, coin.z, -coin.y);
    this.deps.sound.coin(this.streak);
    const label = `+${formatCoins(WALLET.coin)}`;
    this.deps.popups.push(label, "coin", coin.x, coin.y, coin.z + POPUP_LIFT, now);
  }

  private bonus(site: CoinSite, amount: number, now: number): void {
    const value = `+${formatCoins(amount)}`;
    this.deps.hud.tip({ key: "coinTrail", title: "TRAIL BONUS", value, combo: 0 });
    this.deps.sound.trailBonus();
    const top = Math.max(...site.coins.map((coin) => coin.z));
    this.deps.popups.push(
      `TRAIL ${value}`,
      "bonus",
      site.anchor[0],
      site.anchor[1],
      top + 1.5,
      now,
    );
  }
}
