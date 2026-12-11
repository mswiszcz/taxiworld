import { QUICK_CHAT_IDS } from "@taxiworld/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioBuses, AudioEngine } from "./audioEngine.ts";
import { MixStore, mixStore } from "./mix.ts";
import {
  COMBO_TIER_SFX,
  EMOTE_SFX,
  ENGINE_LOOPS,
  HORN_SFX,
  NITRO_BURN_LOOP,
  SCREECH_LOOP,
  SFX,
  SfxBank,
  SFX_URLS,
  WET_SPRAY_LOOP,
  WIND_RUSH_LOOP,
} from "./sfx.ts";
import { engineMix, screechIntensity, Sound } from "./sound.ts";

class FakeParam {
  constructor(public value = 0) {}
  setValueAtTime(value: number): void {
    this.value = value;
  }
  setTargetAtTime(value: number): void {
    this.value = value;
  }
  exponentialRampToValueAtTime(): void {}
  linearRampToValueAtTime(): void {}
  cancelScheduledValues(): void {}
}

class FakeNode {
  outputs: unknown[] = [];
  connect<T>(node: T): T {
    this.outputs.push(node);
    return node;
  }
  disconnect(): void {}
}

class FakeGain extends FakeNode {
  gain = new FakeParam(1);
}

class FakeFilter extends FakeNode {
  type = "";
  frequency = new FakeParam();
  Q = new FakeParam();
  gain = new FakeParam();
}

class FakeShaper extends FakeNode {
  curve: unknown = null;
  oversample = "none";
}

class FakePanner extends FakeNode {
  pan = new FakeParam();
}

class FakeOscillator extends FakeNode {
  type = "";
  frequency = new FakeParam();
  stopped = false;
  start(): void {}
  stop(): void {
    this.stopped = true;
  }
}

interface FakeBuffer {
  url: string;
  duration: number;
}

class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  playbackRate = new FakeParam(1);
  started = false;
  stopped = false;
  onended: (() => void) | null = null;
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
  }
}

class FakeContext {
  currentTime = 1;
  sampleRate = 100;
  state = "running";
  oscillators: FakeOscillator[] = [];
  sources: FakeSource[] = [];
  filters: FakeFilter[] = [];
  panners: FakePanner[] = [];
  createGain(): FakeGain {
    return new FakeGain();
  }
  createBiquadFilter(): FakeFilter {
    const filter = new FakeFilter();
    this.filters.push(filter);
    return filter;
  }
  createWaveShaper(): FakeShaper {
    return new FakeShaper();
  }
  createStereoPanner(): FakePanner {
    const panner = new FakePanner();
    this.panners.push(panner);
    return panner;
  }
  createOscillator(): FakeOscillator {
    const oscillator = new FakeOscillator();
    this.oscillators.push(oscillator);
    return oscillator;
  }
  createBufferSource(): FakeSource {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  createBuffer(): { getChannelData: () => Float32Array } {
    return { getChannelData: () => new Float32Array(10) };
  }
  decodeAudioData(data: { url: string }): Promise<FakeBuffer> {
    if (data.url === "broken") return Promise.reject(new Error("EncodingError"));
    return Promise.resolve({ url: data.url, duration: 0.5 });
  }
}

function fakeBlob(url: string): Blob {
  return { arrayBuffer: () => Promise.resolve({ url }) } as unknown as Blob;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

function setup(decoded: readonly string[] = SFX_URLS, load?: (url: string) => Promise<Blob>) {
  const context = new FakeContext();
  const buses = {
    context,
    master: new FakeGain(),
    sfx: new FakeGain(),
    engine: new FakeGain(),
    music: new FakeGain(),
  } as unknown as AudioBuses;
  const engine = {
    onReady: (listener: (ready: AudioBuses) => void) => {
      listener(buses);
      return () => {};
    },
    duckMusic: vi.fn(),
  } as unknown as AudioEngine;
  const loader =
    load ?? ((url: string) => Promise.resolve(decoded.includes(url) ? fakeBlob(url) : undefined));
  const bank = new SfxBank(engine, SFX_URLS, loader, () => 0);
  const mix = new MixStore(structuredClone(mixStore.levels));
  const sound = new Sound(engine, bank, mix);
  return { context, buses, engine, sound, mix };
}

const SIX_DB = 20 * Math.log10(2);

function outputGain(node: FakeNode): number {
  return (node.outputs[0] as FakeGain).gain.value;
}

function lastToneVoice(context: FakeContext): number {
  return outputGain(context.oscillators.at(-1)!.outputs[0] as FakeGain);
}

function playedUrls(context: FakeContext): string[] {
  return context.sources.flatMap((source) => (source.buffer?.url ? [source.buffer.url] : []));
}

const LOOPS = [{ rpm: 1000 }, { rpm: 2000 }, { rpm: 3000 }, { rpm: 4000 }];

describe("screechIntensity", () => {
  it("stays silent for gentle lane changes without handbrake", () => {
    expect(screechIntensity(36, 6, 0, 0.8, false, false)).toBe(0);
  });

  it("ramps up on hard sideways drift, straight braking, and handbrake slides", () => {
    expect(screechIntensity(24, 13, 0, 0.7, false, false)).toBeGreaterThan(0);
    expect(screechIntensity(25, 0, 0, 0.7, false, false, -1)).toBeGreaterThan(0);
    expect(screechIntensity(22, 0, 0, 0.6, false, true)).toBeGreaterThan(0);
    expect(screechIntensity(26, 9, 0, 0.7, false, true)).toBeGreaterThan(0);
  });

  it("stays silent when airborne or slow", () => {
    expect(screechIntensity(24, 13, 0, 0.7, true, true, -1)).toBe(0);
    expect(screechIntensity(4, 3, 0, 0.15, false, true, -1)).toBe(0);
  });
});

describe("engineMix", () => {
  it("weights the two loops around the rpm", () => {
    const mix = engineMix(2250, LOOPS);
    expect(mix.map((voice) => voice.weight > 0)).toEqual([false, true, true, false]);
    expect(mix[1]!.weight).toBeCloseTo(Math.cos(Math.PI / 8));
    expect(mix[2]!.weight).toBeCloseTo(Math.sin(Math.PI / 8));
  });

  it("keeps equal power across the fade", () => {
    for (const rpm of [1100, 1500, 2600, 3999]) {
      const power = engineMix(rpm, LOOPS).reduce((sum, voice) => sum + voice.weight ** 2, 0);
      expect(power).toBeCloseTo(1);
    }
  });

  it("pitches each loop toward the rpm", () => {
    expect(engineMix(2500, LOOPS).map((voice) => voice.rate)).toEqual([
      2.5,
      1.25,
      2500 / 3000,
      0.625,
    ]);
  });

  describe("when the rpm is outside the loops", () => {
    it("plays only the idle loop below idle", () => {
      expect(engineMix(800, LOOPS).map((voice) => voice.weight)).toEqual([1, 0, 0, 0]);
    });

    it("plays only the top loop above it", () => {
      expect(engineMix(4500, LOOPS).map((voice) => voice.weight)).toEqual([0, 0, 0, 1]);
    });
  });
});

describe("Sound", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("with decoded clips", () => {
    it("plays the recorded tick", async () => {
      const { context, sound } = setup();
      await flush();
      const before = context.oscillators.length;
      sound.cue("tick");
      expect(playedUrls(context)).toContain(SFX.tick[0]!.url);
      expect(context.oscillators).toHaveLength(before);
    });

    it("raises the coin pitch along a streak", async () => {
      const { context, sound } = setup();
      await flush();
      sound.coin(0);
      sound.coin(4);
      const [first, second] = context.sources.filter((source) =>
        SFX.coin.some((entry) => entry.url === source.buffer?.url),
      );
      expect(second!.playbackRate.value).toBeGreaterThan(first!.playbackRate.value);
    });

    it("does not repeat a variant back to back", async () => {
      const { context, sound } = setup();
      await flush();
      sound.crunch("glass", 1);
      sound.crunch("glass", 1);
      const [first, second] = playedUrls(context).slice(-2);
      expect(first).not.toEqual(second);
    });

    it("plays recorded horns for classic and custom variants", async () => {
      const { context, sound } = setup();
      await flush();
      sound.cue("horn");
      expect(HORN_SFX.classic.some((entry) => playedUrls(context).includes(entry.url))).toBe(true);
      sound.setHorn("bugle");
      sound.cue("horn");
      expect(playedUrls(context)).toContain(HORN_SFX.bugle[0]!.url);

      const unbuilt = setup([]);
      unbuilt.sound.setHorn("bugle");
      const before = unbuilt.context.oscillators.length;
      unbuilt.sound.cue("horn");
      expect(unbuilt.context.oscillators.length).toBeGreaterThan(before);
    });

    it("plays a door on pickup and dropoff cues", async () => {
      const { context, sound } = setup();
      await flush();
      sound.cue("doorOpen");
      sound.cue("doorClose");
      const urls = playedUrls(context);
      expect(urls.some((url) => SFX.doorOpen.some((entry) => entry.url === url))).toBe(true);
      expect(urls.some((url) => SFX.doorClose.some((entry) => entry.url === url))).toBe(true);
    });

    it("drives the engine loops by rpm", async () => {
      const { context, sound } = setup();
      await flush();
      const state = { throttle: 1, drifting: false, airborne: false };
      sound.drive({ ...state, speedRatio: 0.05 });
      const engineUrls = new Set(ENGINE_LOOPS.map((entry) => entry.url));
      const allLoops = context.sources.filter((source) => source.loop && source.buffer?.url);
      const loops = allLoops.filter((source) => engineUrls.has(source.buffer!.url!));
      expect(loops.map((source) => source.buffer!.url)).toEqual(
        ENGINE_LOOPS.map((entry) => entry.url),
      );
      const screechUrl = SCREECH_LOOP?.url;
      if (screechUrl) {
        expect(allLoops.some((source) => source.buffer!.url === screechUrl)).toBe(true);
      }
      const slow = loops[0]!.playbackRate.value;
      sound.drive({ ...state, speedRatio: 0.15 });
      expect(loops[0]!.playbackRate.value).toBeGreaterThan(slow);
      expect(loops[0]!.loopStart).toBe(ENGINE_LOOPS[0]!.loopStart);
      expect(loops[0]!.loopEnd).toBe(ENGINE_LOOPS[0]!.loopEnd);
    });

    it("opens the engine lowpass filter on throttle and boost", async () => {
      const { context, sound } = setup();
      await flush();
      sound.drive({ speedRatio: 0.2, throttle: 0, drifting: false, airborne: false });
      const engineFilter = context.filters[0]!;
      const coastCutoff = engineFilter.frequency.value;
      sound.drive({
        speedRatio: 0.2,
        throttle: 1,
        drifting: false,
        airborne: false,
        boosting: true,
      });
      expect(engineFilter.frequency.value).toBeGreaterThan(coastCutoff);
    });

    it("silences gas loops and uses EV whine for electric cars", async () => {
      const { context, sound } = setup();
      await flush();
      sound.setCar("ecar");
      sound.drive({ speedRatio: 0.4, throttle: 1, drifting: false, airborne: false });
      const engineUrls = new Set(ENGINE_LOOPS.map((entry) => entry.url));
      const gasLoops = context.sources.filter(
        (source) => source.loop && source.buffer?.url && engineUrls.has(source.buffer.url),
      );
      expect(gasLoops.every((source) => outputGain(source) === 0)).toBe(true);
      expect(context.oscillators[0]!.type).toBe("sine");
    });

    it("plays a recorded shiftPop clip when upshifting under throttle", async () => {
      const { context, sound } = setup();
      await flush();
      sound.drive({ speedRatio: 0.14, throttle: 1, drifting: false, airborne: false });
      sound.drive({ speedRatio: 0.18, throttle: 1, drifting: false, airborne: false });
      const urls = playedUrls(context);
      expect(urls.some((url) => SFX.shiftPop.some((entry) => entry.url === url))).toBe(true);
    });

    it("applies distance gain, cutoff, and stereo pan to spatial impacts", async () => {
      const { context, sound } = setup();
      await flush();
      sound.impact("bump", 1);
      const localGain = outputGain(context.sources.at(-1)!);
      sound.impact("bump", 1, { gain: 0.4, pan: -0.5, cutoff: 3200 });
      const source = context.sources.at(-1)!;
      const filter = source.outputs[0] as FakeFilter;
      const panner = filter.outputs[0] as FakePanner;
      const gain = panner.outputs[0] as FakeGain;
      expect(filter.type).toBe("lowpass");
      expect(filter.frequency.value).toBe(3200);
      expect(panner.pan.value).toBe(-0.5);
      expect(gain.gain.value).toBeCloseTo(localGain * 0.4);
    });

    it("plays foliage crunch synth fallback cleanly", () => {
      const { context, sound } = setup([]);
      const before = context.sources.length;
      sound.crunch("foliage", 1);
      expect(context.sources.length).toBeGreaterThan(before);
    });

    it("plays recorded lastFare cue and horn variants", async () => {
      const { context, engine, mix } = setup();
      const customBank = new SfxBank(
        engine,
        ["sfx/last", "horn/bugle"],
        (url) => Promise.resolve(fakeBlob(url)),
        () => 0,
      );
      const originalPick = customBank.pick.bind(customBank);
      const pickSpy = vi.spyOn(customBank, "pick").mockImplementation((pool) => {
        if (pool === SFX.lastFare) return originalPick([{ url: "sfx/last", lufs: -14 }]);
        if (pool === HORN_SFX.bugle) return originalPick([{ url: "horn/bugle", lufs: -14 }]);
        return originalPick(pool);
      });
      const customSound = new Sound(engine, customBank, mix);
      await flush();

      customSound.cue("lastFare");
      expect(playedUrls(context).at(-1)).toBe("sfx/last");

      customSound.setHorn("bugle");
      customSound.cue("horn");
      expect(playedUrls(context).at(-1)).toBe("horn/bugle");
      pickSpy.mockRestore();
    });

    it("falls back to synth cues when event clips are not decoded", () => {
      const { context, engine, sound } = setup([]);
      for (const cueName of ["beep", "go", "lastFare"] as const) {
        const before = context.oscillators.length;
        sound.cue(cueName);
        expect(context.oscillators.length).toBeGreaterThan(before);
      }
      expect(engine.duckMusic).toHaveBeenCalled();
    });

    it("plays a recorded speedyBonus clip", async () => {
      const { context, engine, mix } = setup();
      const customBank = new SfxBank(
        engine,
        ["speedy/bonus"],
        (url) => Promise.resolve(fakeBlob(url)),
        () => 0,
      );
      const originalPick = customBank.pick.bind(customBank);
      const pickSpy = vi.spyOn(customBank, "pick").mockImplementation((pool) => {
        if (pool === SFX.speedyBonus) return originalPick([{ url: "speedy/bonus", lufs: -14 }]);
        return originalPick(pool);
      });
      const customSound = new Sound(engine, customBank, mix);
      await flush();
      customSound.speedyBonus();
      expect(playedUrls(context)).toContain("speedy/bonus");
      pickSpy.mockRestore();
    });
  });

  describe("with a level raised by 6 dB", () => {
    it("doubles the gain of the next clip", async () => {
      const { context, sound, mix } = setup();
      await flush();
      sound.cue("tick");
      const before = outputGain(context.sources.at(-1)!);
      mix.set("sfx", "tick", mix.levels.sfx.tick + SIX_DB);
      sound.cue("tick");
      expect(outputGain(context.sources.at(-1)!) / before).toBeCloseTo(2);
    });

    it("doubles the running engine loops", async () => {
      const { context, sound, mix } = setup();
      await flush();
      const state = { speedRatio: 0.3, throttle: 1, drifting: false, airborne: false };
      sound.drive(state);
      const loops = context.sources.filter((source) => source.loop && source.buffer?.url);
      const before = loops.map(outputGain);
      mix.set("sfx", "engine", mix.levels.sfx.engine + SIX_DB);
      sound.drive(state);
      loops.forEach((loop, i) => expect(outputGain(loop)).toBeCloseTo(before[i]! * 2));
      expect(before.some((gain) => gain > 0)).toBe(true);
    });

    it("doubles a synth-only cue", () => {
      const { context, sound, mix } = setup([]);
      sound.cue("beep");
      const before = lastToneVoice(context);
      mix.set("sfx", "beep", mix.levels.sfx.beep + SIX_DB);
      sound.cue("beep");
      expect(lastToneVoice(context) / before).toBeCloseTo(2);
    });

    it("doubles the synth fallback of a clip", () => {
      const { context, sound, mix } = setup([]);
      sound.cue("tick");
      const before = lastToneVoice(context);
      mix.set("sfx", "tick", mix.levels.sfx.tick + SIX_DB);
      sound.cue("tick");
      expect(lastToneVoice(context) / before).toBeCloseTo(2);
    });
  });

  describe("without decoded clips", () => {
    it("falls back to the synth tick", () => {
      const { context, sound } = setup([]);
      const before = context.oscillators.length;
      sound.cue("tick");
      expect(context.oscillators.length).toBeGreaterThan(before);
      expect(playedUrls(context)).toEqual([]);
    });

    it("keeps the synth engine", async () => {
      const { context, sound } = setup([]);
      await flush();
      sound.drive({ speedRatio: 0.5, throttle: 1, drifting: false, airborne: false });
      expect(context.sources.filter((source) => source.buffer?.url)).toEqual([]);
      expect(context.oscillators.filter((oscillator) => oscillator.stopped)).toEqual([]);
    });
  });

  describe("when loading fails", () => {
    it("falls back to synth without throwing", async () => {
      const { context, sound } = setup([], (url) =>
        url === SFX.tick[0]!.url
          ? Promise.reject(new Error("offline"))
          : Promise.resolve(fakeBlob("broken")),
      );
      await flush();
      const before = context.oscillators.length;
      expect(() => sound.cue("tick")).not.toThrow();
      expect(() => sound.coin(2)).not.toThrow();
      expect(context.oscillators.length).toBeGreaterThan(before);
      expect(console.warn).toHaveBeenCalled();
    });
  });

  describe("driftTurbo", () => {
    it("plays recorded shiftPop and whoosh clips when decoded", async () => {
      const { context, sound } = setup();
      await flush();
      sound.driftTurbo(2);
      const urls = playedUrls(context);
      expect(urls.some((url) => SFX.shiftPop.some((entry) => entry.url === url))).toBe(true);
      expect(urls.some((url) => SFX.whoosh.some((entry) => entry.url === url))).toBe(true);
    });

    it("falls back to synth bursts without decoded clips", () => {
      const { context, sound } = setup([]);
      const before = context.sources.length;
      sound.driftTurbo(1);
      expect(context.sources.length).toBeGreaterThan(before);
    });
  });

  describe("bus routing", () => {
    it("routes engine synth, gear shift pops, and exhaust burbles to buses.engine while routing sfx to buses.sfx", async () => {
      const { context, buses, sound } = setup();
      await flush();

      sound.drive({ speedRatio: 0.14, throttle: 1, drifting: false, airborne: false });
      sound.drive({ speedRatio: 0.18, throttle: 1, drifting: false, airborne: false });
      const upshiftSource = context.sources.find((source) =>
        SFX.shiftPop.some((entry) => entry.url === source.buffer?.url),
      );
      expect(upshiftSource).toBeDefined();
      expect((upshiftSource!.outputs[0] as FakeNode).outputs).toContain(buses.engine);

      context.currentTime = 2;
      sound.drive({ speedRatio: 0.3, throttle: 0, drifting: false, airborne: false });
      const burbleSource = context.sources.find((source) =>
        SFX.exhaustBurble.some((entry) => entry.url === source.buffer?.url),
      );
      expect(burbleSource).toBeDefined();
      expect((burbleSource!.outputs[0] as FakeNode).outputs).toContain(buses.engine);

      const engineUrls = new Set(ENGINE_LOOPS.map((entry) => entry.url));
      const loopVoice = context.sources.find(
        (source) => source.buffer?.url && engineUrls.has(source.buffer.url),
      )!;
      const engineFilter = (loopVoice.outputs[0] as FakeNode).outputs[0] as FakeFilter;
      const enginePresence = engineFilter.outputs[0] as FakeFilter;
      const engineDrive = enginePresence.outputs[0] as FakeShaper;
      const engineGain = engineDrive.outputs[0] as FakeGain;
      expect(engineGain.outputs).toContain(buses.engine);
      expect(engineGain.outputs).not.toContain(buses.sfx);

      sound.cue("tick");
      const tickSource = context.sources.at(-1)!;
      expect((tickSource.outputs[0] as FakeNode).outputs).toContain(buses.sfx);
      expect((tickSource.outputs[0] as FakeNode).outputs).not.toContain(buses.engine);

      sound.driftTurbo(2);
      const turboSources = context.sources.slice(-2);
      for (const source of turboSources) {
        expect((source.outputs[0] as FakeNode).outputs).toContain(buses.sfx);
      }
    });
  });

  describe("drive loops: nitro burn, wind rush, and wet spray", () => {
    it("sustains nitroBurnLoop on the engine bus while boosting and fires turboBov on release", async () => {
      const { context, buses, sound } = setup();
      await flush();

      sound.drive({
        speedRatio: 0.6,
        throttle: 1,
        drifting: false,
        airborne: false,
        boosting: true,
      });
      const burn = context.sources.find((source) => source.buffer?.url === NITRO_BURN_LOOP!.url);
      expect(burn).toBeDefined();
      expect(burn!.loop).toBe(true);
      expect(outputGain(burn!)).toBeGreaterThan(0);
      const filter = (burn!.outputs[0] as FakeNode).outputs[0] as FakeFilter;
      expect(filter.outputs).toContain(buses.engine);

      context.currentTime = 2;
      sound.drive({
        speedRatio: 0.6,
        throttle: 1,
        drifting: false,
        airborne: false,
        boosting: false,
      });
      expect(outputGain(burn!)).toBe(0);
      expect(playedUrls(context)).toContain(SFX.turboBov[0]!.url);
    });

    it("gates windRushLoop by high speed or airborne and wetSprayLoop by road wetness", async () => {
      const { context, sound } = setup();
      await flush();

      sound.drive({ speedRatio: 0.3, throttle: 1, drifting: false, airborne: false, wetness: 0 });
      const wind = context.sources.find((source) => source.buffer?.url === WIND_RUSH_LOOP!.url)!;
      const spray = context.sources.find((source) => source.buffer?.url === WET_SPRAY_LOOP!.url)!;
      expect(outputGain(wind)).toBe(0);
      expect(outputGain(spray)).toBe(0);

      sound.drive({ speedRatio: 0.9, throttle: 1, drifting: false, airborne: false, wetness: 1 });
      expect(outputGain(wind)).toBeGreaterThan(0);
      expect(outputGain(spray)).toBeGreaterThan(0);

      sound.drive({ speedRatio: 0.3, throttle: 0, drifting: false, airborne: true, wetness: 1 });
      expect(outputGain(wind)).toBeGreaterThan(0);
      expect(outputGain(spray)).toBe(0);

      // Landing cuts airtime wind immediately even at high speed so the landing thud reads clearly
      context.currentTime = 2;
      sound.drive({ speedRatio: 0.95, throttle: 1, drifting: false, airborne: false, wetness: 0 });
      expect(outputGain(wind)).toBe(0);
      context.currentTime = 2.6;
      sound.drive({ speedRatio: 0.95, throttle: 1, drifting: false, airborne: false, wetness: 0 });
      expect(outputGain(wind)).toBeGreaterThan(0);
      sound.thud(0.8);
      expect(outputGain(wind)).toBe(0);
    });
  });

  describe("quick-chat emotes and gameplay foley cues", () => {
    it("maps every QuickChatId to a decoded clip, ducks music for self, and spatializes remotes", async () => {
      const { context, engine, sound } = setup();
      await flush();

      for (const id of QUICK_CHAT_IDS) {
        expect(EMOTE_SFX[id]).toHaveLength(1);
        expect(SFX_URLS).toContain(EMOTE_SFX[id][0]!.url);
      }

      sound.emote("laugh");
      expect(playedUrls(context).at(-1)).toBe(EMOTE_SFX.laugh[0]!.url);
      expect(engine.duckMusic).toHaveBeenCalledTimes(1);

      sound.emote("goat", { gain: 0.5, pan: 0.6, cutoff: 4200 });
      const source = context.sources.at(-1)!;
      expect(source.buffer?.url).toBe(EMOTE_SFX.goat[0]!.url);
      expect(engine.duckMusic).toHaveBeenCalledTimes(1);
      const filter = source.outputs[0] as FakeFilter;
      const panner = filter.outputs[0] as FakePanner;
      expect(panner.pan.value).toBe(0.6);
    });

    it("plays recorded foley clips for slam, closeShave, poach, pinball, electricZap, comboBreak, and rate-limited cues", async () => {
      const { context, sound } = setup();
      await flush();

      sound.cue("slam");
      sound.closeShave();
      sound.poach(true);
      sound.pinball();
      sound.electricZap();
      sound.comboBreak();
      sound.nitroEmpty();
      sound.nitroEmpty(); // rate-limited within cooldown
      sound.trafficHonk();
      sound.trafficHonk(); // rate-limited within cooldown

      const urls = playedUrls(context);
      for (const id of [
        "slam",
        "closeShave",
        "poach",
        "pinball",
        "electricZap",
        "comboBreak",
        "nitroEmpty",
        "trafficHonk",
      ] as const) {
        expect(urls).toContain(SFX[id][0]!.url);
      }
      expect(urls.filter((url) => url === SFX.nitroEmpty[0]!.url)).toHaveLength(1);
      expect(urls.filter((url) => url === SFX.trafficHonk[0]!.url)).toHaveLength(1);
    });

    it("climbs countdown pips across 3-2-1, resets on go, and synthesizes driftTier and nitroReady cues", () => {
      const { context, sound } = setup([]);

      sound.cue("beep");
      const f1 = context.oscillators.at(-2)!.frequency.value;
      context.currentTime += 0.6;
      sound.cue("beep");
      const f2 = context.oscillators.at(-2)!.frequency.value;
      context.currentTime += 0.6;
      sound.cue("beep");
      const f3 = context.oscillators.at(-2)!.frequency.value;
      expect(f2).toBeGreaterThan(f1);
      expect(f3).toBeGreaterThan(f2);

      sound.cue("go");
      context.currentTime += 0.3;
      sound.cue("beep");
      expect(context.oscillators.at(-2)!.frequency.value).toBe(f1);

      const beforeSynths = context.oscillators.length;
      sound.driftTier(1);
      sound.driftTier(2);
      sound.nitroReady();
      expect(context.oscillators.length).toBeGreaterThan(beforeSynths);
    });

    it("sweeps slipstream turbine hum up with draftCharge, silences at zero, and plays slingshot burst", () => {
      const { context, sound } = setup([]);
      const baseOscCount = context.oscillators.length;

      sound.drive({
        speedRatio: 0.7,
        throttle: 1,
        drifting: false,
        airborne: false,
        draftCharge: 0.25,
      });
      expect(context.oscillators.length).toBe(baseOscCount + 2);
      const turbineOsc = context.oscillators.at(-2)!;
      const turbineFilter = context.filters.at(-1)!;
      const turbineGainNode = turbineFilter.outputs[0] as FakeGain;
      const lowFreq = turbineOsc.frequency.value;
      expect(turbineGainNode.gain.value).toBeGreaterThan(0);

      sound.drive({
        speedRatio: 0.75,
        throttle: 1,
        drifting: false,
        airborne: false,
        draftCharge: 0.9,
      });
      expect(turbineOsc.frequency.value).toBeGreaterThan(lowFreq);

      sound.drive({
        speedRatio: 0.85,
        throttle: 1,
        drifting: false,
        airborne: false,
        draftCharge: 0,
        slingshot: true,
      });
      expect(turbineGainNode.gain.value).toBe(0);

      const beforeBurst = context.oscillators.length;
      sound.slingshot();
      expect(context.oscillators.length).toBeGreaterThan(beforeBurst);
    });

    it("plays decoded comboTier clips, stops previous tier voices on escalate or break, and falls back to sweep", async () => {
      const loaded = setup();
      await flush();

      loaded.sound.comboTier("fire");
      const firstSource = loaded.context.sources.at(-1)!;
      expect(firstSource.buffer?.url).toBe(COMBO_TIER_SFX.fire[0]!.url);
      expect(firstSource.stopped).toBe(false);

      loaded.sound.comboTier("overdrive");
      const secondSource = loaded.context.sources.at(-1)!;
      expect(firstSource.stopped).toBe(true);
      expect(secondSource.buffer?.url).toBe(COMBO_TIER_SFX.overdrive[0]!.url);
      expect(secondSource.stopped).toBe(false);

      loaded.sound.comboBreak();
      expect(secondSource.stopped).toBe(true);

      loaded.sound.comboTier("unstoppable");
      expect(loaded.context.sources.at(-1)!.buffer?.url).toBe(COMBO_TIER_SFX.unstoppable[0]!.url);

      const unloaded = setup([]);
      const beforeSources = unloaded.context.sources.length;
      const beforeFilters = unloaded.context.filters.length;
      unloaded.sound.comboTier("fire");
      expect(unloaded.context.sources.length).toBeGreaterThan(beforeSources);
      expect(unloaded.context.filters.length).toBeGreaterThan(beforeFilters);
    });
  });
});
