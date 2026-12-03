const WILDCARD = "://*.";
const WILDCARD_LABEL = "x";

interface OriginPattern {
  protocol: string;
  host: string;
  wildcard: boolean;
}

export type OriginMatcher = (origin: string | undefined) => boolean;

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function parsePattern(entry: string): OriginPattern | null {
  const wildcard = entry.includes(WILDCARD);
  const candidate = wildcard ? entry.replace(WILDCARD, `://${WILDCARD_LABEL}.`) : entry;
  const url = parseUrl(candidate);
  const bareOrigin =
    url !== null &&
    (url.protocol === "http:" || url.protocol === "https:") &&
    url.username === "" &&
    url.password === "" &&
    url.pathname === "/" &&
    url.search === "" &&
    url.hash === "" &&
    !candidate.endsWith("/") &&
    !url.host.includes("*");
  if (!bareOrigin) return null;
  return {
    protocol: url.protocol,
    host: wildcard ? url.host.slice(WILDCARD_LABEL.length) : url.host,
    wildcard,
  };
}

function parseOrigin(origin: string): URL | null {
  const url = parseUrl(origin);
  return url && url.origin === origin ? url : null;
}

export function isOriginPattern(entry: string): boolean {
  return parsePattern(entry) !== null;
}

export function originMatcher(entries: readonly string[]): OriginMatcher {
  const patterns = entries.flatMap((entry) => parsePattern(entry) ?? []);
  return (origin) => {
    const url = origin ? parseOrigin(origin) : null;
    if (!url) return false;
    return patterns.some(
      (pattern) =>
        pattern.protocol === url.protocol &&
        (pattern.wildcard ? url.host.endsWith(pattern.host) : url.host === pattern.host),
    );
  };
}

export function socketOriginAllowed(
  origin: string | undefined,
  host: string | undefined,
  allows: OriginMatcher,
): boolean {
  if (origin === undefined) return true;
  const url = parseOrigin(origin);
  if (!url) return false;
  return url.host === host?.toLowerCase() || allows(origin);
}
