export const CONFIRM_SECONDS = 0.5;
export const RETRY_SECONDS = 1;
export const CONFIRMED_HOLD_SECONDS = 2;
const COINS_PER_SITE = 16;

export function coinKey(site: number, coin: number): number {
  return site * COINS_PER_SITE + coin;
}

export function splitCoinKey(key: number): [site: number, coin: number] {
  return [Math.floor(key / COINS_PER_SITE), key % COINS_PER_SITE];
}

interface Guess {
  at: number;
  confirmed: boolean;
}

export class CoinPrediction {
  private readonly guesses = new Map<number, Guess>();
  private readonly refused = new Map<number, number>();

  predict(key: number, now: number): boolean {
    if (this.guesses.has(key) || (this.refused.get(key) ?? -Infinity) > now) return false;
    this.guesses.set(key, { at: now, confirmed: false });
    return true;
  }

  confirm(key: number, now: number): boolean {
    const guess = this.guesses.get(key);
    if (guess) guess.confirmed = true;
    else this.guesses.set(key, { at: now, confirmed: true });
    return guess !== undefined;
  }

  hidden(key: number): boolean {
    return this.guesses.has(key);
  }

  reconcile(present: (key: number) => boolean, now: number): number[] {
    const restored: number[] = [];
    for (const [key, guess] of this.guesses) {
      const age = now - guess.at;
      if (!present(key) || (guess.confirmed && age > CONFIRMED_HOLD_SECONDS)) {
        this.guesses.delete(key);
      } else if (!guess.confirmed && age > CONFIRM_SECONDS) {
        this.guesses.delete(key);
        this.refused.set(key, now + RETRY_SECONDS);
        restored.push(key);
      }
    }
    for (const [key, until] of this.refused) if (until <= now) this.refused.delete(key);
    return restored;
  }

  clear(): void {
    this.guesses.clear();
    this.refused.clear();
  }
}
