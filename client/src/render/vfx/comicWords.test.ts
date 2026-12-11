import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BumpWatch,
  ComicWords,
  TrafficHits,
  WallWatch,
  WordPool,
  comicWord,
  everyWord,
  propHitKind,
  trafficBump,
  wordFrame,
  wordShare,
  type Bump,
  type BumpBody,
  type HitRequest,
  type WordFrame,
} from "./comicWords.ts";

const hit = (overrides: Partial<HitRequest> = {}): HitRequest => ({
  kind: "smash",
  seed: 1,
  source: 1,
  own: true,
  x: 0,
  y: 0,
  z: 0,
  ...overrides,
});

const frame = (): WordFrame => ({ alive: false, scale: 0, lift: 0, opacity: 0, rotation: 0 });

const body = (overrides: Partial<BumpBody> = {}): BumpBody => ({
  source: 1,
  own: false,
  traffic: false,
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  heading: 0,
  body: { radius: 2.2 },
  ...overrides,
});

describe("comicWord", () => {
  it("keeps smash and soft words apart", () => {
    const pool = (kind: "smash" | "soft") =>
      new Set(Array.from({ length: 40 }, (_, seed) => comicWord(kind, seed).text));
    const soft = pool("soft");
    expect([...pool("smash")].filter((text) => soft.has(text))).toEqual([]);
  });

  it("picks soft words for soft props", () => {
    const words = new Set(Array.from({ length: 40 }, (_, seed) => comicWord("soft", seed).text));
    expect([...words].sort()).toEqual(["FWUMP!", "POOF!"]);
  });

  it("returns the same word for a seed", () => {
    for (let seed = 0; seed < 20; seed++) {
      expect(comicWord("bump", seed)).toEqual(comicWord("bump", seed));
    }
  });
});

describe("propHitKind", () => {
  it("treats planters and stalls as soft", () => {
    expect(propHitKind("planter")).toBe("soft");
    expect(propHitKind("stall")).toBe("soft");
  });

  it("treats bins and phone boxes as hard", () => {
    expect(propHitKind("bin")).toBe("smash");
    expect(propHitKind("phone_box")).toBe("smash");
  });

  it("names cones and barriers and provides bash and clash words", () => {
    expect(comicWord(propHitKind("cone"), 3).text).toBe("CONE!");
    expect(comicWord(propHitKind("barrier"), 3).text).toBe("BARRIER!");
    expect(comicWord(propHitKind("bump_sign"), 3).text).toBe("SIGN!");
    expect(["WHAM!", "SMASH!"]).toContain(comicWord("bash", 1).text);
    expect(["CLASH!", "CLANG!"]).toContain(comicWord("clash", 1).text);
  });
});

describe("wordFrame", () => {
  it("overshoots while popping in", () => {
    const peak = Math.max(
      ...Array.from({ length: 14 }, (_, i) => wordFrame(i / 100, false, frame()).scale),
    );
    expect(peak).toBeGreaterThan(1.1);
  });

  it("floats up and fades out", () => {
    const early = { ...wordFrame(0.1, false, frame()) };
    const late = wordFrame(0.7, false, frame());
    expect(late.lift).toBeGreaterThan(early.lift);
    expect(early.opacity).toBe(1);
    expect(late.opacity).toBeLessThan(0.5);
  });

  it("dies after 0.8 s", () => {
    expect(wordFrame(0.79, false, frame()).alive).toBe(true);
    expect(wordFrame(0.8, false, frame()).alive).toBe(false);
  });

  describe("with reduced motion", () => {
    it("does not wobble or overshoot", () => {
      for (let age = 0; age < 0.5; age += 0.05) {
        const current = wordFrame(age, true, frame());
        expect(current.rotation).toBe(0);
        expect(current.scale).toBe(1);
      }
    });

    it("fades quicker", () => {
      expect(wordFrame(0.5, true, frame()).alive).toBe(false);
    });
  });
});

describe("WordPool", () => {
  it("spawns a word for the own cab", () => {
    const pool = new WordPool(false);
    expect(pool.spawn(hit(), 0, 500)).toBe(0);
    expect(pool.slots[0]!.active).toBe(true);
  });

  describe("when a cab hits twice quickly", () => {
    it("drops the second word", () => {
      const pool = new WordPool(false);
      pool.spawn(hit(), 0, 0);
      expect(pool.spawn(hit({ seed: 2 }), 0.2, 0)).toBeUndefined();
      expect(pool.spawn(hit({ seed: 2 }), 0.25, 0)).toBe(1);
    });

    it("lets a poach replace the bump", () => {
      const pool = new WordPool(false);
      pool.spawn(hit({ kind: "bump" }), 0, 0);
      expect(pool.spawn(hit({ kind: "poach" }), 0.1, 0)).toBe(0);
      expect(pool.slots[0]!.word.text).toBe("POW!");
    });
  });

  it("rate limits each cab on its own", () => {
    const pool = new WordPool(false);
    pool.spawn(hit({ source: 1 }), 0, 0);
    expect(pool.spawn(hit({ source: 2 }), 0.1, 0)).toBe(1);
  });

  describe("when four words are alive", () => {
    it("replaces the oldest", () => {
      const pool = new WordPool(false);
      for (let source = 0; source < 4; source++) pool.spawn(hit({ source }), source * 0.1, 0);
      pool.frame(0, 0.85, frame());
      pool.spawn(hit({ source: 8 }), 0.85, 0);
      expect(pool.spawn(hit({ source: 9, kind: "wall" }), 0.86, 0)).toBe(1);
      expect(pool.slots.filter((slot) => slot.active)).toHaveLength(4);
      expect(pool.slots[1]!.word.text).toBe("CLANG!");
    });
  });

  describe("with a far remote cab", () => {
    it("shows no word", () => {
      const pool = new WordPool(false);
      expect(pool.spawn(hit({ own: false }), 0, 41)).toBeUndefined();
      expect(pool.spawn(hit({ own: false }), 0, 39)).toBe(0);
    });
  });

  it("releases a slot when the word dies", () => {
    const pool = new WordPool(false);
    pool.spawn(hit(), 0, 0);
    expect(pool.frame(0, 0.4, frame()).alive).toBe(true);
    expect(pool.frame(0, 0.9, frame()).alive).toBe(false);
    expect(pool.slots[0]!.active).toBe(false);
    expect(pool.spawn(hit({ source: 2 }), 1, 0)).toBe(0);
  });
});

describe("BumpWatch", () => {
  const head = (out: Bump[] = []) => {
    const watch = new BumpWatch();
    const own = body({ source: 7, own: true, vx: 10 });
    const other = body({ source: 3, x: 4 });
    return { watch, own, other, out };
  };

  it("reports cabs closing into contact", () => {
    const { watch, own, other, out } = head();
    expect(watch.update([own, other], out)).toEqual([
      { source: 7, own: true, seed: 3 * 7919 + 7, x: 2, y: 0, z: 0, closing: 10, vx: 5, vy: 0 },
    ]);
  });

  it("reports one bump per contact", () => {
    const { watch, own, other, out } = head();
    watch.update([own, other], out);
    expect(watch.update([own, other], out)).toHaveLength(0);
    watch.update([own, { ...other, x: 20 }], out);
    expect(watch.update([own, other], out)).toHaveLength(1);
  });

  it("ignores cabs drifting apart", () => {
    const { watch, own, other, out } = head();
    expect(watch.update([{ ...own, vx: -10 }, other], out)).toHaveLength(0);
  });

  it("ignores cabs out of reach", () => {
    const { watch, own, other, out } = head();
    expect(watch.update([own, { ...other, x: 4.7 }], out)).toHaveLength(0);
  });

  it("ignores traffic hitting traffic", () => {
    const { watch, own, other, out } = head();
    const cars = [
      { ...own, own: false, traffic: true },
      { ...other, traffic: true },
    ];
    expect(watch.update(cars, out)).toHaveLength(0);
  });

  it("reports knocked traffic hitting another traffic car", () => {
    const { watch, own, other, out } = head();
    const cars = [
      { ...own, own: false, traffic: true, knocked: true },
      { ...other, traffic: true },
    ];
    expect(watch.update(cars, out)).toHaveLength(1);
  });

  it("credits the cab, not the traffic", () => {
    const { watch, own, other, out } = head();
    const [bump] = watch.update([{ ...own, own: false, traffic: true, source: -5 }, other], out);
    expect(bump?.source).toBe(3);
  });

  it("ignores side pass with air between", () => {
    const watch = new BumpWatch();
    const out: Bump[] = [];
    const own = body({ source: 7, own: true, vy: 5 });
    expect(watch.update([own, body({ source: 3, y: 3 })], out)).toHaveLength(0);
  });

  it("reports cabs side by side in contact", () => {
    const watch = new BumpWatch();
    const out: Bump[] = [];
    const own = body({ source: 7, own: true, vy: 5 });
    expect(watch.update([own, body({ source: 3, y: 1.8 })], out)).toHaveLength(1);
  });

  it("ignores the own cab against traffic", () => {
    const { watch, own, out } = head();
    const traffic = body({ source: -4, traffic: true, x: 4 });
    expect(watch.update([own, traffic], out)).toHaveLength(0);
  });

  it("reports a remote cab against traffic", () => {
    const { watch, out } = head();
    const remote = body({ source: 8, vx: 5 });
    const traffic = body({ source: -4, traffic: true, x: 4 });
    expect(watch.update([remote, traffic], out)).toHaveLength(1);
  });
});

describe("trafficBump", () => {
  const after = { x: 2, y: 0, vx: 8, vy: 2 };
  const contact = { id: 4, x: 2, y: 0, z: 1, closing: 12, after };
  const cab = { vx: 20, vy: 0 };

  it("ignores contact below closing speed", () => {
    expect(trafficBump({ ...contact, closing: 2.9 }, 7, cab)).toBeUndefined();
  });

  it("reports a contact closing at speed", () => {
    expect(trafficBump(contact, 7, cab)).toEqual({
      source: 7,
      own: true,
      seed: 7 * 7919 + 4,
      x: 2,
      y: 0,
      z: 1,
      closing: 12,
      vx: 14,
      vy: 1,
    });
  });
});

describe("TrafficHits", () => {
  const still = { vx: 0, vy: 0 };
  const touch = (closing: number, id = 4) => ({
    id,
    x: 2,
    y: 0,
    z: 1,
    closing,
    after: { x: 2, y: 0, ...still },
  });
  const run = (hits: TrafficHits, steps: ReturnType<typeof touch>[][]) =>
    steps.flatMap((contacts) => [...hits.update(contacts, 7, still, [])]);

  it("bumps once while touching", () => {
    expect(run(new TrafficHits(), [[touch(12)], [touch(9)], [touch(6)]])).toHaveLength(1);
  });

  it("bumps again after letting go", () => {
    expect(run(new TrafficHits(), [[touch(12)], [], [touch(12)]])).toHaveLength(2);
  });

  it("skips a slow first touch", () => {
    expect(run(new TrafficHits(), [[touch(2)], [touch(5)]])).toEqual([]);
  });

  it("bumps each car in one step", () => {
    expect(run(new TrafficHits(), [[touch(12), touch(12, 5)]])).toHaveLength(2);
  });

  it("forgets the touching cars on clear", () => {
    const hits = new TrafficHits();
    hits.update([touch(12)], 7, still, []);
    hits.clear();
    expect(hits.update([touch(12)], 7, still, [])).toHaveLength(1);
  });

  it("clears the output list", () => {
    const out = [trafficBump(touch(12), 7, still)!];
    expect(new TrafficHits().update([], 7, still, out)).toEqual([]);
  });
});

describe("WallWatch", () => {
  it("clangs on a fast first contact", () => {
    expect(new WallWatch().update(true, 12)).toBe(true);
  });

  it("stays quiet while scraping", () => {
    const watch = new WallWatch();
    watch.update(true, 12);
    expect(watch.update(true, 12)).toBe(false);
  });

  it("stays quiet when slow", () => {
    expect(new WallWatch().update(true, 3)).toBe(false);
  });
});

describe("wordShare", () => {
  it("shrinks far words on screen", () => {
    expect(wordShare(50)).toBeLessThan(wordShare(8));
    expect(wordShare(8)).toBe(wordShare(2));
  });
});

describe("everyWord", () => {
  const key = ({ text, fill, burst }: { text: string; fill: string; burst: string }) =>
    `${text}|${fill}|${burst}`;
  const kinds = [
    "smash",
    "soft",
    "bump",
    "poach",
    "wall",
    "landing",
    "superBumper",
    "ankleBite",
    "vault",
    "vaultSlam",
    "pinball",
  ] as const;

  it("covers every word a hit can show", () => {
    const prepared = new Set(everyWord().map(key));
    for (const kind of kinds) {
      for (let seed = 0; seed < 200; seed++) {
        expect(prepared).toContain(key(comicWord(kind, seed)));
      }
    }
  });
});

describe("ComicWords prepare", () => {
  const fakeContext = () => ({
    measureText: () => ({ width: 10 }),
    beginPath() {},
    lineTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    translate() {},
    rotate() {},
    fillText() {},
    strokeText() {},
  });
  const stubDocument = (load: () => Promise<unknown>) => {
    const createElement = vi.fn(() => ({ getContext: fakeContext }));
    vi.stubGlobal("document", { createElement, fonts: { load } });
    return createElement;
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe("when the font rejects", () => {
    it("still resolves with the words", async () => {
      stubDocument(() => Promise.reject(new Error("font blocked")));
      const textures = await new ComicWords(false).prepare();
      expect(textures.length).toBeGreaterThan(0);
    });
  });

  describe("when the font never arrives", () => {
    it("resolves after the wait", async () => {
      vi.useFakeTimers();
      stubDocument(() => new Promise(() => {}));
      const pending = new ComicWords(false).prepare();
      await vi.advanceTimersByTimeAsync(2000);
      expect((await pending).length).toBeGreaterThan(0);
    });

    it("redraws once the late font lands", async () => {
      vi.useFakeTimers();
      let land: () => void = () => {};
      const createElement = stubDocument(() => new Promise<void>((resolve) => (land = resolve)));
      const pending = new ComicWords(false).prepare();
      await vi.advanceTimersByTimeAsync(2000);
      await pending;
      const drawn = createElement.mock.calls.length;
      land();
      await vi.advanceTimersByTimeAsync(0);
      expect(createElement.mock.calls.length).toBeGreaterThan(drawn);
    });
  });
});

describe("WordPool.expire", () => {
  it("ends every word at once", () => {
    const pool = new WordPool(false);
    pool.spawn(hit(), 0, 0);
    pool.expire();
    expect(pool.slots.some((slot) => slot.active)).toBe(false);
  });

  it("lets the same cab spawn again", () => {
    const pool = new WordPool(false);
    pool.spawn(hit(), 0, 0);
    pool.expire();
    expect(pool.spawn(hit(), 0.1, 0)).toBe(0);
  });
});
