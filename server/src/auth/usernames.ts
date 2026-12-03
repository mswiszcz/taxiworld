import { USERNAME_PATTERN } from "@taxiworld/shared";

const USERNAME_MAX_LENGTH = 20;
const FALLBACK_USERNAME = "cabbie";

export function sanitizeUsername(raw: string): string {
  const name = raw
    .replaceAll(".", "_")
    .replace(/[^A-Za-z0-9_]/g, "")
    .slice(0, USERNAME_MAX_LENGTH);
  return USERNAME_PATTERN.test(name) ? name : FALLBACK_USERNAME;
}

export function withSuffix(base: string, digits: number): string {
  const suffix = `_${digits}`;
  return `${base.slice(0, USERNAME_MAX_LENGTH - suffix.length)}${suffix}`;
}
