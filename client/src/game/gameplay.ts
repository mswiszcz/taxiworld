import type { ConnectionStatus } from "../net/socket.ts";

export interface GameplayFacts {
  connection: ConnectionStatus["kind"];
  drivable: boolean;
  onShift: boolean;
  paused: boolean;
  covered: boolean;
  adBreak: boolean;
}

export function inGameplay(facts: GameplayFacts): boolean {
  return (
    facts.connection === "open" &&
    facts.drivable &&
    facts.onShift &&
    !facts.paused &&
    !facts.covered &&
    !facts.adBreak
  );
}
