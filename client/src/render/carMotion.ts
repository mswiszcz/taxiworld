export const PUMP_SECONDS = 1.3;
export const DOOR_SECONDS = 1.2;

const ARM_RAISED = 1.9;
const DOOR_OPEN = 1.15;

function ramp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function armRaise(elapsed: number): number {
  if (elapsed < 0 || elapsed >= PUMP_SECONDS) return 0;
  const envelope = Math.min(ramp(elapsed / 0.15), ramp((PUMP_SECONDS - elapsed) / 0.25));
  const pump = 0.35 * Math.sin(elapsed * 18);
  return envelope * (ARM_RAISED + pump);
}

export function doorSwing(elapsed: number): number {
  if (elapsed < 0 || elapsed >= DOOR_SECONDS) return 0;
  const opening = ramp(elapsed / 0.15);
  const closing = ramp((DOOR_SECONDS - elapsed) / 0.35);
  return DOOR_OPEN * Math.min(opening, closing);
}
