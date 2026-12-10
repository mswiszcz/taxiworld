import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioSettingsControl } from "../audio/audioEngine.ts";
import {
  defaultAudioSettings,
  setChannelEnabled,
  setChannelVolume,
  type AudioChannel,
  type AudioSettings,
} from "../audio/audioSettings.ts";
import { createSettingsButton } from "./settingsButton.ts";

class FakeElement {
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  readonly listeners = new Map<string, Set<(event?: unknown) => void>>();
  textContent: string | null = "";
  value = "";
  open = false;
  focused = false;
  showModalCalls = 0;
  closeCalls = 0;

  readonly style = {
    setProperty: () => {},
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
    if (name === "open") this.open = true;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name === "open") this.open = false;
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

  addEventListener(type: string, listener: (event?: unknown) => void): void {
    const set = this.listeners.get(type) ?? new Set<(event?: unknown) => void>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: (event?: unknown) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  focus(): void {
    this.focused = true;
  }

  showModal(): void {
    this.showModalCalls += 1;
    this.open = true;
  }

  close(): void {
    this.closeCalls += 1;
    this.open = false;
    this.dispatch("close");
  }

  click(): void {
    this.dispatch("click", { target: this });
  }

  dispatch(type: string, event?: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

function fakeControl() {
  let settings = defaultAudioSettings(false);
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
  return { control, listeners, setChannelEnabled: setChannelEnabledSpy };
}

function findByClass(node: FakeElement, className: string): FakeElement | undefined {
  if (node.className.split(" ").includes(className)) return node;
  for (const child of node.children) {
    const found = findByClass(child, className);
    if (found) return found;
  }
  return undefined;
}

describe("createSettingsButton", () => {
  beforeEach(() => {
    vi.stubGlobal("document", {
      createElement: () => new FakeElement(),
      createElementNS: () => new FakeElement(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders a closed settings button with dialog semantics", () => {
    const { control } = fakeControl();
    const { element, dialog } = createSettingsButton(control);
    const btn = element as unknown as FakeElement;
    const dlg = dialog as unknown as FakeElement;

    expect(btn.getAttribute("aria-label")).toBe("Settings");
    expect(btn.getAttribute("aria-haspopup")).toBe("dialog");
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(dlg.open).toBe(false);
  });

  it("opens the dialog and focuses Done when clicked", () => {
    const { control } = fakeControl();
    const { element, dialog } = createSettingsButton(control);
    const btn = element as unknown as FakeElement;
    const dlg = dialog as unknown as FakeElement;
    const done = findByClass(dlg, "settings-close")!;

    btn.click();

    expect(dlg.showModalCalls).toBe(1);
    expect(dlg.open).toBe(true);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(done.focused).toBe(true);
  });

  it("closes via Done button, backdrop click, native close event, or close()", () => {
    const { control } = fakeControl();
    const { element, dialog, close } = createSettingsButton(control);
    const btn = element as unknown as FakeElement;
    const dlg = dialog as unknown as FakeElement;
    const done = findByClass(dlg, "settings-close")!;

    btn.click();
    done.click();
    expect(dlg.open).toBe(false);
    expect(btn.getAttribute("aria-expanded")).toBe("false");

    btn.click();
    dlg.dispatch("click", { target: dlg });
    expect(dlg.open).toBe(false);
    expect(btn.getAttribute("aria-expanded")).toBe("false");

    btn.click();
    dlg.open = false;
    dlg.dispatch("close");
    expect(btn.getAttribute("aria-expanded")).toBe("false");

    btn.click();
    close();
    expect(dlg.open).toBe(false);
    expect(btn.getAttribute("aria-expanded")).toBe("false");
  });

  it("disposes listeners and nested audio controls cleanly and is idempotent", () => {
    const { control, listeners, setChannelEnabled } = fakeControl();
    const { element, dialog, dispose } = createSettingsButton(control);
    const btn = element as unknown as FakeElement;
    const dlg = dialog as unknown as FakeElement;
    const toggle = findByClass(dlg, "audio-toggle")!;

    btn.click();
    expect(listeners.size).toBe(1);

    dispose();
    expect(dlg.open).toBe(false);
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(listeners.size).toBe(0);

    btn.click();
    toggle.click();
    expect(dlg.open).toBe(false);
    expect(setChannelEnabled).not.toHaveBeenCalled();
    expect(() => dispose()).not.toThrow();
  });

  it("renders and syncs colorblind mode when provided", () => {
    const { control } = fakeControl();
    let active = false;
    const set = vi.fn((on: boolean) => {
      active = on;
    });
    const { element, dialog, dispose } = createSettingsButton(control, {
      colorblind: { get: () => active, set },
    });
    const btn = element as unknown as FakeElement;
    const dlg = dialog as unknown as FakeElement;
    const inputs: FakeElement[] = [];
    const walk = (node: FakeElement) => {
      if (node.getAttribute("name") === "settings-colorblind") inputs.push(node);
      for (const child of node.children) walk(child);
    };
    walk(dlg);
    expect(inputs).toHaveLength(2);
    const offInput = inputs[0]! as unknown as FakeElement & { checked?: boolean };
    const onInput = inputs[1]! as unknown as FakeElement & { checked?: boolean };
    expect(offInput.checked).toBe(true);
    expect(onInput.checked).toBe(false);

    onInput.dispatch("change");
    expect(set).toHaveBeenCalledWith(true);

    btn.click();
    expect(onInput.checked).toBe(true);
    expect(offInput.checked).toBe(false);

    dispose();
  });
});
