import { QUICK_CHAT_IDS } from "@taxiworld/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUICK_CHAT_ICON_SHAPES, quickChatIcon } from "./quickChatIcons.ts";

class FakeSvgElement {
  readonly attrs = new Map<string, string>();
  readonly children: FakeSvgElement[] = [];
  textContent = "";

  constructor(
    readonly namespaceURI: string,
    readonly tagName: string,
  ) {}

  setAttribute(key: string, value: string): void {
    this.attrs.set(key, value);
  }

  getAttribute(key: string): string | undefined {
    return this.attrs.get(key);
  }

  append(...nodes: FakeSvgElement[]): void {
    this.children.push(...nodes);
  }
}

describe("quickChatIcons", () => {
  beforeEach(() => {
    vi.stubGlobal("document", {
      createElementNS: (ns: string, tag: string) => new FakeSvgElement(ns, tag),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("builds a distinct flat borderless cartoon SVG glyph for every quick-chat emote", () => {
    const signatures = new Set<string>();
    for (const id of QUICK_CHAT_IDS) {
      const shapes = QUICK_CHAT_ICON_SHAPES[id];
      expect(shapes.length).toBeGreaterThan(2);
      const hasBorderlessFill = shapes.some(
        (s) =>
          s.attrs.fill !== undefined && s.attrs.fill !== "none" && s.attrs.stroke === undefined,
      );
      expect(hasBorderlessFill).toBe(true);
      for (const s of shapes) {
        expect(s.attrs.stroke).not.toBe("#1b1b1f");
      }

      const svg = quickChatIcon(id, "quick-chat-glyph-svg") as unknown as FakeSvgElement;
      expect(svg.namespaceURI).toBe("http://www.w3.org/2000/svg");
      expect(svg.tagName).toBe("svg");
      expect(svg.getAttribute("viewBox")).toBe("0 0 48 48");
      expect(svg.getAttribute("class")).toBe("quick-chat-glyph-svg");
      expect(svg.getAttribute("data-emote")).toBe(id);
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.children.length).toBe(shapes.length);
      const sig = svg.children
        .map(
          (c) =>
            `${c.tagName}:${c.getAttribute("d") ?? c.getAttribute("points") ?? c.getAttribute("cx") ?? ""}:${c.textContent}`,
        )
        .join("|");
      signatures.add(sig);
    }
    expect(signatures.size).toBe(QUICK_CHAT_IDS.length);
  });
});
