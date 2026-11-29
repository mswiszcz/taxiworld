import type { CarView } from "@taxiworld/shared";
import { GO, type CeremonyBeat } from "./ceremony.ts";

const GO_HOLD_SECONDS = 0.75;

export function secondsToGo(
  startTick: number,
  snapshotTick: number,
  sinceSnapshotMs: number,
  tickRate: number,
): number {
  return (startTick - snapshotTick) / tickRate - sinceSnapshotMs / 1000;
}

export function countdownBeat(seconds: number, countdownSeconds: number): CeremonyBeat | undefined {
  if (seconds <= -GO_HOLD_SECONDS) return undefined;
  if (seconds <= 0) return { index: countdownSeconds, label: GO, go: true };
  const remaining = Math.min(countdownSeconds, Math.ceil(seconds));
  return { index: countdownSeconds - remaining, label: String(remaining), go: false };
}

export function isBenched(cab: Pick<CarView, "parked" | "onShift">): boolean {
  return cab.parked && !cab.onShift;
}
