import { NITRO } from "@taxiworld/shared";
import { tickToward } from "./presentation.ts";

const REFILL_JUMP = NITRO.styleRefill / 2;

export interface NitroView {
  shown: number;
  ready: boolean;
  becameReady: boolean;
  boosting: boolean;
  refilled: boolean;
}

export class NitroGauge {
  private level: number | undefined;
  private shown = 0;
  private wasReady: boolean | undefined;

  update(level: number, boosting: boolean, dt: number): NitroView {
    const refilled = this.level !== undefined && level - this.level >= REFILL_JUMP;
    this.shown = this.level === undefined ? level : tickToward(this.shown, level, dt);
    this.level = level;
    const ready = boosting || level >= NITRO.igniteMin;
    const becameReady = this.wasReady === false && ready;
    this.wasReady = ready;
    return {
      shown: this.shown,
      ready,
      becameReady,
      boosting,
      refilled,
    };
  }
}
