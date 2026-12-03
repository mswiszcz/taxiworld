export interface GameplayFacts {
  drivable: boolean;
  onShift: boolean;
  paused: boolean;
  covered: boolean;
  adBreak: boolean;
}

export function inGameplay(facts: GameplayFacts): boolean {
  return facts.drivable && facts.onShift && !facts.paused && !facts.covered && !facts.adBreak;
}
