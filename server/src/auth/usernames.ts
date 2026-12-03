import { USERNAME_PATTERN, isOffensiveName } from "@taxiworld/shared";

const USERNAME_MAX_LENGTH = 20;
export const FALLBACK_USERNAME = "cabbie";

export function sanitizeUsername(raw: string): string | null {
  const name = raw
    .replaceAll(".", "_")
    .replace(/[^A-Za-z0-9_]/g, "")
    .slice(0, USERNAME_MAX_LENGTH);
  return USERNAME_PATTERN.test(name) && !isOffensiveName(name) ? name : null;
}

export function withSuffix(base: string, digits: number): string {
  const suffix = `_${digits}`;
  return `${base.slice(0, USERNAME_MAX_LENGTH - suffix.length)}${suffix}`;
}

export function isSuffixedName(name: string, base: string): boolean {
  const digits = /_(\d+)$/.exec(name)?.[1];
  return digits !== undefined && withSuffix(base, Number(digits)) === name;
}
