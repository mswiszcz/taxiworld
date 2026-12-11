import { PUBLIC_MOOD_ROTATION, type CityMood } from "@taxiworld/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DevBridge, DevMoodController, DevMoodState } from "./devBridge.ts";
import { sceneToolsPanel } from "./sceneToolsPanel.ts";

interface MockNode {
  tag: string;
  className: string;
  textContent: string;
  disabled: boolean;
  checked: boolean;
  hidden: boolean;
  value: string;
  isConnected: boolean;
  dataset: Record<string, string>;
  style: Record<string, string>;
  attrs: Map<string, string>;
  children: (MockNode | string)[];
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  append(...items: (MockNode | string)[]): void;
  replaceChildren(...items: (MockNode | string)[]): void;
  addEventListener(event: string, listener: () => void): void;
  closest?(): null;
  click(): void;
  dispatchChange(checked: boolean): void;
}

function setupMockDom(): MockNode[] {
  const nodes: MockNode[] = [];
  const create = (tag: string): MockNode => {
    const attrs = new Map<string, string>();
    const listeners = new Map<string, (() => void)[]>();
    const node: MockNode = {
      tag,
      className: "",
      textContent: "",
      disabled: false,
      checked: false,
      hidden: false,
      value: "",
      isConnected: false,
      dataset: {},
      style: {},
      attrs,
      children: [],
      setAttribute: (name, value) => attrs.set(name, value),
      getAttribute: (name) => attrs.get(name) ?? null,
      append: (...items) => node.children.push(...items),
      replaceChildren: (...items) => {
        node.children = [...items];
      },
      addEventListener: (event, fn) => {
        const list = listeners.get(event) ?? [];
        list.push(fn);
        listeners.set(event, list);
      },
      click: () => {
        for (const fn of listeners.get("click") ?? []) fn();
      },
      dispatchChange: (checked: boolean) => {
        node.checked = checked;
        for (const fn of listeners.get("change") ?? []) fn();
      },
    };
    nodes.push(node);
    return node;
  };
  vi.stubGlobal("document", {
    createElement: create,
    createElementNS: (_ns: string, tag: string) => create(tag),
  });
  vi.stubGlobal("window", {
    location: { origin: "http://localhost:5173" },
  });
  return nodes;
}

function createFakeMoodBridge(initial: DevMoodState | undefined = { mood: "sunny", rushBlend: 0 }) {
  let state: DevMoodState | undefined = initial;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  const controller: DevMoodController = {
    get: () => state!,
    set: (mood, rushBlend = state!.rushBlend) => {
      state = { mood, rushBlend };
    },
    next: () => {
      const index = PUBLIC_MOOD_ROTATION.indexOf(state!.mood);
      const next = PUBLIC_MOOD_ROTATION[(index + 1) % PUBLIC_MOOD_ROTATION.length]!;
      state = { ...state!, mood: next };
      return next;
    },
  };
  const bridge = {
    wireframe: { enabled: false },
    toggleWireframe: vi.fn(() => false),
    positionReport: vi.fn(() => undefined),
    mood: () => (state ? controller : undefined),
    setMood: (mood: CityMood, rushBlend?: number) => {
      if (!state) return undefined;
      controller.set(mood, rushBlend);
      notify();
      return controller.get();
    },
    nextMood: () => {
      if (!state) return undefined;
      const next = controller.next();
      notify();
      return next;
    },
    onChange: (fn: () => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  } as unknown as DevBridge;

  return {
    bridge,
    setState(next: DevMoodState | undefined) {
      state = next;
      notify();
    },
    getState() {
      return state;
    },
  };
}

describe("sceneToolsPanel mood rotation", () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("renders mood buttons, switches directly, cycles through PUBLIC_MOOD_ROTATION, and toggles Rush Warmth", () => {
    vi.useFakeTimers();
    const nodes = setupMockDom();
    const { bridge, getState } = createFakeMoodBridge({ mood: "sunny", rushBlend: 0 });
    const toasts: string[] = [];

    const { actions } = sceneToolsPanel(bridge, (msg) => toasts.push(msg));

    const moodButtons = nodes.filter((n) => n.getAttribute("data-mood") !== null);
    expect(moodButtons.map((b) => b.getAttribute("data-mood"))).toEqual([...PUBLIC_MOOD_ROTATION]);
    expect(
      moodButtons
        .find((b) => b.getAttribute("data-mood") === "sunny")!
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      moodButtons.find((b) => b.getAttribute("data-mood") === "wet")!.getAttribute("aria-pressed"),
    ).toBe("false");

    moodButtons.find((b) => b.getAttribute("data-mood") === "sunset")!.click();
    expect(getState()).toEqual({ mood: "sunset", rushBlend: 0 });
    expect(
      moodButtons
        .find((b) => b.getAttribute("data-mood") === "sunset")!
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      moodButtons
        .find((b) => b.getAttribute("data-mood") === "sunny")!
        .getAttribute("aria-pressed"),
    ).toBe("false");

    const nextMoodBtn = nodes.find((n) => n.children[0] === "Next Mood ")!;
    nextMoodBtn.click();
    expect(getState()?.mood).toBe("wet");
    expect(actions.nextMood()).toBe("sunny");
    expect(actions.nextMood()).toBe("sunset");

    const rushWarmthBtn = nodes.find((n) => n.children.includes("Rush Warmth"))!;
    expect(rushWarmthBtn.getAttribute("aria-pressed")).toBe("false");
    rushWarmthBtn.click();
    expect(getState()).toEqual({ mood: "sunset", rushBlend: 1 });
    expect(rushWarmthBtn.getAttribute("aria-pressed")).toBe("true");
    rushWarmthBtn.click();
    expect(getState()).toEqual({ mood: "sunset", rushBlend: 0 });
    expect(rushWarmthBtn.getAttribute("aria-pressed")).toBe("false");
    expect(toasts.length).toBeGreaterThanOrEqual(5);
  });

  it("auto-rotates every 5s when checked and stops when unchecked or when mood controller disappears", () => {
    vi.useFakeTimers();
    const nodes = setupMockDom();
    const { bridge, setState, getState } = createFakeMoodBridge({ mood: "sunny", rushBlend: 0 });

    sceneToolsPanel(bridge, () => undefined);

    const checkboxes = nodes.filter(
      (n) => n.tag === "input" && n.getAttribute("type") === "checkbox",
    );
    const autoRotateCheck = checkboxes[0]!;
    autoRotateCheck.dispatchChange(true);

    vi.advanceTimersByTime(5000);
    expect(getState()?.mood).toBe("sunset");
    vi.advanceTimersByTime(5000);
    expect(getState()?.mood).toBe("wet");

    autoRotateCheck.dispatchChange(false);
    vi.advanceTimersByTime(10000);
    expect(getState()?.mood).toBe("wet");

    autoRotateCheck.dispatchChange(true);
    setState(undefined);
    expect(autoRotateCheck.checked).toBe(false);
    expect(autoRotateCheck.disabled).toBe(true);
    for (const button of nodes.filter((n) => n.getAttribute("data-mood") !== null)) {
      expect(button.disabled).toBe(true);
    }
    expect(nodes.find((n) => n.children[0] === "Next Mood ")!.disabled).toBe(true);
    expect(nodes.find((n) => n.children.includes("Rush Warmth"))!.disabled).toBe(true);
  });
});
