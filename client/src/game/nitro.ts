import { NITRO } from "@taxiworld/shared";
import { tickToward } from "./presentation.ts";

const REFILL_JUMP = NITRO.styleRefill / 2;

export interface NitroView {
  shown: number;
  ready: boolean;
  boosting: boolean;
  refilled: boolean;
}

export class NitroGauge {
  private level: number | undefined;
  private shown = 0;

  update(level: number, boosting: boolean, dt: number): NitroView {
    const refilled = this.level !== undefined && level - this.level >= REFILL_JUMP;
    this.shown = this.level === undefined ? level : tickToward(this.shown, level, dt);
    this.level = level;
    return {
      shown: this.shown,
      ready: boosting || level >= NITRO.igniteMin,
      boosting,
      refilled,
    };
  }
}
