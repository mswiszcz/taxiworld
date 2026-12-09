import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioBuses, AudioEngine } from "./audioEngine.ts";
import { MixStore, mixStore } from "./mix.ts";
import { ENGINE_LOOPS, SFX, SfxBank, SFX_URLS } from "./sfx.ts";
import { engineMix, Sound } from "./sound.ts";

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
  onended: (() => void) | null = null;
  start(): void {
    this.started = true;
  }
  stop(): void {}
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
  return { context, engine, sound, mix };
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

    it("plays the recorded horn only for the classic variant", async () => {
      const { context, sound } = setup();
      await flush();
      sound.cue("horn");
      expect(playedUrls(context)).toContain(SFX.horn[0]!.url);
      sound.setHorn("bugle");
      const before = context.oscillators.length;
      sound.cue("horn");
      expect(context.oscillators.length).toBeGreaterThan(before);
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
      const loops = context.sources.filter((source) => source.loop && source.buffer?.url);
      expect(loops.map((source) => source.buffer!.url)).toEqual(
        ENGINE_LOOPS.map((entry) => entry.url),
      );
      const slow = loops[0]!.playbackRate.value;
      sound.drive({ ...state, speedRatio: 0.15 });
      expect(loops[0]!.playbackRate.value).toBeGreaterThan(slow);
      expect(loops[0]!.loopStart).toBe(ENGINE_LOOPS[0]!.loopStart);
      expect(loops[0]!.loopEnd).toBe(ENGINE_LOOPS[0]!.loopEnd);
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
});
