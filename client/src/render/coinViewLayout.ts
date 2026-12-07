import type { CoinSite } from "@taxiworld/shared";
import { hoopBulbOffsets } from "./coinViewGeometry.ts";
import { lodShare, type LodBand } from "./vfx/fxBudget.ts";
import { glintHash, glintPhase } from "./vfx/glint.ts";

export const COIN_NEAR = 40;
const COIN_BANDS: readonly LodBand[] = [
  { within: COIN_NEAR, share: 1 },
  { within: 100, share: 0.5 },
  { within: 180, share: 0.25 },
];
const HOOP_RANGE = 320;
const COIN_SALT = 8192;
const BOB = 0.12;
const GLINT_LIFT = 0.55;
const GLINT_SIDE = 0.25;
const HOOP_GLINT_SALT = 4096;
const HOOP_GLINT_BOOST = 1.5;

export interface GlintSpot {
  x: number;
  y: number;
  z: number;
  phase: number;
}

export function coinShown(site: number, index: number, distance: number, budget: number): boolean {
  if (distance <= COIN_NEAR) return true;
  return glintHash(site + COIN_SALT, index) < lodShare(distance, COIN_BANDS) * budget;
}

export const hoopShown = (distance: number): boolean => distance <= HOOP_RANGE;

export const hasHoop = (site: CoinSite): boolean => site.kind === "ramp" || site.kind === "bridge";

export const coinSpinPhase = (site: number, index: number): number => site * 0.7 + index * 0.45;

export const coinBob = (site: number, index: number, time: number): number =>
  Math.sin(time * 2.4 + coinSpinPhase(site, index)) * BOB;

export function coinGlintSpot(
  site: CoinSite,
  index: number,
  time: number,
  share: number,
  into: GlintSpot = { x: 0, y: 0, z: 0, phase: 0 },
): GlintSpot | undefined {
  const coin = site.coins[index];
  const phase = glintPhase(site.index, index, share);
  if (!coin || phase === undefined) return undefined;
  into.x = coin.x + GLINT_SIDE;
  into.y = coin.z + coinBob(site.index, index, time) + GLINT_LIFT;
  into.z = -coin.y;
  into.phase = phase;
  return into;
}

export function hoopGlintSpots(site: CoinSite, centre: number, share: number): GlintSpot[] {
  const yaw = site.heading + Math.PI / 2;
  const spots: GlintSpot[] = [];
  hoopBulbOffsets().forEach(({ right, up }, bulb) => {
    const phase = glintPhase(site.index + HOOP_GLINT_SALT, bulb, share * HOOP_GLINT_BOOST);
    if (phase === undefined) return;
    spots.push({
      x: site.anchor[0] + right * Math.cos(yaw),
      y: centre + up,
      z: -site.anchor[1] - right * Math.sin(yaw),
      phase,
    });
  });
  return spots;
}
