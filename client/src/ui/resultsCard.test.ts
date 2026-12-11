import { afterEach, describe, expect, it, vi } from "vitest";
import { CAR_IDS, CARS, DEFAULT_QUICK_CHAT_WHEEL, EMPTY_PROGRESS } from "@taxiworld/shared";
import {
  chooseRewardedCta,
  closestGoal,
  resultsCallout,
  resultsView,
  type ResultsCard,
  type ResultsExtras,
} from "./resultsCard.ts";

interface MockElement {
  tag: string;
  className: string;
  textContent: string;
  hidden: boolean;
  disabled: boolean;
  attrs: Map<string, string>;
  classes: Set<string>;
  style: { setProperty: (k: string, v: string) => void };
  children: MockElement[];
  classList: {
    toggle: (name: string, force?: boolean) => boolean;
    contains: (name: string) => boolean;
    add: (name: string) => void;
    remove: (name: string) => void;
  };
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  append: (...items: (MockElement | string | null | undefined | false)[]) => void;
  replaceChildren: (...items: (MockElement | string | null | undefined | false)[]) => void;
  addEventListener: (event: string, fn: () => void) => void;
  focus: ReturnType<typeof vi.fn>;
  click: () => void;
}

function setupMockDom() {
  const all: MockElement[] = [];
  const make = (tag: string): MockElement => {
    const attrs = new Map<string, string>();
    const classes = new Set<string>();
    const listeners = new Map<string, Set<() => void>>();
    const node: MockElement = {
      tag,
      className: "",
      textContent: "",
      hidden: false,
      disabled: false,
      attrs,
      classes,
      style: { setProperty: () => {} },
      children: [],
      classList: {
        toggle(name, force) {
          const on = force ?? !classes.has(name);
          if (on) classes.add(name);
          else classes.delete(name);
          return on;
        },
        contains(name) {
          return classes.has(name) || node.className.split(/\s+/).includes(name);
        },
        add(name) {
          classes.add(name);
        },
        remove(name) {
          classes.delete(name);
        },
      },
      setAttribute(k, v) {
        if (k === "class") {
          node.className = v;
          for (const cls of v.split(/\s+/).filter(Boolean)) classes.add(cls);
        }
        if (k === "hidden") node.hidden = true;
        attrs.set(k, v);
      },
      getAttribute(k) {
        return attrs.get(k) ?? null;
      },
      append(...items) {
        for (const item of items) {
          if (!item) continue;
          if (typeof item === "string") {
            node.textContent += item;
          } else {
            node.children.push(item);
            node.textContent += item.textContent;
          }
        }
      },
      replaceChildren(...items) {
        node.children = [];
        node.textContent = "";
        node.append(...items);
      },
      addEventListener(event, fn) {
        const set = listeners.get(event) ?? new Set();
        set.add(fn);
        listeners.set(event, set);
      },
      focus: vi.fn(),
      click() {
        for (const fn of listeners.get("click") ?? []) fn();
      },
    };
    all.push(node);
    return node;
  };

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;
  globalThis.document = {
    createElement: (tag: string) => make(tag),
    createElementNS: (_ns: string, tag: string) => make(tag),
  } as unknown as Document;
  const windowListeners = new Map<string, Set<(event: unknown) => void>>();
  globalThis.window = {
    matchMedia: () => ({ matches: true }),
    addEventListener(event: string, fn: (e: unknown) => void) {
      const set = windowListeners.get(event) ?? new Set();
      set.add(fn);
      windowListeners.set(event, set);
    },
    removeEventListener(event: string, fn: (e: unknown) => void) {
      windowListeners.get(event)?.delete(fn);
    },
  } as unknown as Window & typeof globalThis;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};

  return {
    all,
    make,
    dispatchWindowKey(code: string, key = code, target: unknown = null) {
      let defaultPrevented = false;
      const event = {
        code,
        key,
        metaKey: false,
        ctrlKey: false,
        altKey: false,
        target,
        get defaultPrevented() {
          return defaultPrevented;
        },
        preventDefault() {
          defaultPrevented = true;
        },
        stopPropagation() {},
      };
      for (const fn of [...(windowListeners.get("keydown") ?? [])]) {
        fn(event);
      }
    },
    restore() {
      globalThis.document = prevDoc;
      globalThis.window = prevWin;
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCaf;
    },
  };
}

function makeResults(overrides: Partial<ResultsCard> = {}): ResultsCard {
  return {
    money: 220,
    fares: 5,
    poaches: 1,
    rank: 2,
    ranked: 10,
    grade: "B",
    payout: 30,
    walletEarned: 15,
    repEarned: 45,
    tierBefore: 1,
    tierAfter: 1,
    guest: false,
    shop: {
      balance: 140,
      owned: new Set(),
      progress: { ...EMPTY_PROGRESS, rep: 120 },
    },
    ...overrides,
  };
}

describe("resultsCallout", () => {
  it("prioritises tier promotions over grade callouts", () => {
    expect(resultsCallout(makeResults({ tierBefore: 1, tierAfter: 2 }))).toMatchObject({
      tone: "tier",
      text: expect.stringContaining("TIER UP!"),
    });
  });

  it("celebrates Grade S when reached", () => {
    expect(resultsCallout(makeResults({ money: 1200, grade: "S" }))).toEqual({
      tone: "best",
      text: "TOP LICENCE S EARNED!",
    });
  });

  it("celebrates 1st place in ranked lobbies alongside near-miss grade", () => {
    expect(resultsCallout(makeResults({ money: 220, rank: 1, ranked: 8 }))).toMatchObject({
      tone: "best",
      text: expect.stringContaining("1ST PLACE!"),
    });
  });

  it("shows near-miss remaining money for next licence grade", () => {
    expect(resultsCallout(makeResults({ money: 220, rank: 4, ranked: 8 }))).toMatchObject({
      tone: "near",
      text: expect.stringContaining("Grade C"),
    });
  });
});

describe("closestGoal", () => {
  it("shows next unowned cab progress first", () => {
    const goal = closestGoal(makeResults());
    expect(goal).toEqual({
      label: `Next Cab: ${CARS.float.name}`,
      meta: `${CARS.float.price - 140} more`,
      percent: expect.any(Number),
      ready: false,
    });
  });

  it("flags when player can afford the next cab", () => {
    const goal = closestGoal(
      makeResults({
        shop: { balance: CARS.float.price, owned: new Set(), progress: EMPTY_PROGRESS },
      }),
    );
    expect(goal?.ready).toBe(true);
    expect(goal?.label).toContain("Ready to buy:");
  });

  it("falls back to Street Rep rank when all cabs are owned", () => {
    const goal = closestGoal(
      makeResults({
        shop: { balance: 900, owned: new Set(CAR_IDS), progress: { ...EMPTY_PROGRESS, rep: 120 } },
      }),
    );
    expect(goal?.label).toContain("Next Rank:");
    expect(goal?.meta).toBe("120 / 250 REP");
  });

  it("falls back to next Licence grade when max rank and all cabs are owned", () => {
    const goal = closestGoal(
      makeResults({
        money: 220,
        shop: {
          balance: 900,
          owned: new Set(CAR_IDS),
          progress: { ...EMPTY_PROGRESS, rep: 5000 },
        },
      }),
    );
    expect(goal?.label).toBe("Grade C");
  });
});

describe("chooseRewardedCta", () => {
  const podiumBoost = async () => ({ kind: "unavailable" as const });
  const doubleCoins = async () => ({ kind: "unavailable" as const });
  const testDrive: ResultsExtras["testDrive"] = {
    car: "float",
    name: "Dawn Float",
    perkName: "Silent Sneak",
    run: async () => "started",
  };

  it("prefers podiumBoost when payout is >= 30", () => {
    expect(chooseRewardedCta(30, 100, new Set(), EMPTY_PROGRESS, { podiumBoost, testDrive })).toBe(
      "podiumBoost",
    );
  });

  it("prefers doubleCoins when doubling unlocks the next cab even if payout < 30", () => {
    expect(
      chooseRewardedCta(20, CARS.float.price - 20, new Set(), EMPTY_PROGRESS, {
        doubleCoins,
        testDrive,
      }),
    ).toBe("doubleCoins");
  });

  it("switches to testDrive when payout < 30 and doubling does not unlock a cab", () => {
    expect(chooseRewardedCta(20, 0, new Set(), EMPTY_PROGRESS, { podiumBoost, testDrive })).toBe(
      "testDrive",
    );
  });

  it("never selects testDrive when already finishing a testDrive shift", () => {
    expect(
      chooseRewardedCta(15, 0, new Set(), EMPTY_PROGRESS, { podiumBoost, testDrive }, true),
    ).toBe("podiumBoost");
  });

  it("always returns none in Solo Practice / Rookie Intro mode", () => {
    expect(
      chooseRewardedCta(100, 0, new Set(), EMPTY_PROGRESS, { podiumBoost, testDrive }, false, true),
    ).toBe("none");
  });
});

describe("resultsView", () => {
  let dom: ReturnType<typeof setupMockDom> | undefined;

  afterEach(() => {
    dom?.restore();
    dom = undefined;
  });

  it("renders primary action and at most 1 rewarded CTA even when both podiumBoost and testDrive are supplied", async () => {
    dom = setupMockDom();
    const primary = dom.make("button");
    primary.setAttribute("class", "btn btn-primary");
    primary.textContent = "Next round";
    const back = dom.make("button");
    back.setAttribute("class", "btn");
    back.textContent = "Back to garage";

    const view = resultsView(
      makeResults({ walletEarned: 20, payout: 25 }),
      [primary as unknown as HTMLElement, back as unknown as HTMLElement],
      { tick: () => {}, slam: () => {} },
      {
        podiumBoost: async () => ({
          kind: "claimed",
          wallet: 240,
          shiftsLeft: 1,
          startItem: "juggernaut",
        }),
        testDrive: {
          car: "float",
          name: "Dawn Float",
          perkName: "Silent Sneak",
          run: async () => "started",
        },
      },
    );

    expect(view.focus).toBe(primary);
    const rewardBtns = dom.all.filter(
      (node) => node.tag === "button" && node.classList.contains("btn-reward"),
    );
    expect(rewardBtns).toHaveLength(1);
    expect(rewardBtns[0]!.classList.contains("results-double")).toBe(true);

    rewardBtns[0]!.click();
    await Promise.resolve();
    await Promise.resolve();
    const goalText = dom.all.find((node) => node.className.includes("results-goal"))?.textContent;
    expect(goalText).toContain(`Ready to buy: ${CARS.float.name}!`);
    view.dispose();
  });

  it.each([
    ["rookie", "Ready for London!"],
    ["solo", "Solo shift complete!"],
  ] as const)("renders 0 Cab Coins and no rewarded CTAs in %s results", (mode, title) => {
    dom = setupMockDom();
    const joinLive = dom.make("button");
    joinLive.setAttribute("class", "btn btn-primary");
    joinLive.textContent = "Join Live London";
    const back = dom.make("button");
    back.setAttribute("class", "btn");
    back.textContent = "Back to garage";

    const view = resultsView(
      makeResults({ payout: 0, walletEarned: 0, solo: { mode } }),
      [joinLive as unknown as HTMLElement, back as unknown as HTMLElement],
      { tick: () => {}, slam: () => {} },
      {
        podiumBoost: async () => ({ kind: "unavailable" }),
        testDrive: { car: "float", name: "Dawn Float", run: async () => "started" },
      },
    );

    expect(dom.all.find((node) => node.className.includes("results-title"))?.textContent).toBe(
      title,
    );
    expect(dom.all.find((node) => node.className.includes("results-wallet"))?.textContent).toBe(
      "Practice mode · 0 Cab Coins",
    );
    expect(dom.all.find((node) => node.className.includes("results-goal"))?.hidden).toBe(true);
    expect(
      dom.all.find((node) => node.className.includes("results-solo-pitch"))?.textContent,
    ).toBeTruthy();
    expect(
      dom.all.filter((node) => node.tag === "button" && node.classList.contains("btn-reward")),
    ).toHaveLength(0);
    view.dispose();
  });

  it("renders #2 · #1 · #3 podium strip and keeps Next round immediately enabled", () => {
    dom = setupMockDom();
    const nextBtn = dom.make("button");
    nextBtn.setAttribute("class", "btn btn-primary");
    nextBtn.textContent = "Next round";

    const view = resultsView(
      makeResults({
        selfNet: 2,
        podium: [
          { net: 1, name: "Ace", money: 250, car: "roadster", build: "b", persona: "p" },
          { net: 2, name: "Bea", money: 190, car: "limo", build: "b", persona: "p" },
          { net: 3, name: "Cal", money: 140, car: "hatch", build: "b", persona: "p" },
        ],
      }),
      [nextBtn as unknown as HTMLElement],
      { tick: () => {}, slam: () => {} },
    );

    expect(view.card.className).toContain("results-card-podium");
    expect(nextBtn.disabled).toBe(false);
    expect(view.focus).toBe(nextBtn);
    const medals = dom.all
      .filter((node) => node.className.includes("podium-medal"))
      .map((node) => node.textContent);
    expect(medals).toEqual(["2ND", "1ST", "3RD"]);
    const selfChip = dom.all.find((node) => node.className.includes("podium-chip is-rank-2"));
    expect(selfChip?.className).toContain("is-self");
    expect(selfChip?.textContent).toContain("Bea (YOU)");
    view.dispose();
  });

  it("pins up to 2 Polaroid/postcard snapshots alongside results & podium without disabling Next round", () => {
    dom = setupMockDom();
    const nextBtn = dom.make("button");
    nextBtn.setAttribute("class", "btn btn-primary");
    nextBtn.textContent = "Next round";

    const fakeCanvas = {} as HTMLCanvasElement;
    const photos = [
      {
        id: 1,
        kind: "speedcam" as const,
        score: 96,
        headline: "CAUGHT! 96 MPH",
        subline: "WHITEHALL · PHOTO RADAR",
        badge: "96 MPH",
        stamp: "CAUGHT!",
        canvas: fakeCanvas,
      },
      {
        id: 2,
        kind: "postcard" as const,
        score: 285,
        headline: "GREETINGS FROM BIG BEN!",
        subline: "SPEEDY DROP-OFF · +£85",
        badge: "SPEEDY!",
        stamp: "LONDON",
        canvas: fakeCanvas,
      },
      {
        id: 3,
        kind: "speedcam" as const,
        score: 70,
        headline: "CAUGHT! 70 MPH",
        subline: "STRAND · PHOTO RADAR",
        badge: "70 MPH",
        stamp: "CAUGHT!",
        canvas: fakeCanvas,
      },
    ];

    const view = resultsView(
      makeResults({
        selfNet: 1,
        podium: [
          { net: 1, name: "Ace", money: 250, car: "roadster", build: "b", persona: "p" },
          { net: 2, name: "Bea", money: 190, car: "limo", build: "b", persona: "p" },
          { net: 3, name: "Cal", money: 140, car: "hatch", build: "b", persona: "p" },
        ],
        photos,
      }),
      [nextBtn as unknown as HTMLElement],
      { tick: () => {}, slam: () => {} },
    );

    expect(view.card.className).toContain("has-photos");
    expect(view.card.className).toContain("results-card-podium");
    const polaroids = dom.all.filter((node) => node.className.includes("results-polaroid "));
    expect(polaroids).toHaveLength(2);
    const captions = dom.all
      .filter((node) => node.tag === "figcaption")
      .map((node) => node.textContent);
    expect(captions).toEqual([
      "CAUGHT! 96 MPH — WHITEHALL · PHOTO RADAR",
      "GREETINGS FROM BIG BEN! — SPEEDY DROP-OFF · +£85",
    ]);
    expect(nextBtn.disabled).toBe(false);
    expect(view.focus).toBe(nextBtn);

    // Clicking a Polaroid opens the interactive lightbox, switches between shots, and closing restores focus
    const polaroidBtns = dom.all.filter((node) => node.className.includes("results-polaroid-btn"));
    const lightbox = dom.all.find((node) => node.className === "results-lightbox");
    const swapBtn = dom.all.find((node) => node.className === "results-lightbox-swap");
    const closeBtn = dom.all.find((node) => node.className === "results-lightbox-close");
    const lbTitle = dom.all.find((node) => node.className.includes("results-lightbox-title"));
    const modeBtns = dom.all.filter((node) => node.className.includes("results-lightbox-mode-btn"));
    const filterBtns = dom.all.filter((node) =>
      node.className.includes("results-lightbox-filter-btn"),
    );
    const saveBtn = dom.all.find((node) => node.className === "results-lightbox-save");
    const statusEl = dom.all.find((node) => node.className === "results-lightbox-status");
    expect(lightbox?.hidden).toBe(true);
    expect(modeBtns).toHaveLength(2);
    expect(filterBtns).toHaveLength(5);
    expect(filterBtns.map((b) => b.textContent)).toEqual([
      "Arcade",
      "Golden",
      "Diorama",
      "Action",
      "Raw",
    ]);
    expect(saveBtn).toBeDefined();
    polaroidBtns[0]!.click();
    expect(lightbox?.hidden).toBe(false);
    expect(lbTitle?.textContent).toBe("CAUGHT! 96 MPH");
    expect(closeBtn?.focus).toHaveBeenCalledTimes(1);
    expect(modeBtns[0]!.getAttribute("aria-pressed")).toBe("true");
    expect(modeBtns[1]!.getAttribute("aria-pressed")).toBe("false");
    expect(filterBtns[0]!.getAttribute("aria-pressed")).toBe("true");
    expect(filterBtns[1]!.getAttribute("aria-pressed")).toBe("false");
    modeBtns[1]!.click();
    expect(modeBtns[0]!.getAttribute("aria-pressed")).toBe("false");
    expect(modeBtns[1]!.getAttribute("aria-pressed")).toBe("true");
    filterBtns[1]!.click();
    expect(filterBtns[0]!.getAttribute("aria-pressed")).toBe("false");
    expect(filterBtns[1]!.getAttribute("aria-pressed")).toBe("true");
    filterBtns[4]!.click();
    expect(filterBtns[4]!.getAttribute("aria-pressed")).toBe("true");
    expect(statusEl?.textContent).toBe("");
    swapBtn!.click();
    expect(lbTitle?.textContent).toBe("GREETINGS FROM BIG BEN!");
    closeBtn!.click();
    expect(lightbox?.hidden).toBe(true);
    expect(polaroidBtns[0]!.focus).toHaveBeenCalledTimes(1);
    view.dispose();
  });

  it("supports Copy and Save PNG actions inside the photo lightbox", async () => {
    dom = setupMockDom();
    const prevClipboardItem = (globalThis as Record<string, unknown>).ClipboardItem;
    const prevNavigator = globalThis.navigator;
    const write = vi.fn().mockResolvedValue(undefined);
    const createdBlobs: string[] = [];
    const prevCreateObjectUrl = URL.createObjectURL;
    const prevRevokeObjectUrl = URL.revokeObjectURL;

    (globalThis as Record<string, unknown>).ClipboardItem = class MockClipboardItem {
      constructor(public readonly items: Record<string, unknown>) {}
    };
    Object.defineProperty(globalThis, "navigator", {
      value: { clipboard: { write } },
      configurable: true,
    });
    URL.createObjectURL = vi.fn(() => {
      createdBlobs.push("blob:mock");
      return "blob:mock";
    });
    URL.revokeObjectURL = vi.fn();

    try {
      const nextBtn = dom.make("button");
      const view = resultsView(
        makeResults({
          photos: [
            {
              id: 1,
              kind: "speedcam",
              score: 99,
              headline: "CAUGHT! 99 MPH",
              subline: "WHITEHALL · PHOTO RADAR",
              badge: "99 MPH",
              stamp: "CAUGHT!",
              location: "WHITEHALL",
              mph: 99,
              canvas: {} as HTMLCanvasElement,
            },
          ],
        }),
        [nextBtn as unknown as HTMLElement],
        { tick: () => {}, slam: () => {} },
      );

      // Attach a working toBlob to the lightbox canvas
      const lbCanvas = dom.all.find(
        (node) => node.className === "results-lightbox-canvas",
      ) as unknown as {
        toBlob?: (cb: (b: Blob | null) => void, type?: string) => void;
      };
      lbCanvas.toBlob = (cb) => cb(new Blob(["png"], { type: "image/png" }));

      const polaroidBtn = dom.all.find((node) => node.className.includes("results-polaroid-btn"));
      const copyBtn = dom.all.find((node) => node.className === "results-lightbox-copy-btn");
      const saveBtn = dom.all.find((node) => node.className === "results-lightbox-save");
      const statusEl = dom.all.find((node) => node.className === "results-lightbox-status");
      expect(copyBtn).toBeDefined();
      expect(saveBtn).toBeDefined();

      polaroidBtn!.click();
      copyBtn!.click();
      await Promise.resolve();
      await Promise.resolve();
      expect(write).toHaveBeenCalledTimes(1);
      expect(statusEl?.textContent).toBe("Copied! Paste into Discord, X, or chat");

      saveBtn!.click();
      await Promise.resolve();
      await Promise.resolve();
      expect(createdBlobs).toEqual(["blob:mock"]);
      expect(statusEl?.textContent).toBe("Saved PNG!");

      view.dispose();
    } finally {
      (globalThis as Record<string, unknown>).ClipboardItem = prevClipboardItem;
      Object.defineProperty(globalThis, "navigator", {
        value: prevNavigator,
        configurable: true,
      });
      URL.createObjectURL = prevCreateObjectUrl;
      URL.revokeObjectURL = prevRevokeObjectUrl;
    }
  });

  it("omits the snapshots container when no photos were captured", () => {
    dom = setupMockDom();
    const nextBtn = dom.make("button");
    const view = resultsView(makeResults({ photos: [] }), [nextBtn as unknown as HTMLElement], {
      tick: () => {},
      slam: () => {},
    });

    expect(view.card.className).not.toContain("has-photos");
    expect(dom.all.some((node) => node.className.includes("results-photos"))).toBe(false);
    view.dispose();
  });

  it("renders the podium emote spam bar only for top-3 winners and handles clicks and 1-8 shortcuts", () => {
    dom = setupMockDom();
    const nextBtn = dom.make("button");
    const picked: string[] = [];
    let wheelOpen = false;
    const podium = [
      { net: 1, name: "Ace", money: 250, car: "roadster" as const, build: "b", persona: "p" },
      { net: 2, name: "Bea", money: 190, car: "limo" as const, build: "b", persona: "p" },
      { net: 3, name: "Cal", money: 140, car: "hatch" as const, build: "b", persona: "p" },
    ];

    const winnerView = resultsView(
      makeResults({
        selfNet: 2,
        podium,
        photos: [
          {
            id: 1,
            kind: "speedcam",
            score: 88,
            headline: "CAUGHT! 88 MPH",
            subline: "WHITEHALL",
            badge: "88 MPH",
            stamp: "CAUGHT!",
            canvas: {} as HTMLCanvasElement,
          },
        ],
      }),
      [nextBtn as unknown as HTMLElement],
      { tick: () => {}, slam: () => {} },
      {
        podiumEmotes: {
          slots: DEFAULT_QUICK_CHAT_WHEEL,
          onPick: (emote) => picked.push(emote),
          isWheelOpen: () => wheelOpen,
        },
      },
    );

    const emoteButtons = dom.all.filter((node) => node.className.includes("results-emote-btn"));
    expect(emoteButtons).toHaveLength(8);

    emoteButtons[0]!.click();
    expect(picked).toEqual([DEFAULT_QUICK_CHAT_WHEEL[0]]);

    dom.dispatchWindowKey("Digit4", "4");
    expect(picked).toEqual([DEFAULT_QUICK_CHAT_WHEEL[0], DEFAULT_QUICK_CHAT_WHEEL[3]]);

    // Ignored while Q quick-chat wheel is open
    wheelOpen = true;
    dom.dispatchWindowKey("Digit2", "2");
    expect(picked).toHaveLength(2);
    wheelOpen = false;

    // Ignored while Polaroid lightbox is open
    const polaroidBtn = dom.all.find((node) => node.className.includes("results-polaroid-btn"));
    polaroidBtn!.click();
    dom.dispatchWindowKey("Digit2", "2");
    expect(picked).toHaveLength(2);

    winnerView.dispose();

    // Off-podium (#4) and missing selfNet do NOT render the emote bar
    dom.all.length = 0;
    const fourthView = resultsView(
      makeResults({ selfNet: 4, podium }),
      [nextBtn as unknown as HTMLElement],
      { tick: () => {}, slam: () => {} },
      {
        podiumEmotes: {
          slots: DEFAULT_QUICK_CHAT_WHEEL,
          onPick: (emote) => picked.push(emote),
        },
      },
    );
    expect(dom.all.some((node) => node.className.includes("results-emote-bar"))).toBe(false);
    fourthView.dispose();
  });
});
