export const GEAR_TOPS = [0.16, 0.34, 0.54, 0.78, 1.15] as const;

const IDLE_HZ = 46;
const REDLINE_HZ = 150;
const SHIFT_RPM_FLOOR = 0.24;
const HYSTERESIS = 0.04;
const THROTTLE_LIFT = 0.22;

export interface EngineNote {
  gear: number;
  rpm: number;
  frequency: number;
  shifted: -1 | 0 | 1;
}

export class Gearbox {
  private gear = 0;

  update(speedRatio: number, throttle: number): EngineNote {
    const speed = Math.max(0, speedRatio);
    const before = this.gear;
    while (this.gear < GEAR_TOPS.length - 1 && speed > GEAR_TOPS[this.gear]!) this.gear += 1;
    while (this.gear > 0 && speed < GEAR_TOPS[this.gear - 1]! - HYSTERESIS) this.gear -= 1;
    const low = this.gear === 0 ? 0 : GEAR_TOPS[this.gear - 1]! - HYSTERESIS;
    const high = GEAR_TOPS[this.gear]!;
    const within = Math.min(1, Math.max(0, (speed - low) / (high - low)));
    const floor = this.gear === 0 ? 0 : SHIFT_RPM_FLOOR;
    const load = Math.max(0, throttle) * THROTTLE_LIFT;
    const rpm = Math.min(1, floor + (1 - floor) * within + load);
    return {
      gear: this.gear + 1,
      rpm,
      frequency: IDLE_HZ + (REDLINE_HZ - IDLE_HZ) * rpm,
      shifted: this.gear > before ? 1 : this.gear < before ? -1 : 0,
    };
  }

  reset(): void {
    this.gear = 0;
  }
}
