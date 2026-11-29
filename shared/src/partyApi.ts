import type { PartyPhase } from "./party.ts";

export interface CreatePartyResponse {
  code: string;
  ws: string;
}

export interface PartySummary {
  code: string;
  phase: PartyPhase;
  humans: number;
  locked: boolean;
  hostName: string;
}

export interface PartyLookupResponse extends PartySummary {
  ws: string;
}

export interface PartyNotFoundResponse {
  error: string;
}
