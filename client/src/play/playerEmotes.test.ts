import { QUICK_CHAT_DURATION_SECONDS } from "@taxiworld/shared";
import { PerspectiveCamera } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toScene } from "../render/coords.ts";
import type { Viewport } from "./chatter.ts";
import { PlayerEmotes } from "./playerEmotes.ts";

class FakeElement {
  className = "";
  textContent = "";
  readonly style: { transform?: string } = {};
  readonly attrs = new Map<string, string>();
  readonly children: FakeElement[] = [];
  private parent: FakeElement | undefined;

  constructor(readonly tagName = "div") {}

  get firstElementChild(): FakeElement | undefined {
    return this.children[0];
  }

  setAttribute(key: string, value: string): void {
    this.attrs.set(key, value);
    if (key === "class") this.className = value;
  }

  append(...nodes: FakeElement[]): void {
    for (const child of nodes) {
      child.parent = this;
      this.children.push(child);
    }
  }

  replaceChildren(...nodes: FakeElement[]): void {
    this.children.length = 0;
    this.append(...nodes);
  }

  remove(): void {
    const siblings = this.parent?.children;
    if (siblings) siblings.splice(siblings.indexOf(this), 1);
  }
}

function viewAt(): Viewport {
  const camera = new PerspectiveCamera(60, 800 / 600, 0.5, 1000);
  camera.position.copy(toScene(-20, 0, 2));
  camera.lookAt(toScene(0, 0, 2));
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return { camera, width: 800, height: 600 };
}

describe("PlayerEmotes", () => {
  beforeEach(() => {
    vi.stubGlobal("document", {
      createElement: (tag: string) => new FakeElement(tag),
      createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows a custom SVG glyph inside a tone-emote bubble for each active player", () => {
    const emotes = new PlayerEmotes();
    const view = viewAt();

    emotes.show(1, "yoink", 1);
    emotes.show(2, "tea", 1);
    emotes.update(1.5, view, [
      { net: 1, x: 0, y: -4, z: 3 },
      { net: 2, x: 0, y: 4, z: 3 },
    ]);

    const root = emotes.root as unknown as FakeElement;
    expect(root.children).toHaveLength(2);
    expect(root.children.map((node) => node.className)).toEqual([
      "speech-bubble tone-emote",
      "speech-bubble tone-emote",
    ]);
    expect(
      root.children.map((node) => ({
        tag: node.firstElementChild?.firstElementChild?.tagName,
        emote: node.firstElementChild?.firstElementChild?.attrs.get("data-emote"),
      })),
    ).toEqual([
      { tag: "svg", emote: "yoink" },
      { tag: "svg", emote: "tea" },
    ]);
  });

  it("offsets emote bubbles beside the cab on left or right side of camera view", () => {
    const emotes = new PlayerEmotes();
    const view = viewAt();

    emotes.show(1, "yoink", 1);
    emotes.show(2, "laugh", 1);
    emotes.update(1.5, view, [
      { net: 1, x: 0, y: 0, z: 2, side: "left", sideOffset: 2 },
      { net: 2, x: 0, y: 0, z: 2, side: "right", sideOffset: 2 },
    ]);

    const root = emotes.root as unknown as FakeElement;
    expect(root.children).toHaveLength(2);
    const [leftNode, rightNode] = root.children;
    expect(leftNode?.attrs.get("data-side")).toBe("left");
    expect(rightNode?.attrs.get("data-side")).toBe("right");

    const xOf = (node: FakeElement | undefined): number => {
      const match = /translate\((-?\d+)px/.exec(node?.style.transform ?? "");
      return Number(match?.[1] ?? 0);
    };
    expect(xOf(leftNode)).toBeLessThan(view.width / 2);
    expect(xOf(rightNode)).toBeGreaterThan(view.width / 2);
  });

  it("replaces an older emote with a fresh node and expires after duration", () => {
    const emotes = new PlayerEmotes();
    const view = viewAt();

    emotes.show(1, "yoink", 1);
    emotes.update(1.2, view, [{ net: 1, x: 0, y: 0, z: 3 }]);
    const root = emotes.root as unknown as FakeElement;
    const firstNode = root.children[0];

    emotes.show(1, "fire", 2);
    emotes.update(2.2, view, [{ net: 1, x: 0, y: 0, z: 3 }]);
    expect(root.children).toHaveLength(1);
    expect(root.children[0]).not.toBe(firstNode);
    expect(root.children[0]?.firstElementChild?.firstElementChild?.attrs.get("data-emote")).toBe(
      "fire",
    );

    emotes.update(2 + QUICK_CHAT_DURATION_SECONDS + 0.1, view, [{ net: 1, x: 0, y: 0, z: 3 }]);
    expect(root.children).toHaveLength(0);
  });

  it("tracks recent emotes to prevent duplicate server echo", () => {
    const emotes = new PlayerEmotes();
    emotes.show(1, "rip", 5);
    expect(emotes.hasRecent(1, "rip", 5.2)).toBe(true);
    expect(emotes.hasRecent(1, "laugh", 5.2)).toBe(false);
    expect(emotes.hasRecent(1, "rip", 6)).toBe(false);
  });

  it("applies optional target.scale multiplier to bubble scale", () => {
    const emotes = new PlayerEmotes();
    const view = viewAt();

    emotes.show(1, "tooth", 1);
    emotes.show(2, "cry", 1);
    emotes.update(1.5, view, [
      { net: 1, x: 0, y: -2, z: 2 },
      { net: 2, x: 0, y: 2, z: 2, scale: 0.5 },
    ]);

    const root = emotes.root as unknown as FakeElement;
    expect(root.children).toHaveLength(2);
    const scaleOf = (node: FakeElement | undefined): number => {
      const match = /scale\(([\d.]+)\)/.exec(node?.style.transform ?? "");
      return Number(match?.[1] ?? 0);
    };
    const baseScale = scaleOf(root.children[0]);
    const halfScale = scaleOf(root.children[1]);
    expect(baseScale).toBeGreaterThan(0.5);
    expect(halfScale).toBeCloseTo(baseScale * 0.5, 1);
  });
});
