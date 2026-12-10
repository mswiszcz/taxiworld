import { CHAOS_ORB_KINDS, ITEM_IDS } from "@taxiworld/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DevPowerController } from "./devBridge.ts";
import { powerToolsPanel } from "./powerToolsPanel.ts";

interface MockNode {
  tag: string;
  className: string;
  textContent: string;
  disabled: boolean;
  isConnected: boolean;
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
      isConnected: false,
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
    };
    nodes.push(node);
    return node;
  };
  vi.stubGlobal("document", {
    createElement: create,
    createElementNS: (_ns: string, tag: string) => create(tag),
  });
  return nodes;
}

describe("powerToolsPanel", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders all superpowers, triggers or grants based on mode, and dispatches quick actions", () => {
    const nodes = setupMockDom();
    let controller: DevPowerController | undefined = {
      grant: vi.fn(),
      trigger: vi.fn(),
      spawnOrb: vi.fn(),
      triggerOrb: vi.fn(),
      clear: vi.fn(),
      fillNitro: vi.fn(),
      state: () => ({
        item: "vault",
        effects: [{ kind: "midas", remaining: 5.2 }],
        hasFare: true,
        chaosOrb: null,
      }),
    };
    const listeners = new Set<() => void>();
    const toasts: string[] = [];

    const { refresh } = powerToolsPanel(
      {
        powers: () => controller,
        onChange: (fn) => {
          listeners.add(fn);
          return () => listeners.delete(fn);
        },
      },
      (msg) => toasts.push(msg),
    );

    const powerButtons = nodes.filter((n) => n.getAttribute("data-item") !== null);
    expect(powerButtons.map((b) => b.getAttribute("data-item"))).toHaveLength(ITEM_IDS.length);
    for (const id of ITEM_IDS) {
      expect(powerButtons.some((b) => b.getAttribute("data-item") === id)).toBe(true);
    }

    const orbButtons = nodes.filter((n) => n.getAttribute("data-orb") !== null);
    expect(orbButtons.map((b) => b.getAttribute("data-orb"))).toHaveLength(CHAOS_ORB_KINDS.length);
    orbButtons.find((b) => b.getAttribute("data-orb") === "hyperLondon")!.click();
    expect(controller.spawnOrb).toHaveBeenCalledWith("hyperLondon");

    nodes.find((n) => n.children.includes("Trigger Orb Now"))!.click();
    orbButtons.find((b) => b.getAttribute("data-orb") === "pinballBomb")!.click();
    expect(controller.triggerOrb).toHaveBeenCalledWith("pinballBomb");

    const tubeExpressBtn = powerButtons.find((b) => b.getAttribute("data-item") === "tubeExpress")!;
    tubeExpressBtn.click();
    expect(controller.trigger).toHaveBeenCalledWith("tubeExpress");

    const grantToggle = nodes.find((n) => n.children.includes("Grant to Slot (Q)"))!;
    grantToggle.click();
    tubeExpressBtn.click();
    expect(controller.grant).toHaveBeenCalledWith("tubeExpress");

    const clearBtn = nodes.find((n) => n.children.includes("Clear Effects"))!;
    const nitroBtn = nodes.find((n) => n.children.includes("Fill Nitro"))!;
    clearBtn.click();
    nitroBtn.click();
    expect(controller.clear).toHaveBeenCalledOnce();
    expect(controller.fillNitro).toHaveBeenCalledOnce();

    controller = undefined;
    refresh();
    expect(tubeExpressBtn.disabled).toBe(true);
    expect(clearBtn.disabled).toBe(true);
    expect(toasts.length).toBeGreaterThanOrEqual(4);
  });
});
