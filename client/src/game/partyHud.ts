import type { Objective } from "./objective.ts";

export const PARTY_GET_READY: Objective = {
  kind: "offShift",
  title: "Get ready",
  detail: "Everyone starts on GO",
};

export const PARTY_TIME_UP: Objective = {
  kind: "offShift",
  title: "Time's up",
  detail: "Waiting for the others",
};

export interface HudFacts {
  party: boolean;
  covered: boolean;
  onShift: boolean;
  pastGo: boolean;
}

export interface HudMode {
  onShift: boolean;
  guides: boolean;
  objective: Objective | undefined;
}

export function hudMode(facts: HudFacts): HudMode {
  const onShift = facts.onShift && !facts.covered;
  const timeUp = facts.covered || facts.pastGo;
  return {
    onShift,
    guides: !facts.covered,
    objective: facts.party && !onShift ? (timeUp ? PARTY_TIME_UP : PARTY_GET_READY) : undefined,
  };
}
