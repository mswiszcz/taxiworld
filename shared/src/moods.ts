export const CITY_MOODS = ["sunny", "sunset", "dusk", "wet"] as const;
export type CityMood = (typeof CITY_MOODS)[number];

export const DEFAULT_CITY_MOOD: CityMood = "sunny";
export const PUBLIC_MOOD_ROTATION: readonly CityMood[] = ["sunny", "dusk", "sunset", "wet"];

export const RANDOM_MOOD = "random";
export const PARTY_MOOD_CHOICES = [RANDOM_MOOD, ...CITY_MOODS] as const;
export type PartyMoodChoice = (typeof PARTY_MOOD_CHOICES)[number];

export const CITY_MOOD_LABELS: Record<CityMood, string> = {
  sunny: "Sunny London",
  sunset: "Westminster Sunset",
  dusk: "Soho Dusk (Neon)",
  wet: "After the Shower",
};

export function isCityMood(value: unknown): value is CityMood {
  return typeof value === "string" && (CITY_MOODS as readonly string[]).includes(value);
}

export function pickPublicMood(waveIndex: number): CityMood {
  const len = PUBLIC_MOOD_ROTATION.length;
  const idx = ((Math.trunc(waveIndex) % len) + len) % len;
  return PUBLIC_MOOD_ROTATION[idx]!;
}
