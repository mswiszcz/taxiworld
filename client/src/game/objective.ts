import { formatDistance } from "./format.ts";

export interface DropoffLabel {
  kicker: string;
  title: string;
}

export function dropoffLabel(name: string, metres: number | undefined): DropoffLabel {
  const title = name.toUpperCase();
  if (metres === undefined) return { kicker: "DROP-OFF", title };
  return { kicker: `DROP-OFF · ${formatDistance(metres).toUpperCase()}`, title };
}

export function tourHopOffLabel(
  name: string,
  count: number,
  metres: number | undefined,
): DropoffLabel {
  const title = name.toUpperCase();
  if (metres === undefined) return { kicker: `🚌 HOP-OFF ×${count}`, title };
  return {
    kicker: `🚌 HOP-OFF ×${count} · ${formatDistance(metres).toUpperCase()}`,
    title,
  };
}

export interface ObjectiveFacts {
  onShift: boolean;
  destination: string | undefined;
  waiting: number;
}

export interface Objective {
  kind: "offShift" | "find" | "deliver";
  title: string;
  detail: string;
}

export function objective(facts: ObjectiveFacts): Objective {
  if (!facts.onShift) return { kind: "offShift", title: "Off shift", detail: "Start a new shift" };
  if (facts.destination !== undefined) {
    return { kind: "deliver", title: `Take your fare to ${facts.destination}`, detail: "Hurry!" };
  }
  const detail =
    facts.waiting === 0
      ? "Nobody waiting nearby"
      : `${facts.waiting} waiting nearby · see the minimap`;
  return { kind: "find", title: "Find a fare", detail };
}
