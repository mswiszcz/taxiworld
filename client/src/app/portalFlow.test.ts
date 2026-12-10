import { GUEST_NAME_PATTERN } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { bootDestination, portalGuestName, shouldAutoStartRookieIntro } from "./portalFlow.ts";
import type { Session } from "./storage.ts";

const guest: Session = {
  token: "guest-t0k",
  user: { id: "g1", username: "SpeedyPearl", guest: true },
};
const account: Session = {
  token: "acc-t0k",
  user: { id: "u1", username: "Cheese_TLNU", guest: false },
};

describe("bootDestination", () => {
  const landing = { kind: "landing" } as const;

  describe("with an invite party", () => {
    it("opens that party", () => {
      expect(bootDestination({ route: landing, invite: "k7qx" })).toEqual({
        kind: "party",
        code: "K7QX",
      });
    });

    it("opens nothing for a malformed code", () => {
      expect(bootDestination({ route: landing, invite: "nope!" })).toEqual({
        kind: "party",
        code: null,
      });
    });
  });

  describe("without an invite party", () => {
    it("follows the route", () => {
      const route = { kind: "party", code: "K7QX" } as const;
      expect(bootDestination({ route, invite: null })).toBe(route);
      expect(bootDestination({ route: landing, invite: null })).toBe(landing);
    });
  });
});

describe("portalGuestName", () => {
  it("keeps the stored guest name", () => {
    expect(portalGuestName(guest, "Other", () => "Random")).toBe("SpeedyPearl");
  });

  it("reuses a valid saved name", () => {
    expect(portalGuestName(undefined, "Cabby_99", () => "Random")).toBe("Cabby_99");
  });

  it("ignores an account session", () => {
    expect(portalGuestName(account, "", () => "Random")).toBe("Random");
  });

  it("draws a name for an invalid saved one", () => {
    expect(portalGuestName(undefined, "no spaces!", () => "Random")).toBe("Random");
    expect(portalGuestName(undefined, "")).toMatch(GUEST_NAME_PATTERN);
  });
});

describe("shouldAutoStartRookieIntro", () => {
  const landing = { kind: "landing" } as const;

  it("starts rookie intro only for brand-new landing visitors with no session and intro not done", () => {
    expect(
      shouldAutoStartRookieIntro({ route: landing, session: undefined, introDone: false }),
    ).toBe(true);
    expect(shouldAutoStartRookieIntro({ route: landing, session: null, introDone: false })).toBe(
      true,
    );
  });

  it("skips rookie intro for party invites, returning sessions, or finished intros", () => {
    expect(
      shouldAutoStartRookieIntro({
        route: { kind: "party", code: "K7QX" },
        session: null,
        introDone: false,
      }),
    ).toBe(false);
    expect(shouldAutoStartRookieIntro({ route: landing, session: guest, introDone: false })).toBe(
      false,
    );
    expect(shouldAutoStartRookieIntro({ route: landing, session: null, introDone: true })).toBe(
      false,
    );
  });
});
