import { NITRO } from "@taxiworld/shared";
import { tickToward } from "./presentation.ts";

export const NITRO_SEGMENTS = Math.round(1 / NITRO.dashCost);
const REFILL_JUMP = NITRO.tipRefill / 2;
const EPSILON = 1e-9;

export interface NitroView {
  fills: number[];
  shown: number;
  charges: number;
  ready: boolean;
  refilled: boolean;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function nitroFills(level: number): number[] {
  const charges = clamp01(level) * NITRO_SEGMENTS;
  return Array.from({ length: NITRO_SEGMENTS }, (_, index) => clamp01(charges - index));
}

export class NitroGauge {
  private level: number | undefined;
  private shown = 0;

  update(level: number, dt: number): NitroView {
    const refilled = this.level !== undefined && level - this.level >= REFILL_JUMP;
    this.shown = this.level === undefined ? level : tickToward(this.shown, level, dt);
    this.level = level;
    const charges = Math.floor(level / NITRO.dashCost + EPSILON);
    return {
      fills: nitroFills(this.shown),
      shown: this.shown,
      charges,
      ready: charges >= 1,
      refilled,
    };
  }
}
