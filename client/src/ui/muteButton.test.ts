import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MuteControl, createMuteButton } from "./muteButton.ts";

class FakeElement {
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  readonly listeners = new Map<string, Set<() => void>>();

  get className(): string {
    return this.attributes.get("class") ?? "";
  }

  set className(value: string) {
    this.setAttribute("class", value);
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  append(...nodes: FakeElement[]): void {
    this.children.push(...nodes);
  }

  replaceChildren(...nodes: FakeElement[]): void {
    this.children.length = 0;
    this.append(...nodes);
  }

  addEventListener(type: string, listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set<() => void>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  click(): void {
    for (const listener of this.listeners.get("click") ?? []) listener();
  }
}

function mount(control: MuteControl) {
  const { element, dispose } = createMuteButton(control);
  return { element: element as unknown as FakeElement, dispose };
}

function iconPaths(element: FakeElement): string[] {
  const [svg] = element.children;
  if (!svg) throw new Error("no icon rendered");
  return svg.children.map((path) => path.getAttribute("d") ?? "");
}

function fakeControl(initialMuted: boolean) {
  let playerMuted = initialMuted;
  const listeners = new Set<(muted: boolean) => void>();
  const setPlayerMuted = vi.fn((_muted: boolean) => "");
  const control: MuteControl = {
    get playerMuted() {
      return playerMuted;
    },
    setPlayerMuted,
    onMuteChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return {
    control,
    setPlayerMuted,
    changeFromOutside(muted: boolean) {
      playerMuted = muted;
      for (const listener of listeners) listener(muted);
    },
  };
}

describe("createMuteButton", () => {
  beforeEach(() => {
    vi.stubGlobal("document", {
      createElement: () => new FakeElement(),
      createElementNS: () => new FakeElement(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("with sound on", () => {
    it("shows an unpressed mute button", () => {
      const { element } = mount(fakeControl(false).control);

      expect(element.getAttribute("aria-pressed")).toBe("false");
      expect(element.getAttribute("aria-label")).toBe("Mute sound");
    });
  });

  describe("with sound off", () => {
    it("shows a pressed mute button", () => {
      const { element } = mount(fakeControl(true).control);

      expect(element.getAttribute("aria-pressed")).toBe("true");
    });
  });

  describe("when clicked with sound on", () => {
    it("mutes the player", () => {
      const { control, setPlayerMuted } = fakeControl(false);
      const { element } = mount(control);

      element.click();

      expect(setPlayerMuted).toHaveBeenCalledWith(true);
    });
  });

  describe("when clicked with sound off", () => {
    it("unmutes the player", () => {
      const { control, setPlayerMuted } = fakeControl(true);
      const { element } = mount(control);

      element.click();

      expect(setPlayerMuted).toHaveBeenCalledWith(false);
    });
  });

  describe("when the mute changes from outside", () => {
    it("updates the pressed state", () => {
      const { control, changeFromOutside } = fakeControl(false);
      const { element } = mount(control);

      changeFromOutside(true);

      expect(element.getAttribute("aria-pressed")).toBe("true");
    });

    it("swaps the icon", () => {
      const { control, changeFromOutside } = fakeControl(false);
      const { element } = mount(control);
      const soundOnIcon = iconPaths(element);

      changeFromOutside(true);

      expect(iconPaths(element)).not.toEqual(soundOnIcon);
    });
  });

  describe("when disposed", () => {
    it("ignores later outside changes", () => {
      const { control, changeFromOutside } = fakeControl(false);
      const { element, dispose } = mount(control);

      dispose();
      changeFromOutside(true);

      expect(element.getAttribute("aria-pressed")).toBe("false");
    });

    it("ignores later clicks", () => {
      const { control, setPlayerMuted } = fakeControl(false);
      const { element, dispose } = mount(control);

      dispose();
      element.click();

      expect(setPlayerMuted).not.toHaveBeenCalled();
    });

    it("tolerates a second dispose", () => {
      const { dispose } = mount(fakeControl(false).control);

      dispose();

      expect(() => dispose()).not.toThrow();
    });
  });
});
