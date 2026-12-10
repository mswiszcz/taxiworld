import { GUEST_NAME_PATTERN, parsePartyCode, randomCabName } from "@taxiworld/shared";
import type { Route } from "../game/partyRoute.ts";
import type { Session } from "./storage.ts";

export interface BootFacts {
  route: Route;
  invite: string | null;
}

export interface RookieIntroFacts {
  route: Route;
  session: Session | null | undefined;
  introDone: boolean;
}

export function bootDestination({ route, invite }: BootFacts): Route {
  if (invite !== null) return { kind: "party", code: parsePartyCode(invite) };
  return route;
}

export function shouldAutoStartRookieIntro({
  route,
  session,
  introDone,
}: RookieIntroFacts): boolean {
  return route.kind === "landing" && !session && !introDone;
}

export function portalGuestName(
  stored: Session | undefined,
  savedName: string,
  random: () => string = randomCabName,
): string {
  if (stored?.user.guest) return stored.user.username;
  return GUEST_NAME_PATTERN.test(savedName) ? savedName : random();
}
