import { parsePartyCode } from "@taxiworld/shared";

export type Route = { kind: "landing" } | { kind: "party"; code: string | null };

const PARTY_PATH = /^\/p\/([^/]*)\/?$/;

function decode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

export function parseRoute(pathname: string): Route {
  const match = PARTY_PATH.exec(pathname);
  if (!match) return { kind: "landing" };
  const segment = decode(match[1]!);
  return { kind: "party", code: segment === null ? null : parsePartyCode(segment) };
}

export interface JoinFacts<S> {
  code: string;
  session: S | undefined;
  lastParty: string | undefined;
  notice: string | undefined;
}

export function rejoinSession<S>(facts: JoinFacts<S>): S | undefined {
  if (facts.notice !== undefined || facts.lastParty !== facts.code) return undefined;
  return facts.session;
}

export function partyPath(code: string): string {
  return `/p/${code}`;
}
