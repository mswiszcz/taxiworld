import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultAudioSettings, type AudioSettings } from "./audioSettings.ts";

const storage = vi.hoisted(() => ({
  settings: {
    master: { enabled: true, volume: 1 },
    music: { enabled: true, volume: 1 },
    sfx: { enabled: true, volume: 1 },
    engine: { enabled: true, volume: 1 },
  } as AudioSettings,
  saved: [] as AudioSettings[],
}));
const ads = vi.hoisted(() => ({
  listener: undefined as ((playing: boolean) => void) | undefined,
  unsubscribed: 0,
}));

vi.mock("../app/storage.ts", () => ({
  loadAudioSettings: () => structuredClone(storage.settings),
  saveAudioSettings: (settings: AudioSettings) => storage.saved.push(structuredClone(settings)),
}));

vi.mock("../platform/index.ts", () => ({
  platform: {
    onAdPlaying: (listener: (playing: boolean) => void) => {
      ads.listener = listener;
      return () => {
        ads.unsubscribed += 1;
      };
    },
  },
}));

import { AudioEngine } from "./audioEngine.ts";

class FakeParam {
  value = 1;
  readonly targets: [value: number, at: number, constant: number][] = [];
  readonly cancels: number[] = [];

  setTargetAtTime(value: number, at: number, constant: number): void {
    this.targets.push([value, at, constant]);
  }

  cancelScheduledValues(at: number): void {
    this.cancels.push(at);
  }
}

class FakeNode {
  readonly gain = new FakeParam();
  readonly threshold = new FakeParam();
  readonly ratio = new FakeParam();
  connect<T>(next: T): T {
    return next;
  }
}

class FakeContext {
  static created: FakeContext[] = [];
  state: AudioContextState = "suspended";
  currentTime = 2;
  resumes = 0;
  suspends = 0;
  readonly destination = new FakeNode();

  constructor() {
    FakeContext.created.push(this);
  }

  createDynamicsCompressor(): FakeNode {
    return new FakeNode();
  }

  createGain(): FakeNode {
    return new FakeNode();
  }

  resume(): Promise<void> {
    this.resumes += 1;
    return Promise.resolve();
  }

  suspend(): Promise<void> {
    this.suspends += 1;
    return Promise.resolve();
  }
}

function fakeWindow(): Window & { document: Document & { hidden: boolean } } {
  const document = Object.assign(new EventTarget(), { hidden: false });
  return Object.assign(new EventTarget(), { document }) as unknown as Window & {
    document: Document & { hidden: boolean };
  };
}

function param(node: GainNode): FakeParam {
  return node.gain as unknown as FakeParam;
}

function context(): FakeContext {
  return FakeContext.created[0]!;
}

beforeEach(() => {
  FakeContext.created = [];
  storage.settings = defaultAudioSettings(false);
  storage.saved = [];
  ads.listener = undefined;
  ads.unsubscribed = 0;
  vi.stubGlobal("AudioContext", FakeContext);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AudioEngine.unlock", () => {
  it("builds one context across calls", () => {
    const engine = new AudioEngine();
    engine.unlock();
    engine.unlock();
    expect(FakeContext.created).toHaveLength(1);
    expect(engine.buses?.context).toBe(context());
  });

  it("resumes a suspended context", () => {
    const engine = new AudioEngine();
    engine.unlock();
    engine.unlock();
    expect(context().resumes).toBe(2);
  });

  it("resumes an interrupted context", () => {
    const engine = new AudioEngine();
    engine.unlock();
    context().state = "interrupted" as AudioContextState;
    engine.unlock();
    expect(context().resumes).toBe(2);
  });

  it("leaves a running context alone", () => {
    const engine = new AudioEngine();
    engine.unlock();
    context().state = "running";
    engine.unlock();
    expect(context().resumes).toBe(1);
  });

  it("starts master, sfx, engine, and music levels from saved settings", () => {
    storage.settings = {
      master: { enabled: true, volume: 0.5 },
      music: { enabled: true, volume: 0.5 },
      sfx: { enabled: true, volume: 0.5 },
      engine: { enabled: true, volume: 0.5 },
    };
    const engine = new AudioEngine();
    engine.unlock();
    expect(engine.buses?.master.gain.value).toBeCloseTo(0.8 * 0.25);
    expect(engine.buses?.sfx.gain.value).toBeCloseTo(0.25);
    expect(engine.buses?.engine.gain.value).toBeCloseTo(0.25);
    expect(engine.buses?.music.gain.value).toBeCloseTo(0.55 * 0.25);
  });

  describe("when AudioContext throws", () => {
    it("stays without buses", () => {
      vi.stubGlobal(
        "AudioContext",
        class {
          constructor() {
            throw new Error("blocked");
          }
        },
      );
      const engine = new AudioEngine();
      expect(() => engine.unlock()).not.toThrow();
      expect(engine.buses).toBeUndefined();
    });
  });

  describe("when master was muted earlier", () => {
    it("builds master at zero", () => {
      storage.settings.master.enabled = false;
      const engine = new AudioEngine();
      engine.unlock();
      expect(engine.buses?.master.gain.value).toBe(0);
    });
  });
});

describe("AudioEngine.onReady", () => {
  it("calls queued listeners in order", () => {
    const engine = new AudioEngine();
    const calls: string[] = [];
    engine.onReady(() => calls.push("first"));
    engine.onReady(() => calls.push("second"));
    expect(calls).toEqual([]);
    engine.unlock();
    engine.unlock();
    expect(calls).toEqual(["first", "second"]);
  });

  it("calls at once after unlock", () => {
    const engine = new AudioEngine();
    engine.unlock();
    const listener = vi.fn();
    engine.onReady(listener);
    expect(listener).toHaveBeenCalledWith(engine.buses);
  });

  it("skips an unsubscribed listener", () => {
    const engine = new AudioEngine();
    const listener = vi.fn();
    engine.onReady(listener)();
    engine.unlock();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("AudioEngine channel settings", () => {
  it("ramps master, music, sfx, and engine buses independently on toggle and volume changes", () => {
    const engine = new AudioEngine();
    engine.unlock();
    engine.setChannelEnabled("master", false);
    engine.setChannelVolume("master", 0.5);
    engine.setChannelVolume("music", 0.5);
    engine.setChannelEnabled("sfx", false);
    engine.setChannelEnabled("sfx", true);
    engine.setChannelVolume("engine", 0.5);
    engine.setChannelEnabled("engine", false);

    expect(param(engine.buses!.master).targets).toEqual([
      [0, 2, 0.05],
      [0.8 * 0.25, 2, 0.05],
    ]);
    expect(param(engine.buses!.music).cancels).toEqual([2]);
    expect(param(engine.buses!.music).targets).toEqual([[0.55 * 0.25, 2, 0.05]]);
    expect(param(engine.buses!.sfx).targets).toEqual([
      [0, 2, 0.05],
      [1, 2, 0.05],
    ]);
    expect(param(engine.buses!.engine).targets).toEqual([
      [0.25, 2, 0.05],
      [0, 2, 0.05],
    ]);
  });

  it("persists changes and notifies listeners until unsubscribed", () => {
    const engine = new AudioEngine();
    const heard: AudioSettings[] = [];
    const stop = engine.onSettingsChange((settings) => heard.push(settings));
    engine.setChannelVolume("music", 0.5);
    stop();
    engine.setChannelEnabled("sfx", false);

    expect(storage.saved).toHaveLength(2);
    expect(engine.audioSettings.music).toEqual({ enabled: true, volume: 0.5 });
    expect(engine.audioSettings.sfx).toEqual({ enabled: false, volume: 1 });
    expect(heard).toEqual([
      {
        master: { enabled: true, volume: 1 },
        music: { enabled: true, volume: 0.5 },
        sfx: { enabled: true, volume: 1 },
        engine: { enabled: true, volume: 1 },
      },
    ]);
  });

  it("applies changes made before unlock without creating an AudioContext early", () => {
    const engine = new AudioEngine();
    engine.setChannelEnabled("master", false);
    engine.setChannelVolume("music", 0.5);
    engine.setChannelVolume("engine", 0.5);
    expect(FakeContext.created).toHaveLength(0);

    engine.unlock();
    expect(engine.buses?.master.gain.value).toBe(0);
    expect(engine.buses?.music.gain.value).toBeCloseTo(0.55 * 0.25);
    expect(engine.buses?.engine.gain.value).toBeCloseTo(0.25);
  });
});

describe("AudioEngine.install", () => {
  it("resumes on every gesture", () => {
    const engine = new AudioEngine();
    const target = fakeWindow();
    engine.install(target);
    target.dispatchEvent(new Event("pointerdown"));
    target.dispatchEvent(new Event("keydown"));
    target.dispatchEvent(new Event("touchend"));
    expect(FakeContext.created).toHaveLength(1);
    expect(context().resumes).toBe(3);
  });

  it("calls gesture listeners after unlock", () => {
    const engine = new AudioEngine();
    const target = fakeWindow();
    engine.install(target);
    const seen: (AudioContextState | undefined)[] = [];
    const stop = engine.onGesture(() => seen.push(engine.buses?.context.state));
    target.dispatchEvent(new Event("touchend"));
    context().state = "running";
    target.dispatchEvent(new Event("keydown"));
    stop();
    target.dispatchEvent(new Event("pointerdown"));
    expect(seen).toEqual(["suspended", "running"]);
    expect(context().resumes).toBe(1);
  });

  it("mutes master while an ad plays without altering player settings", () => {
    const engine = new AudioEngine();
    engine.install(fakeWindow());
    engine.unlock();
    ads.listener?.(true);
    ads.listener?.(false);
    expect(param(engine.buses!.master).targets.map(([value]) => value)).toEqual([0, 0.8]);
    expect(engine.audioSettings.master.enabled).toBe(true);
  });

  it("suspends hidden and resumes visible", () => {
    const engine = new AudioEngine();
    const target = fakeWindow();
    engine.install(target);
    engine.unlock();
    target.document.hidden = true;
    target.document.dispatchEvent(new Event("visibilitychange"));
    target.document.hidden = false;
    target.document.dispatchEvent(new Event("visibilitychange"));
    expect(context().suspends).toBe(1);
    expect(context().resumes).toBe(2);
  });

  it("removes every subscription", () => {
    const engine = new AudioEngine();
    const target = fakeWindow();
    const listener = vi.fn();
    engine.onGesture(listener);
    engine.install(target)();
    target.dispatchEvent(new Event("keydown"));
    target.dispatchEvent(new Event("touchend"));
    expect(listener).not.toHaveBeenCalled();
    expect(FakeContext.created).toHaveLength(0);
    expect(ads.unsubscribed).toBe(1);
    engine.unlock();
    target.document.hidden = true;
    target.document.dispatchEvent(new Event("visibilitychange"));
    expect(context().suspends).toBe(0);
  });

  describe("without a context", () => {
    it("ignores visibility changes", () => {
      const engine = new AudioEngine();
      const target = fakeWindow();
      engine.install(target);
      target.document.hidden = true;
      expect(() => target.document.dispatchEvent(new Event("visibilitychange"))).not.toThrow();
      expect(FakeContext.created).toHaveLength(0);
    });
  });
});

describe("AudioEngine.duckMusic", () => {
  it("dips music proportional to player music setting then restores it", () => {
    const engine = new AudioEngine();
    engine.unlock();
    engine.setChannelVolume("music", 0.5);
    const expectedBase = 0.55 * 0.25;

    engine.duckMusic(1.5);
    const music = param(engine.buses!.music);
    expect(music.cancels).toEqual([2, 2]);
    expect(music.targets[1]![0]).toBeCloseTo(expectedBase * 0.58);
    expect(music.targets[1]!.slice(1)).toEqual([2, 0.03]);
    expect(music.targets[2]![0]).toBeCloseTo(expectedBase);
    expect(music.targets[2]!.slice(1)).toEqual([3.5, 0.25]);
  });

  it("stays at zero when music is disabled", () => {
    const engine = new AudioEngine();
    engine.unlock();
    engine.setChannelEnabled("music", false);
    engine.duckMusic(1.5);
    const music = param(engine.buses!.music);
    expect(music.targets[1]![0]).toBe(0);
    expect(music.targets[2]![0]).toBe(0);
  });

  describe("without buses", () => {
    it("does nothing", () => {
      expect(() => new AudioEngine().duckMusic(1)).not.toThrow();
    });
  });
});
