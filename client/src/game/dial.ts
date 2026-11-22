const MPS_TO_MPH = 2.236936;
const DIAL_STEP_MPH = 20;
export const DIAL_START_DEGREES = 135;
export const DIAL_SWEEP_DEGREES = 270;

export function dialMaxMph(topSpeed: number): number {
  const mph = topSpeed * MPS_TO_MPH;
  return Math.max(DIAL_STEP_MPH, Math.ceil(mph / DIAL_STEP_MPH) * DIAL_STEP_MPH);
}

export function toMph(metresPerSecond: number): number {
  return Math.round(Math.abs(metresPerSecond) * MPS_TO_MPH);
}

export function dialFraction(mph: number, maxMph: number): number {
  if (maxMph <= 0) return 0;
  return Math.min(1, Math.max(0, mph / maxMph));
}

export function needleDegrees(fraction: number): number {
  return DIAL_START_DEGREES + Math.min(1, Math.max(0, fraction)) * DIAL_SWEEP_DEGREES;
}

export function dialTicks(maxMph: number, step = DIAL_STEP_MPH): number[] {
  const ticks: number[] = [];
  for (let mph = 0; mph <= maxMph; mph += step) ticks.push(mph);
  return ticks;
}

export function polar(cx: number, cy: number, radius: number, degrees: number): [number, number] {
  const radians = (degrees * Math.PI) / 180;
  return [cx + Math.cos(radians) * radius, cy + Math.sin(radians) * radius];
}

export function arcPath(
  cx: number,
  cy: number,
  radius: number,
  fromDegrees: number,
  toDegrees: number,
): string {
  const sweep = Math.max(0, toDegrees - fromDegrees);
  if (sweep === 0) return "";
  const [x0, y0] = polar(cx, cy, radius, fromDegrees);
  const [x1, y1] = polar(cx, cy, radius, toDegrees);
  const large = sweep > 180 ? 1 : 0;
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${radius} ${radius} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
