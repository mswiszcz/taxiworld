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
      : `${facts.waiting} waiting nearby · follow the arrow`;
  return { kind: "find", title: "Find a fare", detail };
}
