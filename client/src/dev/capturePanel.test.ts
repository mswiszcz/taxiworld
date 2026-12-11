import { PerspectiveCamera } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { capturePanel, type CaptureBadgeState } from "./capturePanel.ts";
import type { DevBridge, DevDirectorController, DevSceneHandle } from "./devBridge.ts";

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
  attrs: Map<string, string>;
  children: (MockNode | string)[];
  classList: {
    toggle: (name: string, force?: boolean) => void;
    add: (n: string) => void;
    remove: (n: string) => void;
  };
  parentElement: MockNode | null;
  offsetWidth: number;
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  append(...items: (MockNode | string)[]): void;
  replaceChildren(...items: (MockNode | string)[]): void;
  addEventListener(event: string, listener: (e?: unknown) => void): void;
  removeEventListener(event: string, listener: (e?: unknown) => void): void;
  remove(): void;
  getContext(): null;
  click(): void;
  dispatchChange(checked: boolean): void;
  dispatchInput(value: string): void;
}

function setupMockDom() {
  const nodes: MockNode[] = [];
  const docClasses = new Set<string>();
  const create = (tag: string): MockNode => {
    const attrs = new Map<string, string>();
    const listeners = new Map<string, ((e?: unknown) => void)[]>();
    const classes = new Set<string>();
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
      attrs,
      children: [],
      parentElement: null,
      offsetWidth: 0,
      classList: {
        toggle: (name, force) => {
          if (force ?? !classes.has(name)) classes.add(name);
          else classes.delete(name);
        },
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
      },
      setAttribute: (name, value) => attrs.set(name, value),
      getAttribute: (name) => attrs.get(name) ?? null,
      append: (...items) => {
        for (const item of items) {
          node.children.push(item);
          if (typeof item !== "string") item.parentElement = node;
        }
      },
      replaceChildren: (...items) => {
        node.children = [...items];
      },
      addEventListener: (event, fn) => {
        const list = listeners.get(event) ?? [];
        list.push(fn);
        listeners.set(event, list);
      },
      removeEventListener: (event, fn) => {
        const list = listeners.get(event);
        if (!list) return;
        const idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
      },
      remove: () => {
        node.parentElement = null;
      },
      getContext: () => null,
      click: () => {
        for (const fn of listeners.get("click") ?? []) fn({ target: node });
      },
      dispatchChange: (checked: boolean) => {
        node.checked = checked;
        for (const fn of listeners.get("change") ?? []) fn({ target: node });
      },
      dispatchInput: (value: string) => {
        node.value = value;
        for (const fn of listeners.get("input") ?? []) fn({ target: node });
      },
    };
    nodes.push(node);
    return node;
  };
  vi.stubGlobal("document", {
    createElement: create,
    createElementNS: (_ns: string, tag: string) => create(tag),
    activeElement: null,
    documentElement: {
      classList: {
        toggle: (name: string, force?: boolean) => {
          if (force ?? !docClasses.has(name)) docClasses.add(name);
          else docClasses.delete(name);
        },
      },
    },
  });
  vi.stubGlobal("window", {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    location: { origin: "http://localhost:5173" },
  });
  return { nodes, docClasses };
}

function createFakeDirectorHandle(kind: "level" | "garage" = "level") {
  let frozen = false;
  let detached = false;
  let ownsInput = false;
  let navHidden = false;
  let qualityLocked = false;
  const startGame = vi.fn(() => {
    frozen = false;
  });
  const stepFrame = vi.fn((_delta?: number) => {
    frozen = true;
    return true;
  });
  const seekFrame = vi.fn((_index: number) => {
    frozen = true;
    return true;
  });
  let historyIndex = 9;
  const historyCount = 10;

  const director: DevDirectorController = {
    get frozen() {
      return frozen;
    },
    get detached() {
      return detached;
    },
    get ownsInput() {
      return ownsInput;
    },
    get navHidden() {
      return navHidden;
    },
    setFrozen: (on) => {
      frozen = on;
    },
    stepFrame: (delta = 1) => {
      stepFrame(delta);
      historyIndex = Math.max(0, Math.min(historyCount - 1, historyIndex + delta));
      return true;
    },
    seekFrame: (index) => {
      seekFrame(index);
      historyIndex = Math.max(0, Math.min(historyCount - 1, index));
      return true;
    },
    frameHistory: () => ({
      index: historyIndex,
      count: historyCount,
      offsetSeconds: (historyIndex - (historyCount - 1)) / 60,
    }),
    setDetached: (on) => {
      detached = on;
      if (!on) ownsInput = false;
    },
    setOwnsInput: (on) => {
      ownsInput = on && detached;
    },
    setNavHidden: (on) => {
      navHidden = on;
    },
    setQualityLock: (on) => {
      qualityLocked = on;
    },
    setCameraUpdater: vi.fn(),
    startGame,
    canStartShift: () => false,
  };

  const canvas = {
    width: 1280,
    height: 720,
    parentElement: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as HTMLCanvasElement;

  const handle: DevSceneHandle = {
    kind,
    canvas,
    renderer: {} as DevSceneHandle["renderer"],
    scene: {} as DevSceneHandle["scene"],
    camera: new PerspectiveCamera(65, 16 / 9, 1, 800),
    profile: "desktop",
    director: kind === "level" ? () => director : undefined,
  };

  return {
    handle,
    director,
    startGame,
    stepFrame,
    seekFrame,
    isQualityLocked: () => qualityLocked,
  };
}

function createFakeBridge(initial?: DevSceneHandle) {
  let active = initial;
  const listeners = new Set<() => void>();
  const afterRenderListeners = new Set<(h: DevSceneHandle) => void>();
  const notify = () => {
    for (const fn of listeners) fn();
  };
  const bridge = {
    active: () => active,
    director: () => active?.director?.(),
    onChange: (fn: () => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    addAfterRender: (fn: (h: DevSceneHandle) => void) => {
      afterRenderListeners.add(fn);
      return () => afterRenderListeners.delete(fn);
    },
  } as unknown as DevBridge;

  return {
    bridge,
    setActive: (next: DevSceneHandle | undefined) => {
      active = next;
      notify();
    },
  };
}

describe("capturePanel director workflows", () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("supports Photo Freeze and Detach & Play input transitions", () => {
    vi.useFakeTimers();
    const { docClasses } = setupMockDom();
    const scene = createFakeDirectorHandle("level");
    const { bridge } = createFakeBridge(scene.handle);
    const badges: CaptureBadgeState[] = [];

    const panel = capturePanel(bridge, () => undefined, {
      onBadgeChange: (state) => badges.push(state),
    });

    // Photo Freeze freezes game, detaches camera, owns input for flying, and hides HUD.
    expect(panel.actions.photoFreeze()).toBe(true);
    expect(scene.director.frozen).toBe(true);
    expect(scene.director.detached).toBe(true);
    expect(scene.director.ownsInput).toBe(true);
    expect(docClasses.has("dev-hide-hud")).toBe(true);
    expect(scene.isQualityLocked()).toBe(true);
    expect(badges.at(-1)).toEqual({ frozen: true, detached: true, recording: false });

    // Detach & Play unfreezes/starts game while keeping camera detached in Drive Cab mode!
    expect(panel.actions.detachAndStart()).toBe(true);
    expect(scene.startGame).toHaveBeenCalledTimes(1);
    expect(scene.director.frozen).toBe(false);
    expect(scene.director.detached).toBe(true);
    expect(scene.director.ownsInput).toBe(false);

    // Flipping input mode while live + detached switches between Drive Cab and Fly Camera.
    expect(panel.actions.toggleInputMode()).toBe("camera");
    expect(scene.director.ownsInput).toBe(true);
    expect(panel.actions.toggleInputMode()).toBe("drive");
    expect(scene.director.ownsInput).toBe(false);

    // Reattaching clears detached + ownsInput cleanly.
    expect(panel.actions.toggleDetach()).toBe(false);
    expect(scene.director.detached).toBe(false);
    expect(scene.director.ownsInput).toBe(false);

    panel.actions.dispose();
    expect(docClasses.has("dev-hide-hud")).toBe(false);
  });

  it("starts Solo from garage and auto-detaches in Drive mode once the city scene registers", () => {
    vi.useFakeTimers();
    setupMockDom();
    const garage = createFakeDirectorHandle("garage");
    const city = createFakeDirectorHandle("level");
    const { bridge, setActive } = createFakeBridge(garage.handle);
    const startSolo = vi.fn();

    const panel = capturePanel(bridge, () => undefined, { startSolo });

    expect(panel.actions.detachAndStart()).toBe(true);
    expect(startSolo).toHaveBeenCalledTimes(1);

    // When Solo finishes loading and registers its LevelScene, camera auto-detaches in Drive mode.
    setActive(city.handle);
    expect(city.director.detached).toBe(true);
    expect(city.director.ownsInput).toBe(false);
    expect(city.startGame).toHaveBeenCalledTimes(1);

    panel.actions.dispose();
  });

  it("switches trailer post-processing presets and toggles post-FX cleanly", () => {
    vi.useFakeTimers();
    const { nodes } = setupMockDom();
    const scene = createFakeDirectorHandle("level");
    const { bridge } = createFakeBridge(scene.handle);

    const panel = capturePanel(bridge, () => undefined);
    expect(panel.actions.getPost().preset).toBe("arcade");
    expect(panel.actions.getPost().enabled).toBe(true);

    const dioramaBtn = nodes.find((n) => n.getAttribute("data-trailer-preset") === "diorama")!;
    dioramaBtn.click();
    expect(panel.actions.getPost().preset).toBe("diorama");
    expect(panel.actions.getPost().tiltShift).toBeGreaterThan(0.5);
    expect(dioramaBtn.getAttribute("aria-pressed")).toBe("true");

    const rawBtn = nodes.find((n) => n.getAttribute("data-trailer-preset") === "raw")!;
    rawBtn.click();
    expect(panel.actions.getPost().enabled).toBe(false);
    expect(rawBtn.getAttribute("aria-pressed")).toBe("true");

    panel.actions.dispose();
  });

  it("toggles Hide All UI class and routes -1/+1 frame stepping and scrubbing to director", () => {
    vi.useFakeTimers();
    const { nodes, docClasses } = setupMockDom();
    const scene = createFakeDirectorHandle("level");
    const { bridge } = createFakeBridge(scene.handle);

    const panel = capturePanel(bridge, () => undefined);

    // Toggle Hide All UI on & off.
    expect(panel.actions.toggleHideUi()).toBe(true);
    expect(panel.actions.isAllUiHidden()).toBe(true);
    expect(docClasses.has("dev-hide-all-ui")).toBe(true);
    expect(panel.actions.toggleHideUi()).toBe(false);
    expect(docClasses.has("dev-hide-all-ui")).toBe(false);

    // Freeze then click -1 Frame, +1 Frame, and scrub slider.
    panel.actions.toggleFreeze();
    const stepBackBtn = nodes.find((n) => n.children[0] === "-1 Frame")!;
    const stepFwdBtn = nodes.find((n) => n.children[0] === "+1 Frame")!;
    stepBackBtn.click();
    expect(scene.stepFrame).toHaveBeenCalledWith(-1);
    stepFwdBtn.click();
    expect(scene.stepFrame).toHaveBeenCalledWith(1);

    const scrubber = nodes.find((n) => n.className === "dev-scrubber__range")!;
    scrubber.dispatchInput("4");
    expect(scene.seekFrame).toHaveBeenCalledWith(4);
    expect(panel.actions.frameHistory()?.index).toBe(4);

    panel.actions.dispose();
    expect(docClasses.has("dev-hide-all-ui")).toBe(false);
  });
});
