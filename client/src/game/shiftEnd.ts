import type { CarState, DriveInput } from "@taxiworld/shared";

export const DRIFT_STOP_SPEED = 0.6;
const BRAKE_ABOVE = 0.8;
const DRIFT_STEER = 0.85;

export function driftSteerSign(lastSteer: number): 1 | -1 {
  return lastSteer < -0.15 ? -1 : 1;
}

export function driftStopped(state: Pick<CarState, "vx" | "vy">): boolean {
  return Math.hypot(state.vx, state.vy) <= DRIFT_STOP_SPEED;
}

export function driftStopInput(
  state: Pick<CarState, "vx" | "vy" | "heading">,
  steerSign: 1 | -1,
  reducedMotion = false,
): DriveInput {
  const forward = state.vx * Math.cos(state.heading) + state.vy * Math.sin(state.heading);
  return {
    throttle: forward > BRAKE_ABOVE ? -1 : forward < -BRAKE_ABOVE ? 1 : 0,
    steer: reducedMotion ? 0 : steerSign * DRIFT_STEER,
    handbrake: true,
    nitro: false,
  };
}
