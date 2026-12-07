export type SignalAspect = "red" | "amber" | "green";

export interface SignalPlan {
  offset: number;
  group: 0 | 1;
}

export const SIGNAL_CYCLE = 30;
const GREEN = 12;
const AMBER = 3;

export const SIGNAL_LAMPS: Record<SignalAspect, string> = {
  red: "signal_red",
  amber: "signal_amber",
  green: "signal_green",
};

export function signalAspect(time: number, { offset, group }: SignalPlan): SignalAspect {
  const half = SIGNAL_CYCLE / 2;
  const t = (((time + offset + group * half) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  if (t < GREEN) return "green";
  return t < GREEN + AMBER ? "amber" : "red";
}
