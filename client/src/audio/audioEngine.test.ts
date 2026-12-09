import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({ muted: false, saved: [] as boolean[] }));
const ads = vi.hoisted(() => ({
  listener: undefined as ((playing: boolean) => void) | undefined,
  unsubscribed: 0,
}));

vi.mock("../app/storage.ts", () => ({
  loadMuted: () => storage.muted,
  saveMuted: (muted: boolean) => storage.saved.push(muted),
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
  storage.muted = false;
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

  it("starts master and music levels", () => {
    const engine = new AudioEngine();
    engine.unlock();
    expect(engine.buses?.master.gain.value).toBe(0.8);
    expect(engine.buses?.music.gain.value).toBe(0.55);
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

  describe("when the player muted earlier", () => {
    it("builds master at zero", () => {
      storage.muted = true;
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

describe("AudioEngine.setPlayerMuted", () => {
  it("ramps master to zero and back", () => {
    const engine = new AudioEngine();
    engine.unlock();
    engine.setPlayerMuted(true);
    engine.setPlayerMuted(false);
    expect(param(engine.buses!.master).targets).toEqual([
      [0, 2, 0.05],
      [0.8, 2, 0.05],
    ]);
  });

  it("persists the choice", () => {
    const engine = new AudioEngine();
    engine.setPlayerMuted(true);
    expect(storage.saved).toEqual([true]);
    expect(engine.playerMuted).toBe(true);
  });

  it("notifies mute listeners", () => {
    const engine = new AudioEngine();
    const heard: boolean[] = [];
    const stop = engine.onMuteChange((muted) => heard.push(muted));
    engine.setPlayerMuted(true);
    stop();
    engine.setPlayerMuted(false);
    expect(heard).toEqual([true]);
  });

  it("returns the notice", () => {
    const engine = new AudioEngine();
    expect(engine.setPlayerMuted(true)).toBe("Sound off");
    expect(engine.setPlayerMuted(false)).toBe("Sound on");
  });

  describe("without buses", () => {
    it("builds master at the new level", () => {
      const engine = new AudioEngine();
      engine.setPlayerMuted(true);
      engine.unlock();
      expect(engine.buses?.master.gain.value).toBe(0);
    });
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

  it("mutes master while an ad plays", () => {
    const engine = new AudioEngine();
    engine.install(fakeWindow());
    engine.unlock();
    ads.listener?.(true);
    ads.listener?.(false);
    expect(param(engine.buses!.master).targets.map(([value]) => value)).toEqual([0, 0.8]);
    expect(engine.playerMuted).toBe(false);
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
  it("dips music then restores it", () => {
    const engine = new AudioEngine();
    engine.unlock();
    engine.duckMusic(1.5);
    const music = param(engine.buses!.music);
    expect(music.cancels).toEqual([2]);
    expect(music.targets[0]![0]).toBeCloseTo(0.55 * 0.58);
    expect(music.targets[0]!.slice(1)).toEqual([2, 0.03]);
    expect(music.targets[1]).toEqual([0.55, 3.5, 0.25]);
  });

  describe("without buses", () => {
    it("does nothing", () => {
      expect(() => new AudioEngine().duckMusic(1)).not.toThrow();
    });
  });
});
