import { describe, expect, it, vi } from "vitest";
import {
  passengerIntroDetail,
  passengerIntroView,
  pendingPassengerIntros,
} from "./passengerIntro.ts";

describe("pendingPassengerIntros", () => {
  it("returns empty when rank did not increase", () => {
    expect(pendingPassengerIntros(2, 2, [])).toEqual([]);
    expect(pendingPassengerIntros(undefined, 2, [])).toEqual([]);
  });

  it("queues newly unlocked passenger types across single and multi-tier jumps", () => {
    expect(pendingPassengerIntros(1, 2, [])).toEqual(["thrill"]);
    expect(pendingPassengerIntros(1, 4, [])).toEqual(["thrill", "tourist", "group"]);
    expect(pendingPassengerIntros(1, 5, ["thrill", "group"])).toEqual(["tourist", "nervous"]);
  });
});

describe("passengerIntroView", () => {
  it("renders accent, tier reward badge, rule copy, and wires the CTA", () => {
    const elements: Array<{ tag: string; textContent: string; attrs: Map<string, string> }> = [];
    const makeElement = (tag: string) => {
      const attrs = new Map<string, string>();
      const listeners = new Map<string, Set<() => void>>();
      const node = {
        tag,
        textContent: "",
        attrs,
        children: [] as unknown[],
        setAttribute: (k: string, v: string) => attrs.set(k, v),
        getAttribute: (k: string) => attrs.get(k) ?? null,
        append: (...items: unknown[]) => {
          node.children.push(...items);
          for (const item of items) {
            if (typeof item === "string") node.textContent += item;
            else if (item && typeof item === "object" && "textContent" in item) {
              node.textContent += String((item as { textContent: string }).textContent);
            }
          }
        },
        addEventListener: (event: string, fn: () => void) => {
          const set = listeners.get(event) ?? new Set();
          set.add(fn);
          listeners.set(event, set);
        },
        removeEventListener: (event: string, fn: () => void) => {
          listeners.get(event)?.delete(fn);
        },
        click: () => {
          for (const fn of listeners.get("click") ?? []) fn();
        },
      };
      elements.push(node);
      return node;
    };

    const previousDocument = globalThis.document;
    globalThis.document = {
      createElement: (tag: string) => makeElement(tag),
      createElementNS: (_ns: string, tag: string) => makeElement(tag),
    } as unknown as Document;

    try {
      const onContinue = vi.fn();
      const view = passengerIntroView("thrill", { index: 0, total: 1, onContinue });
      expect(view.card.getAttribute("role") ?? elements.at(-1)?.attrs.get("role")).toBe("dialog");
      expect(elements.some((e) => e.textContent.includes("T2 CRUISER REWARD"))).toBe(true);
      expect(
        elements.some((e) => e.textContent.includes(passengerIntroDetail("thrill").rulePitch)),
      ).toBe(true);
      (view.focus as unknown as { click: () => void }).click();
      expect(onContinue).toHaveBeenCalledTimes(1);
      view.dispose();
    } finally {
      globalThis.document = previousDocument;
    }
  });
});
