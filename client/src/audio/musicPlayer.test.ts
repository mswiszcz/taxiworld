import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioEngine } from "./audioEngine.ts";
import { pruneMusicCache } from "./musicCache.ts";
import { MusicPlayer } from "./musicPlayer.ts";
import { SFX_URLS } from "./sfx.ts";
import type { MusicCatalogue, StingId } from "./tracks.ts";

vi.mock("./musicCache.ts", () => ({
  cachedMusic: vi.fn(),
  pruneMusicCache: vi.fn(() => Promise.resolve()),
}));

class FakeParam {
  ramps: [number, number][] = [];
  targets: [number, number, number][] = [];
  constructor(public value: number) {}
  cancelScheduledValues(): void {}
  setValueAtTime(value: number): void {
    this.value = value;
  }
  linearRampToValueAtTime(value: number, time: number): void {
    this.ramps.push([value, time]);
    this.value = value;
  }
  setTargetAtTime(value: number, time: number, constant: number): void {
    this.targets.push([value, time, constant]);
  }
  lastRamp(): [number, number] | undefined {
    return this.ramps.at(-1);
  }
}

class FakeNode {
  connections: unknown[] = [];
  connect<T>(node: T): T {
    this.connections.push(node);
    return node;
  }
  disconnect(): void {
    this.connections = [];
  }
}

class FakeGain extends FakeNode {
  gain = new FakeParam(1);
}

class FakeFilter extends FakeNode {
  type = "";
  frequency = new FakeParam(350);
}

interface FakeBuffer {
  url: string;
  duration: number;
}

class FakeSource extends FakeNode {
  buffer?: FakeBuffer;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  started = false;
  stoppedAt?: number;
  onended?: () => void;
  start(): void {
    this.started = true;
  }
  stop(time: number): void {
    this.stoppedAt = time;
  }
}

class FakeContext {
  currentTime = 0;
  gains: FakeGain[] = [];
  sources: FakeSource[] = [];
  mediaSources: FakeNode[] = [];
  constructor(private readonly log: string[]) {}
  createGain(): FakeGain {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  createBiquadFilter(): FakeFilter {
    return (this.filter = new FakeFilter());
  }
  filter?: FakeFilter;
  createBufferSource(): FakeSource {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  createMediaElementSource(): FakeNode {
    const node = new FakeNode();
    this.mediaSources.push(node);
    return node;
  }
  decodeAudioData(data: { url: string }): Promise<FakeBuffer> {
    this.log.push(`decode ${data.url}`);
    return Promise.resolve({ url: data.url, duration: 2 });
  }
}

class FakeAudio {
  src = "";
  currentTime = 0;
  duration = NaN;
  paused = true;
  ended = false;
  preload = "";
  blocked = false;
  plays = 0;
  play(): Promise<void> {
    this.plays += 1;
    if (this.blocked) return Promise.reject(new Error("NotAllowedError"));
    this.paused = false;
    return Promise.resolve();
  }
  pause(): void {
    this.paused = true;
  }
}

const STING_IDS: StingId[] = ["go", "panicEnter", "timeUp", "goodResult", "badResult", "fareLost"];

function catalogue(menu = ["m1", "m2"], shift = ["s1", "s2"]): MusicCatalogue {
  return {
    songs: [
      ...menu.map((id) => ({ id, role: "menu" as const, url: `song/${id}`, gain: 0.9 })),
      ...shift.map((id) => ({ id, role: "shift" as const, url: `song/${id}`, gain: 0.8 })),
    ],
    panic: { url: "loop/panic", gain: 0.7, loopStart: 1, loopEnd: 5 },
    stings: Object.fromEntries(
      STING_IDS.map((id) => [id, { url: `sting/${id}`, gain: 0.6 }]),
    ) as MusicCatalogue["stings"],
  };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
}

let clockTime = 0;
let screen: EventTarget & { hidden: boolean };

function setup(
  options: { missing?: string[]; music?: MusicCatalogue; warm?: boolean; ready?: boolean } = {},
) {
  const missing = new Set(options.missing);
  const log: string[] = [];
  const context = new FakeContext(log);
  const buses = { context, master: new FakeGain(), sfx: new FakeGain(), music: new FakeGain() };
  const gestures: (() => void)[] = [];
  const readyListeners: ((value: typeof buses) => void)[] = [];
  const becomeReady = () => readyListeners.forEach((listener) => listener(buses));
  const engine = {
    onReady: (listener: (value: typeof buses) => void) => {
      readyListeners.push(listener);
      if (options.ready !== false) listener(buses);
      return () => undefined;
    },
    onGesture: (listener: () => void) => {
      gestures.push(listener);
      return () => undefined;
    },
  } as unknown as AudioEngine;
  const gesture = () => gestures.forEach((listener) => listener());
  const audios: FakeAudio[] = [];
  const load = vi.fn((url: string) => {
    log.push(`load ${url}`);
    if (missing.has(url)) return Promise.resolve(undefined);
    return Promise.resolve({ arrayBuffer: () => Promise.resolve({ url }) } as unknown as Blob);
  });
  const player = new MusicPlayer(
    engine,
    options.music ?? catalogue(),
    load,
    () => 0,
    () => {
      const audio = new FakeAudio();
      audios.push(audio);
      return audio as unknown as HTMLAudioElement;
    },
    () => clockTime,
  );
  player.start();
  if (options.warm) player.warm("menu");
  const deck = (index: number) => audios[index] ?? new FakeAudio();
  const deckGain = (index: number) => context.mediaSources[index]?.connections[0] as FakeGain;
  const duck = context.gains.find((gain) => gain.connections.includes(buses.music)) as FakeGain;
  const mix = context.gains.find((gain) => gain.connections.includes(duck)) as FakeGain;
  const stingSource = (id: string) =>
    context.sources.find((source) => source.buffer?.url === `sting/${id}`);
  const loopSource = () => context.sources.find((source) => source.loop);
  const tick = async (seconds = 0) => {
    context.currentTime += seconds;
    clockTime += seconds;
    await vi.advanceTimersByTimeAsync(50);
    await flush();
  };
  return {
    player,
    buses,
    context,
    deck,
    load,
    log,
    deckGain,
    duck,
    mix,
    stingSource,
    loopSource,
    tick,
    gesture,
    becomeReady,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  clockTime = 0;
  screen = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", screen);
  let objects = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:${(objects += 1)}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("MusicPlayer scenes", () => {
  it("keeps the menu song across menus", async () => {
    const { player, deck, load } = setup();
    player.setScene("menu");
    await flush();
    deck(0).currentTime = 30;
    player.setScene("menu");
    await flush();
    expect(deck(0).paused).toBe(false);
    expect(deck(0).currentTime).toBe(30);
    expect(deck(1).src).toBe("");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("crossfades menu to a shift song", async () => {
    const { player, deck, load, deckGain, context, tick } = setup();
    player.setScene("menu");
    await flush();
    deck(0).currentTime = 30;
    context.currentTime = 10;
    player.setScene("shift");
    await flush();
    expect(load).toHaveBeenLastCalledWith("song/s1");
    expect(deck(1).src).toBe("blob:2");
    expect(deck(1).currentTime).toBe(0);
    expect(deck(1).paused).toBe(false);
    expect(deckGain(1).gain.lastRamp()).toEqual([0.8, 11.5]);
    expect(deckGain(0).gain.lastRamp()).toEqual([0, 11.5]);
    await tick(1.5);
    expect(deck(0).paused).toBe(true);
  });

  it("starts the shift song after go ends", async () => {
    const { player, deck, stingSource, tick } = setup({ warm: true });
    await tick();
    player.sting("go");
    player.setScene("shift");
    await flush();
    expect(deck(0).src).toBe("");
    stingSource("go")?.onended?.();
    await flush();
    expect(deck(0).paused).toBe(false);
    expect(deck(0).currentTime).toBe(0);
  });

  it("starts the menu song during go", async () => {
    const { player, deck, tick } = setup({ warm: true });
    await tick();
    player.sting("go");
    player.setScene("menu");
    await flush();
    expect(deck(0).paused).toBe(false);
  });

  it("takes the idle deck after results", async () => {
    const { player, deck, context, tick } = setup();
    player.setScene("menu");
    await flush();
    context.currentTime = 4;
    player.setScene("results");
    player.setScene("menu");
    await flush();
    expect(deck(1).src).toBe("blob:2");
    expect(deck(1).paused).toBe(false);
    expect(deck(0).src).toBe("blob:1");
    await tick(0.5);
    expect(deck(0).paused).toBe(true);
  });

  it("cuts a fading deck when both fade", async () => {
    const { player, deck, deckGain, context, tick } = setup();
    player.setScene("menu");
    await flush();
    context.currentTime = 10;
    player.setScene("shift");
    await flush();
    context.currentTime = 10.2;
    player.setScene("results");
    player.setScene("menu");
    await flush();
    expect(deck(0).src).toBe("blob:3");
    expect(deckGain(0).gain.lastRamp()).toEqual([0.9, 10.5]);
    await tick(1);
    expect(deck(0).paused).toBe(false);
    expect(deck(1).paused).toBe(true);
  });

  it("fades out and pauses on results", async () => {
    const { player, deck, deckGain, context, tick } = setup();
    player.setScene("menu");
    await flush();
    context.currentTime = 4;
    player.setScene("results");
    expect(deckGain(0).gain.lastRamp()).toEqual([0, 4.5]);
    await tick(0.4);
    expect(deck(0).paused).toBe(false);
    await tick(0.1);
    expect(deck(0).paused).toBe(true);
  });

  it("revokes a reused deck's object url", async () => {
    const { player } = setup();
    player.setScene("menu");
    await flush();
    player.setScene("shift");
    await flush();
    player.setScene("menu");
    await flush();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:1");
  });
});

describe("MusicPlayer song end", () => {
  it("rotates to another song near its end", async () => {
    const { player, deck, load, tick } = setup();
    player.setScene("shift");
    await flush();
    await tick(1);
    deck(0).duration = 100;
    deck(0).currentTime = 98.4;
    await tick();
    expect(deck(1).src).toBe("");
    deck(0).currentTime = 98.5;
    await tick();
    expect(load).toHaveBeenLastCalledWith("song/s2");
    expect(deck(1).paused).toBe(false);
    await tick();
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
  });

  it("retries a failed rotation at the end", async () => {
    const { player, deck, load, tick } = setup({ missing: ["song/s2"] });
    player.setScene("shift");
    await flush();
    await tick(1);
    deck(0).duration = 100;
    deck(0).currentTime = 99;
    await tick();
    await tick(5);
    await tick();
    expect(load.mock.calls.filter(([url]) => url === "song/s2")).toHaveLength(1);
    load.mockImplementation(() => Promise.resolve(new Blob()));
    deck(0).ended = true;
    deck(0).pause();
    await tick();
    expect(load).toHaveBeenLastCalledWith("song/s2");
    expect(deck(1).paused).toBe(false);
  });

  it("skips rotation for another role", async () => {
    const { player, deck, load, tick } = setup({ missing: ["song/s1"] });
    player.setScene("menu");
    await flush();
    await tick(1);
    player.setScene("shift");
    await flush();
    deck(0).duration = 100;
    deck(0).currentTime = 99;
    await tick();
    expect(load.mock.calls.map(([url]) => url)).toEqual(["song/m1", "song/s1"]);
    expect(deck(1).src).toBe("");
  });

  it("waits for a pending song", async () => {
    const { player, deck, load, tick } = setup();
    player.setScene("menu");
    await flush();
    await tick(1);
    deck(0).ended = true;
    load.mockImplementation(() => new Promise<Blob>(() => undefined));
    player.setScene("menu");
    await flush();
    deck(0).duration = 100;
    deck(0).currentTime = 99;
    await tick();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("restarts a one-song pool", async () => {
    const { player, deck, load, tick } = setup({ music: catalogue(["m1"]) });
    player.setScene("menu");
    await flush();
    await tick(1);
    deck(0).duration = 100;
    deck(0).currentTime = 99;
    await tick();
    expect(load).toHaveBeenLastCalledWith("song/m1");
    expect(deck(1).src).toBe("blob:2");
    expect(deck(1).currentTime).toBe(0);
  });

  it("ignores a song of unknown length", async () => {
    const { player, deck, tick } = setup();
    player.setScene("menu");
    await flush();
    deck(0).currentTime = 500;
    await tick(5);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });
});

describe("MusicPlayer load retry", () => {
  it("retries a failed load after 5 s", async () => {
    const { player, deck, load, tick } = setup({ missing: ["song/m1"] });
    player.setScene("menu");
    await flush();
    load.mockImplementation(() => Promise.resolve(new Blob()));
    await tick(4);
    expect(load).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(load).toHaveBeenCalledTimes(2);
    expect(deck(0).paused).toBe(false);
  });

  it("stops after three failures", async () => {
    const { player, load, tick } = setup({ missing: ["song/m1"] });
    player.setScene("menu");
    await flush();
    for (let i = 0; i < 4; i += 1) await tick(5);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("resets the count on scene change", async () => {
    const { player, load, tick } = setup({ missing: ["song/m1"] });
    player.setScene("menu");
    await flush();
    for (let i = 0; i < 3; i += 1) await tick(5);
    player.setScene("results");
    player.setScene("menu");
    await flush();
    await tick(5);
    expect(load).toHaveBeenCalledTimes(5);
  });

  it("resets the count after a play", async () => {
    const { player, deck, load, tick } = setup({ missing: ["song/m2"] });
    load.mockImplementationOnce(() => Promise.resolve(undefined));
    player.setScene("menu");
    await flush();
    await tick(5);
    expect(deck(0).paused).toBe(false);
    deck(0).duration = 100;
    deck(0).currentTime = 99;
    await tick();
    deck(0).ended = true;
    deck(0).pause();
    for (let i = 0; i < 4; i += 1) await tick(5);
    expect(load.mock.calls.filter(([url]) => url === "song/m2")).toHaveLength(3);
  });

  it("clears the retry after a play", async () => {
    const { player, deck, load, tick } = setup();
    load.mockImplementationOnce(() => Promise.resolve(undefined));
    player.setScene("menu");
    await flush();
    player.setScene("menu");
    await flush();
    deck(0).ended = true;
    deck(0).pause();
    await tick(5);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("waits for a pending load", async () => {
    const { player, load, tick } = setup({ missing: ["song/m1"] });
    player.setScene("menu");
    await flush();
    load.mockImplementation(() => new Promise<Blob>(() => undefined));
    player.setScene("menu");
    await flush();
    await tick(5);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("waits out panic and go", async () => {
    const { player, load, stingSource, tick } = setup({ missing: ["song/s1"], warm: true });
    await tick();
    player.setScene("shift");
    await flush();
    player.setTimeLeft(5);
    await tick(5);
    player.setTimeLeft(undefined);
    player.sting("go");
    await tick(5);
    const shiftLoads = () => load.mock.calls.filter(([url]) => url === "song/s1").length;
    expect(shiftLoads()).toBe(1);
    stingSource("go")?.onended?.();
    await tick();
    expect(shiftLoads()).toBe(2);
  });

  describe("when the scene goes silent", () => {
    it("drops the pending retry", async () => {
      const { player, load, tick } = setup({ missing: ["song/m1"] });
      player.setScene("menu");
      await flush();
      player.setScene("silent");
      await tick(5);
      await tick(5);
      expect(load).toHaveBeenCalledTimes(1);
    });
  });
});

describe("MusicPlayer panic", () => {
  it("enters, holds and leaves panic", async () => {
    const { player, deck, deckGain, stingSource, loopSource, context, tick, gesture } = setup({
      warm: true,
    });
    await tick();
    player.setScene("shift");
    await flush();
    context.currentTime = 20;
    player.setTimeLeft(10.5);
    await tick();
    expect(stingSource("panicEnter")).toBeUndefined();
    player.setTimeLeft(10);
    await tick();
    expect(stingSource("panicEnter")?.started).toBe(true);
    expect(deckGain(0).gain.lastRamp()).toEqual([0, 20.3]);
    expect(loopSource()).toBeUndefined();
    stingSource("panicEnter")?.onended?.();
    expect(loopSource()).toMatchObject({ started: true, loopStart: 1, loopEnd: 5 });
    await tick(0.3);
    expect(deck(0).paused).toBe(true);
    gesture();
    expect(deck(0).paused).toBe(true);
    player.setTimeLeft(12);
    await tick(1);
    expect(loopSource()?.stoppedAt).toBeUndefined();
    player.setTimeLeft(15.5);
    await tick();
    expect(loopSource()?.stoppedAt).toBeCloseTo(21.8);
    expect(deck(0).paused).toBe(false);
    expect(deckGain(0).gain.lastRamp()?.[0]).toBe(0.8);
  });

  it("skips the loop after leaving panic", async () => {
    const { player, stingSource, loopSource, tick } = setup({ warm: true });
    await tick();
    player.setScene("shift");
    await flush();
    player.setTimeLeft(5);
    await tick();
    player.setTimeLeft(20);
    await tick();
    stingSource("panicEnter")?.onended?.();
    expect(loopSource()).toBeUndefined();
  });

  it("ignores time left in school", async () => {
    const { player, stingSource, tick } = setup({ warm: true });
    await tick();
    player.setScene("school");
    await flush();
    player.setTimeLeft(5);
    await tick();
    expect(stingSource("panicEnter")).toBeUndefined();
  });

  it("stops panic on results", async () => {
    const { player, stingSource, loopSource, tick } = setup({ warm: true });
    await tick();
    player.setScene("shift");
    await flush();
    player.setTimeLeft(5);
    await tick();
    stingSource("panicEnter")?.onended?.();
    player.setScene("results");
    expect(loopSource()?.stoppedAt).toBeCloseTo(0.3);
  });

  it("keeps the song without a panic clip", async () => {
    const { player, deck, stingSource, loopSource, tick } = setup({
      missing: ["loop/panic"],
      warm: true,
    });
    await tick();
    player.setScene("shift");
    await flush();
    player.setTimeLeft(5);
    await tick(1);
    expect(stingSource("panicEnter")).toBeUndefined();
    expect(loopSource()).toBeUndefined();
    expect(deck(0).paused).toBe(false);
  });
});

describe("MusicPlayer stings", () => {
  it("dips the duck gain for fareLost", async () => {
    const { player, duck, context, tick } = setup({ warm: true });
    await tick();
    player.setScene("menu");
    await flush();
    context.currentTime = 7;
    player.sting("fareLost");
    expect(duck.gain.targets).toEqual([
      [0.35, 7, 0.03],
      [1, 9, 0.25],
    ]);
  });

  it("routes stings to master, not music", async () => {
    const { player, buses, context, stingSource, tick } = setup({ warm: true });
    await tick();
    player.sting("goodResult");
    const gain = stingSource("goodResult")?.connections[0] as FakeGain;
    expect(gain.connections).toEqual([buses.master]);
    expect(gain.gain.value).toBeCloseTo(0.6 * 0.35);
    expect(context.gains.filter((node) => node.connections.includes(buses.music))).toHaveLength(1);
  });

  it("does not duck for go", async () => {
    const { player, duck, stingSource, tick } = setup({ warm: true });
    await tick();
    player.setScene("menu");
    await flush();
    player.sting("go");
    expect(stingSource("go")?.started).toBe(true);
    expect(duck.gain.targets).toEqual([]);
  });

  it("does not duck over silence", async () => {
    const { player, duck, stingSource, tick } = setup({ warm: true });
    await tick();
    player.sting("fareLost");
    expect(stingSource("fareLost")?.started).toBe(true);
    expect(duck.gain.targets).toEqual([]);
  });

  it("skips missing sting and song", async () => {
    const { player, deck, context, tick } = setup({ missing: ["sting/go", "song/m1"], warm: true });
    await tick();
    expect(() => player.sting("go")).not.toThrow();
    player.setScene("menu");
    await flush();
    expect(context.sources).toEqual([]);
    expect([deck(0).src, deck(1).src]).toEqual(["", ""]);
    expect(console.warn).toHaveBeenCalledTimes(2);
  });

  it("retries a missing song on scene change", async () => {
    const { player, deck, load } = setup({ missing: ["song/m1"], warm: true });
    player.setScene("menu");
    await flush();
    load.mockImplementation(() => Promise.resolve(new Blob()));
    player.setScene("menu");
    await flush();
    expect(deck(0).paused).toBe(false);
  });
});

describe("MusicPlayer tab visibility", () => {
  it("pauses and resumes the playing deck", async () => {
    const { player, deck } = setup();
    player.setScene("menu");
    await flush();
    screen.hidden = true;
    screen.dispatchEvent(new Event("visibilitychange"));
    expect(deck(0).paused).toBe(true);
    screen.hidden = false;
    screen.dispatchEvent(new Event("visibilitychange"));
    expect(deck(0).paused).toBe(false);
    expect(deck(1).paused).toBe(true);
  });

  it("stays silent after a hidden silence", async () => {
    const { player, deck, deckGain } = setup();
    player.setScene("menu");
    await flush();
    screen.hidden = true;
    screen.dispatchEvent(new Event("visibilitychange"));
    player.setScene("silent");
    screen.hidden = false;
    screen.dispatchEvent(new Event("visibilitychange"));
    expect(deck(0).paused).toBe(true);
    expect(deckGain(0).gain.value).toBe(0);
  });
});

describe("MusicPlayer gestures", () => {
  it("replays a blocked deck", async () => {
    const { player, deck, gesture } = setup();
    deck(0).blocked = true;
    player.setScene("menu");
    await flush();
    expect(deck(0).paused).toBe(true);
    deck(0).blocked = false;
    gesture();
    expect(deck(0).paused).toBe(false);
  });

  it("primes idle decks on first gesture", async () => {
    const { player, deck, gesture } = setup();
    player.setScene("menu");
    await flush();
    gesture();
    gesture();
    expect(deck(0).plays).toBe(1);
    expect(deck(1).plays).toBe(1);
    expect(deck(1).paused).toBe(true);
  });

  describe("when silent", () => {
    it("keeps every deck paused", async () => {
      const { player, deck, gesture } = setup();
      player.setScene("menu");
      await flush();
      player.setScene("silent");
      deck(0).pause();
      gesture();
      expect(deck(0).paused).toBe(true);
    });
  });
});

describe("MusicPlayer mix", () => {
  const cruise = { throttle: 1, speedRatio: 1, airborne: false, boosting: false };

  it("dips gain under full throttle", async () => {
    const { player, mix, tick } = setup();
    player.setScene("shift");
    player.drive(cruise);
    await tick(0.05);
    expect(mix.gain.targets.at(-1)?.[0]).toBeCloseTo(0.71);
    expect(mix.gain.targets.at(-1)?.[2]).toBe(0.3);
  });

  it("closes the filter in the air", async () => {
    const { player, context, tick } = setup();
    player.setScene("shift");
    player.drive({ ...cruise, airborne: true });
    await tick(0.05);
    expect(context.filter?.frequency.targets.at(-1)).toEqual([800, 0.05, 0.08]);
  });

  it("muffles on impact and on pause", async () => {
    const { player, mix, context, tick } = setup();
    player.impact(1);
    await tick(0.05);
    expect(mix.gain.targets.at(-1)?.[0]).toBeCloseTo(0.63);
    expect(context.filter?.frequency.targets.at(-1)?.[0]).toBe(1200);
    await tick(1);
    await tick(1);
    player.setPaused(true);
    await tick(0.05);
    expect(context.filter?.frequency.targets.at(-1)?.[0]).toBe(1500);
  });

  it("forgets drive state off the road", async () => {
    const { player, mix, tick } = setup();
    player.drive(cruise);
    player.setScene("menu");
    await tick(0.05);
    expect(mix.gain.targets.at(-1)?.[0]).toBe(1);
  });
});

describe("MusicPlayer warm", () => {
  it("loads nothing before warm", async () => {
    const { load, tick } = setup();
    await tick();
    expect(load).not.toHaveBeenCalled();
  });

  it("fetches menu songs without waiting for buses", async () => {
    const { log, tick } = setup({ warm: true, ready: false });
    await tick();
    expect(log.filter((entry) => entry.startsWith("load")).sort()).toEqual(
      [
        "load loop/panic",
        ...STING_IDS.map((id) => `load sting/${id}`),
        "load song/m1",
        "load song/m2",
      ].sort(),
    );
    expect(log.filter((entry) => entry.startsWith("decode"))).toEqual([]);
  });

  it("decodes stings and panic once buses are ready", async () => {
    const { log, becomeReady, tick } = setup({ warm: true, ready: false });
    await tick();
    becomeReady();
    await tick();
    const decodes = log.filter((entry) => entry.startsWith("decode"));
    expect(decodes).toHaveLength(7);
    expect(pruneMusicCache).not.toHaveBeenCalled();
  });

  it("fetches menu songs before decoding", async () => {
    const { log, tick } = setup({ warm: true });
    await tick();
    const firstDecode = log.findIndex((entry) => entry.startsWith("decode"));
    expect(log.lastIndexOf("load song/m2")).toBeLessThan(firstDecode);
    expect(log.filter((entry) => entry.startsWith("decode"))).toHaveLength(7);
  });

  it("queues shift after the menu", async () => {
    const { player, log, tick } = setup();
    player.warm("menu");
    player.warm("shift");
    await tick();
    const songs = log.filter((entry) => entry.startsWith("load song/"));
    expect(songs).toEqual(["load song/m1", "load song/m2", "load song/s1", "load song/s2"]);
  });

  it("prunes every url after shift", async () => {
    const { player, log, tick } = setup({ warm: true });
    await tick();
    player.warm("shift");
    await tick();
    expect(log.filter((entry) => entry.startsWith("load song/s"))).toHaveLength(2);
    const kept = vi.mocked(pruneMusicCache).mock.calls.at(-1)?.[0];
    expect([...(kept ?? [])].sort()).toEqual(
      [
        "song/m1",
        "song/m2",
        "song/s1",
        "song/s2",
        "loop/panic",
        ...STING_IDS.map((id) => `sting/${id}`),
        ...SFX_URLS,
      ].sort(),
    );
  });

  it("warms each stage once", async () => {
    const { player, load, tick } = setup({ warm: true });
    player.warm("menu");
    player.warm("shift");
    player.warm("shift");
    await tick();
    expect(load).toHaveBeenCalledTimes(11);
    expect(pruneMusicCache).toHaveBeenCalledTimes(1);
  });

  it("starts only once", async () => {
    const { player, context, tick } = setup();
    player.start();
    await tick();
    expect(context.mediaSources).toHaveLength(2);
    expect(context.sources).toEqual([]);
  });
});
