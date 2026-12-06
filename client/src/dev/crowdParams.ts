export const VARIANTS = ["morph", "vat", "static"] as const;
export type CrowdVariant = (typeof VARIANTS)[number];

export const COUNTS = [60, 100, 160] as const;
export type CrowdCount = (typeof COUNTS)[number];

export const PROFILE_CHOICES = ["auto", "desktop", "phone", "low"] as const;
export type ProfileChoice = (typeof PROFILE_CHOICES)[number];

export interface CrowdParams {
  variant: CrowdVariant;
  count: CrowdCount;
  shadows: boolean;
  profile: ProfileChoice;
}

export const CROWD_DEFAULTS: CrowdParams = {
  variant: "morph",
  count: 100,
  shadows: true,
  profile: "auto",
};

function choice<T extends string | number>(
  raw: string | null,
  key: string,
  options: readonly T[],
  fallback: T,
): T {
  if (raw === null) return fallback;
  const found = options.find((option) => String(option) === raw);
  if (found === undefined) {
    throw new Error(`Crowd parameter "${key}" must be one of ${options.join(", ")}`);
  }
  return found;
}

export function parseCrowdParams(search: string): CrowdParams {
  const query = new URLSearchParams(search);
  return {
    variant: choice(query.get("variant"), "variant", VARIANTS, CROWD_DEFAULTS.variant),
    count: choice(query.get("count"), "count", COUNTS, CROWD_DEFAULTS.count),
    shadows:
      choice(
        query.get("shadows"),
        "shadows",
        ["on", "off"],
        CROWD_DEFAULTS.shadows ? "on" : "off",
      ) === "on",
    profile: choice(query.get("profile"), "profile", PROFILE_CHOICES, CROWD_DEFAULTS.profile),
  };
}

export function crowdSearch(params: CrowdParams): string {
  return new URLSearchParams({
    variant: params.variant,
    count: String(params.count),
    shadows: params.shadows ? "on" : "off",
    profile: params.profile,
  }).toString();
}
