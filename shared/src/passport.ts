export const PASSPORT = {
  stampCoins: 10,
  goldCoins: 10,
  pageCoins: 150,
  goldPageCoins: 300,
} as const;

export interface StampView {
  landmark: string;
  gold: boolean;
}

export type StampKind = "stamp" | "gold";

export interface StampResult {
  stamp: StampKind | null;
  coins: number;
}

/** Ids of the landmarks that have a drop-off point, in `landmarks` order. `dropoffs[i]` belongs to `landmarks[i]`. */
export function passportPage(
  landmarks: readonly { id: string }[],
  dropoffs: readonly (unknown | null)[],
): string[] {
  const page: string[] = [];
  landmarks.forEach((landmark, index) => {
    const dropoff = dropoffs[index];
    if (dropoff !== null && dropoff !== undefined) page.push(landmark.id);
  });
  return page;
}

/** Applies one paid drop-off to `passport` (landmark id → gold) and returns what it earned. Mutates `passport`. */
export function stampLandmark(
  passport: Map<string, boolean>,
  page: readonly string[],
  landmark: string,
  speedy: boolean,
): StampResult {
  if (!page.includes(landmark)) return { stamp: null, coins: 0 };

  const held = passport.get(landmark);
  let stamp: StampKind;
  let coins: number;
  let becameGold: boolean;

  if (held === undefined) {
    passport.set(landmark, speedy);
    stamp = speedy ? "gold" : "stamp";
    coins = PASSPORT.stampCoins + (speedy ? PASSPORT.goldCoins : 0);
    becameGold = speedy;
  } else if (held === false && speedy) {
    passport.set(landmark, true);
    stamp = "gold";
    coins = PASSPORT.goldCoins;
    becameGold = true;
  } else {
    return { stamp: null, coins: 0 };
  }

  if (held === undefined && page.every((id) => passport.has(id))) {
    coins += PASSPORT.pageCoins;
  }
  if (becameGold && page.every((id) => passport.get(id) === true)) {
    coins += PASSPORT.goldPageCoins;
  }
  return { stamp, coins };
}
