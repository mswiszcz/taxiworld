import { MathUtils } from "three";

const CLEAR_WITHIN = 1;
const FULL_FROM = 3;

export interface Eye {
  x: number;
  y: number;
  z: number;
}

export function nearFade(eye: Eye | undefined, x: number, y: number, z: number): number {
  if (!eye) return 1;
  const distance = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
  return MathUtils.smoothstep(distance, CLEAR_WITHIN, FULL_FROM);
}
