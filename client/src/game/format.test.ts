import { describe, expect, it } from "vitest";
import { TIPS } from "@taxiworld/shared";
import {
  formatClock,
  formatDistance,
  formatMoney,
  formatRank,
  guestKeepPrompt,
  guestLoginHint,
  itemName,
  poachNotice,
  shakedownNotice,
  tipPanel,
} from "./format.ts";

describe("formatClock", () => {
  it("pads seconds", () => {
    expect(formatClock(65)).toBe("1:05");
  });

  it("rounds partial seconds up", () => {
    expect(formatClock(59.2)).toBe("1:00");
  });

  describe("with negative time", () => {
    it("shows zero", () => {
      expect(formatClock(-3)).toBe("0:00");
    });
  });
});

describe("formatMoney", () => {
  it("shows two decimals", () => {
    expect(formatMoney(1.5)).toBe("£1.50");
  });

  it("groups thousands", () => {
    expect(formatMoney(1234.567)).toBe("£1,234.57");
  });
});

describe("tipPanel", () => {
  it("titles the panel with the tip label", () => {
    expect(tipPanel("drift", 1.5, 1)).toEqual({
      key: "drift",
      title: TIPS.drift.label.toUpperCase(),
      value: "+£1.50",
      combo: 1,
    });
  });

  describe("with an air tip and air time", () => {
    it("adds the seconds to the title", () => {
      expect(tipPanel("air", 1.5, 2, { airTime: 1.64 }).title).toBe(
        `${TIPS.air.label.toUpperCase()} 1.6 s`,
      );
    });
  });

  describe("with a ground tip and air time", () => {
    it("keeps the plain title", () => {
      expect(tipPanel("nearMiss", 2, 1, { airTime: 1.2 }).title).toBe(
        TIPS.nearMiss.label.toUpperCase(),
      );
    });
  });

  describe("with a shortcut tip and a shortcut name", () => {
    it("titles the panel with the shortcut name", () => {
      expect(tipPanel("shortcut", 4, 1, { shortcutName: "Jubilee Dash" }).title).toBe(
        "JUBILEE DASH",
      );
    });
  });

  describe("with a shortcut tip and no shortcut name", () => {
    it("titles the panel with the shortcut label", () => {
      expect(tipPanel("shortcut", 4, 1).title).toBe(TIPS.shortcut.label.toUpperCase());
    });
  });
});

describe("formatDistance", () => {
  describe("with less than a hundred metres", () => {
    it("rounds to whole metres", () => {
      expect(formatDistance(47.4)).toBe("47 m");
    });

    it("shows zero", () => {
      expect(formatDistance(0)).toBe("0 m");
    });

    it("rounds 99.6 up to 100", () => {
      expect(formatDistance(99.6)).toBe("100 m");
    });
  });

  describe("with a hundred metres or more", () => {
    it("rounds to the nearest ten", () => {
      expect(formatDistance(1236)).toBe("1240 m");
    });

    it("rounds to the nearest ten at the low end", () => {
      expect(formatDistance(104)).toBe("100 m");
    });
  });

  describe("with negative distance", () => {
    it("clamps to zero", () => {
      expect(formatDistance(-5)).toBe("0 m");
    });
  });
});

describe("formatRank", () => {
  it("shows position of total", () => {
    expect(formatRank(7, 63)).toBe("#7 of 63");
  });

  describe("without ranked cabs", () => {
    it("shows a dash", () => {
      expect(formatRank(0, 0)).toBe("–");
    });
  });
});

describe("itemName", () => {
  it("uses the roster name", () => {
    expect(itemName("tubeExpress")).toBe("Tube Express");
    expect(itemName("superBumper")).toBe("Super Bumper");
    expect(itemName("royalEscort")).toBe("Royal Escort");
    expect(itemName("oilSlick")).toBe("Oil Slick");
    expect(itemName("rocketSpring")).toBe("Rocket Spring");
  });
});

describe("poachNotice", () => {
  const names = (net: number) => (net === 2 ? "Rival" : "Someone");
  const poach = { net: 1, victim: 2, tip: 3, bounty: 0 };

  describe("when you poach", () => {
    it("shouts the tip", () => {
      expect(poachNotice(poach, 1, names)).toEqual({ lines: ["POACHED! +£3.00"], tone: "good" });
    });

    it("adds the crown bounty", () => {
      const notice = poachNotice({ ...poach, bounty: 10 }, 1, names);
      expect(notice?.lines).toEqual(["POACHED! +£3.00", "+£10.00 BOUNTY"]);
    });

    it("shouts yoinked and revenge when present", () => {
      const notice = poachNotice({ ...poach, instant: true, revenge: 25 }, 1, names);
      expect(notice).toEqual({
        lines: ["YOINKED! +£3.00", "+£25.00 REVENGE"],
        tone: "good",
      });
    });

    it("notes back-seat stacking on a queued yoink", () => {
      const notice = poachNotice({ ...poach, instant: true, queued: true }, 1, names);
      expect(notice).toEqual({
        lines: ["YOINKED! +£3.00", "QUEUED IN BACK SEAT"],
        tone: "good",
      });
    });
  });

  describe("when you are the victim", () => {
    it("names the attacker", () => {
      const notice = poachNotice({ ...poach, net: 2, victim: 1 }, 1, names);
      expect(notice).toEqual({ lines: ["Passenger stolen by Rival!"], tone: "bad" });
    });

    it("notes instant yoinks", () => {
      const notice = poachNotice({ ...poach, net: 2, victim: 1, instant: true }, 1, names);
      expect(notice).toEqual({ lines: ["Passenger yoinked by Rival!"], tone: "bad" });
    });
  });

  describe("when two rivals clash", () => {
    it("says nothing", () => {
      expect(poachNotice({ ...poach, net: 3, victim: 4 }, 1, names)).toBeUndefined();
    });
  });
});

describe("shakedownNotice", () => {
  const names = (net: number) => (net === 2 ? "Rival" : "Someone");
  const shakedown = { net: 1, victim: 2, money: 12, coins: 5 };

  it("shouts the take when you shake down", () => {
    expect(shakedownNotice(shakedown, 1, names)).toEqual({
      lines: ["SHAKEDOWN!", "+£12.00", "+5 ◉"],
      tone: "good",
    });
  });

  it("names the attacker when you are shaken down", () => {
    expect(shakedownNotice({ ...shakedown, net: 2, victim: 1 }, 1, names)).toEqual({
      lines: ["SHAKEN DOWN by Rival!"],
      tone: "bad",
    });
  });

  it("says nothing to bystanders", () => {
    expect(shakedownNotice({ ...shakedown, net: 3, victim: 4 }, 1, names)).toBeUndefined();
  });
});

describe("guestKeepPrompt", () => {
  describe("with own accounts", () => {
    it("asks to register", () => {
      expect(guestKeepPrompt({ allowsOwnAccounts: true })).toBe(
        "Register to keep your cabs on any device and join the leaderboard.",
      );
    });
  });

  describe("without any accounts", () => {
    it("asks nothing", () => {
      expect(guestKeepPrompt({ allowsOwnAccounts: false })).toBeUndefined();
    });
  });
});

describe("guestLoginHint", () => {
  describe("with own accounts", () => {
    it("points to the garage", () => {
      expect(guestLoginHint({ allowsOwnAccounts: true })).toBe(
        "Playing as a guest. Log in from the garage to keep scores.",
      );
    });
  });

  describe("without any accounts", () => {
    it("says nothing", () => {
      expect(guestLoginHint({ allowsOwnAccounts: false })).toBeUndefined();
    });
  });
});
