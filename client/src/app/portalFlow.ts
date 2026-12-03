import {
  GUEST_NAME_PATTERN,
  PARTY,
  parsePartyCode,
  randomCabName,
  type PartyStateMessage,
} from "@taxiworld/shared";
import type { Route } from "../game/partyRoute.ts";
import type { Session } from "./storage.ts";

export type BootDestination = Route | { kind: "instant" };

export interface BootFacts {
  route: Route;
  invite: string | null;
  instant: boolean;
}

export function bootDestination({ route, invite, instant }: BootFacts): BootDestination {
  if (invite !== null) return { kind: "party", code: parsePartyCode(invite) };
  if (instant) return { kind: "instant" };
  return route;
}

export function roomJoinable(state: {
  settings: Pick<PartyStateMessage["settings"], "locked">;
  members: readonly unknown[];
}): boolean {
  return !state.settings.locked && state.members.length < PARTY.maxHumans;
}

export function portalGuestName(
  stored: Session | undefined,
  savedName: string,
  random: () => string = randomCabName,
): string {
  if (stored?.user.guest) return stored.user.username;
  return GUEST_NAME_PATTERN.test(savedName) ? savedName : random();
}

export interface PortalSignIn {
  token: () => Promise<string | null>;
  exchange: (token: string, guestToken: string | undefined) => Promise<Session>;
  stored: Session | undefined;
}

export async function portalSession({
  token,
  exchange,
  stored,
}: PortalSignIn): Promise<Session | undefined> {
  const guest = stored?.user.guest ? stored : undefined;
  const platformToken = await token();
  if (!platformToken) return guest;
  try {
    return await exchange(platformToken, guest?.token);
  } catch {
    return guest;
  }
}

export interface PendingGate {
  run<T>(task: () => Promise<T>): Promise<T>;
  settled(): Promise<void>;
}

export function pendingGate(): PendingGate {
  let pending: Promise<unknown> = Promise.resolve();
  return {
    run(task) {
      const running = task();
      pending = Promise.allSettled([pending, running]);
      return running;
    },
    async settled() {
      let waited: Promise<unknown> | undefined;
      while (waited !== pending) {
        waited = pending;
        await waited;
      }
    },
  };
}
