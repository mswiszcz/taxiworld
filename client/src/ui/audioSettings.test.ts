import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioSettingsControl } from "../audio/audioEngine.ts";
import {
  defaultAudioSettings,
  setChannelEnabled,
  setChannelVolume,
  type AudioChannel,
  type AudioSettings,
} from "../audio/audioSettings.ts";
import { createAudioSettings } from "./audioSettings.ts";

class FakeElement {
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  readonly listeners = new Map<string, Set<() => void>>();
  readonly styles = new Map<string, string>();
  textContent: string | null = "";
  value = "";

  readonly style = {
    setProperty: (name: string, value: string) => {
      this.styles.set(name, value);
    },
  };

  get className(): string {
    return this.attributes.get("class") ?? "";
  }

  set className(value: string) {
    this.setAttribute("class", value);
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
    if (name === "value") this.value = value;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  append(...nodes: (FakeElement | string)[]): void {
    for (const node of nodes) {
      if (typeof node === "string") {
        this.textContent = (this.textContent ?? "") + node;
      } else {
        this.children.push(node);
      }
    }
  }

  addEventListener(type: string, listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set<() => void>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
}

function fakeControl(initial: AudioSettings = defaultAudioSettings(false)) {
  let settings = structuredClone(initial);
  const listeners = new Set<(next: AudioSettings) => void>();

  const setChannelEnabledSpy = vi.fn((channel: AudioChannel, enabled: boolean) => {
    settings = setChannelEnabled(settings, channel, enabled);
    for (const listener of listeners) listener(settings);
  });
  const setChannelVolumeSpy = vi.fn((channel: AudioChannel, volume: number) => {
    settings = setChannelVolume(settings, channel, volume);
    for (const listener of listeners) listener(settings);
  });

  const control: AudioSettingsControl = {
    get audioSettings() {
      return settings;
    },
    setChannelEnabled: setChannelEnabledSpy,
    setChannelVolume: setChannelVolumeSpy,
    onSettingsChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };

  return {
    control,
    setChannelEnabled: setChannelEnabledSpy,
    setChannelVolume: setChannelVolumeSpy,
    pushExternal(next: AudioSettings) {
      settings = structuredClone(next);
      for (const listener of listeners) listener(settings);
    },
  };
}

function rowControls(root: FakeElement, index: number) {
  const row = root.children[index]!;
  const [label, toggle, slider, readout] = row.children;
  return { row, label: label!, toggle: toggle!, slider: slider!, readout: readout! };
}

describe("createAudioSettings", () => {
  beforeEach(() => {
    vi.stubGlobal("document", {
      createElement: () => new FakeElement(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders Master, Music, Sound FX, and Engine rows matching initial settings", () => {
    const { control } = fakeControl({
      master: { enabled: true, volume: 0.8 },
      music: { enabled: false, volume: 0.5 },
      sfx: { enabled: true, volume: 0.35 },
      engine: { enabled: true, volume: 0.65 },
    });
    const { element } = createAudioSettings(control);
    const root = element as unknown as FakeElement;

    expect(root.children).toHaveLength(4);

    const master = rowControls(root, 0);
    expect(master.label.textContent).toBe("Master");
    expect(master.toggle.getAttribute("aria-pressed")).toBe("true");
    expect(master.toggle.textContent).toBe("On");
    expect(master.slider.value).toBe("80");
    expect(master.readout.textContent).toBe("80%");

    const music = rowControls(root, 1);
    expect(music.label.textContent).toBe("Music");
    expect(music.toggle.getAttribute("aria-pressed")).toBe("false");
    expect(music.toggle.textContent).toBe("Off");
    expect(music.slider.value).toBe("50");
    expect(music.readout.textContent).toBe("Off");
    expect(music.row.getAttribute("data-muted")).toBe("true");

    const sfx = rowControls(root, 2);
    expect(sfx.label.textContent).toBe("Sound FX");
    expect(sfx.toggle.getAttribute("aria-pressed")).toBe("true");
    expect(sfx.slider.value).toBe("35");
    expect(sfx.readout.textContent).toBe("35%");

    const engine = rowControls(root, 3);
    expect(engine.label.textContent).toBe("Engine");
    expect(engine.toggle.getAttribute("aria-pressed")).toBe("true");
    expect(engine.slider.value).toBe("65");
    expect(engine.readout.textContent).toBe("65%");
  });

  it("toggles channel enabled state on button click", () => {
    const { control, setChannelEnabled } = fakeControl();
    const { element } = createAudioSettings(control);
    const root = element as unknown as FakeElement;

    const music = rowControls(root, 1);
    music.toggle.dispatch("click");
    expect(setChannelEnabled).toHaveBeenCalledWith("music", false);
    expect(music.toggle.getAttribute("aria-pressed")).toBe("false");
    expect(music.readout.textContent).toBe("Off");

    music.toggle.dispatch("click");
    expect(setChannelEnabled).toHaveBeenCalledWith("music", true);
    expect(music.toggle.getAttribute("aria-pressed")).toBe("true");
  });

  it("updates channel volume on slider input", () => {
    const { control, setChannelVolume } = fakeControl();
    const { element } = createAudioSettings(control);
    const root = element as unknown as FakeElement;

    const sfx = rowControls(root, 2);
    sfx.slider.value = "42";
    sfx.slider.dispatch("input");

    expect(setChannelVolume).toHaveBeenCalledWith("sfx", 0.42);
    expect(sfx.readout.textContent).toBe("42%");
    expect(sfx.slider.styles.get("--fill")).toBe("42%");

    const engine = rowControls(root, 3);
    engine.slider.value = "25";
    engine.slider.dispatch("input");

    expect(setChannelVolume).toHaveBeenCalledWith("engine", 0.25);
    expect(engine.readout.textContent).toBe("25%");
    expect(engine.slider.styles.get("--fill")).toBe("25%");
  });

  it("syncs external changes including master mute dimming", () => {
    const { control, pushExternal } = fakeControl();
    const { element } = createAudioSettings(control);
    const root = element as unknown as FakeElement;

    pushExternal({
      master: { enabled: false, volume: 0.7 },
      music: { enabled: true, volume: 0.6 },
      sfx: { enabled: true, volume: 0.9 },
      engine: { enabled: true, volume: 0.4 },
    });

    const master = rowControls(root, 0);
    const music = rowControls(root, 1);
    const engine = rowControls(root, 3);
    expect(master.row.getAttribute("data-muted")).toBe("true");
    expect(music.row.getAttribute("data-master-muted")).toBe("true");
    expect(engine.row.getAttribute("data-master-muted")).toBe("true");
    expect(music.slider.value).toBe("60");
    expect(music.readout.textContent).toBe("60%");
    expect(engine.slider.value).toBe("40");
    expect(engine.readout.textContent).toBe("40%");
  });

  it("stops updating and handling events after dispose, and tolerates a second dispose", () => {
    const { control, setChannelEnabled, setChannelVolume, pushExternal } = fakeControl();
    const { element, dispose } = createAudioSettings(control);
    const root = element as unknown as FakeElement;
    const master = rowControls(root, 0);

    dispose();
    master.toggle.dispatch("click");
    master.slider.value = "10";
    master.slider.dispatch("input");
    pushExternal(defaultAudioSettings(true));

    expect(setChannelEnabled).not.toHaveBeenCalled();
    expect(setChannelVolume).not.toHaveBeenCalled();
    expect(master.toggle.getAttribute("aria-pressed")).toBe("true");
    expect(() => dispose()).not.toThrow();
  });
});
