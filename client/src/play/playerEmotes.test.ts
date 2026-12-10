import { QUICK_CHAT_DURATION_SECONDS, quickChatGlyph } from "@taxiworld/shared";
import { PerspectiveCamera } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toScene } from "../render/coords.ts";
import type { Viewport } from "./chatter.ts";
import { PlayerEmotes } from "./playerEmotes.ts";

class FakeElement {
  className = "";
  textContent = "";
  readonly style: { transform?: string } = {};
  readonly children: FakeElement[] = [];
  private parent: FakeElement | undefined;

  get firstElementChild(): FakeElement | undefined {
    return this.children[0];
  }

  setAttribute(): void {}

  append(child: FakeElement): void {
    child.parent = this;
    this.children.push(child);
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
    vi.stubGlobal("document", { createElement: () => new FakeElement() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows only the big glyph in a tone-emote bubble for each active player", () => {
    const emotes = new PlayerEmotes();
    const view = viewAt();

    emotes.show(1, "wave", 1);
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
    expect(root.children.map((node) => node.firstElementChild?.textContent)).toEqual([
      quickChatGlyph("wave"),
      quickChatGlyph("tea"),
    ]);
  });

  it("replaces an older emote with a fresh node and expires after duration", () => {
    const emotes = new PlayerEmotes();
    const view = viewAt();

    emotes.show(1, "wave", 1);
    emotes.update(1.2, view, [{ net: 1, x: 0, y: 0, z: 3 }]);
    const root = emotes.root as unknown as FakeElement;
    const firstNode = root.children[0];

    emotes.show(1, "fire", 2);
    emotes.update(2.2, view, [{ net: 1, x: 0, y: 0, z: 3 }]);
    expect(root.children).toHaveLength(1);
    expect(root.children[0]).not.toBe(firstNode);
    expect(root.children[0]?.firstElementChild?.textContent).toBe(quickChatGlyph("fire"));

    emotes.update(2 + QUICK_CHAT_DURATION_SECONDS + 0.1, view, [{ net: 1, x: 0, y: 0, z: 3 }]);
    expect(root.children).toHaveLength(0);
  });

  it("tracks recent emotes to prevent duplicate server echo", () => {
    const emotes = new PlayerEmotes();
    emotes.show(1, "gg", 5);
    expect(emotes.hasRecent(1, "gg", 5.2)).toBe(true);
    expect(emotes.hasRecent(1, "laugh", 5.2)).toBe(false);
    expect(emotes.hasRecent(1, "gg", 6)).toBe(false);
  });
});
