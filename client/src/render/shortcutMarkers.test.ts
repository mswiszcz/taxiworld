import type { Shortcut, ShortcutGate, Vec2 } from "@taxiworld/shared";
import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Texture,
  type Object3D,
} from "three";
import { describe, expect, it } from "vitest";
import { ShortcutMarkers, shortcutPosts } from "./shortcutMarkers.ts";

const height = (x: number, y: number): number => x / 100 + y / 10;

function gateAt([x, y]: Vec2): ShortcutGate {
  return { left: [x, y + 3], right: [x, y - 3] };
}

function shortcut(name: string, stops: Vec2[]): Shortcut {
  return {
    id: name.toLowerCase().replace(" ", "-"),
    name,
    path: stops,
    gates: stops.map(gateAt),
    maxSeconds: 10,
  };
}

const dash = shortcut("Jubilee Dash", [
  [0, 0],
  [100, 0],
]);
const court = shortcut("Somerset Court", [
  [200, 50],
  [250, 50],
  [300, 50],
]);

describe("shortcutPosts", () => {
  describe("without shortcuts", () => {
    it("places nothing", () => {
      expect(shortcutPosts([], height)).toEqual([]);
    });
  });

  describe("with a two-gate shortcut", () => {
    const posts = shortcutPosts([dash], height);

    it("posts both ends of each gate", () => {
      expect(posts.map(({ x, y, z }) => [x, y, z])).toEqual([
        [0, 3, height(0, 3)],
        [0, -3, height(0, -3)],
        [100, 3, height(100, 3)],
        [100, -3, height(100, -3)],
      ]);
    });
  });

  describe("with a checkpoint gate", () => {
    it("posts the checkpoint too", () => {
      const posts = shortcutPosts([court], height);
      expect(posts.map(({ x }) => x)).toEqual([200, 200, 250, 250, 300, 300]);
    });
  });

  describe("with a gate wider than its deck", () => {
    const deck = (x: number, y: number): number => (Math.abs(y) <= 1.5 ? 12 : height(x, y));
    const posts = shortcutPosts([dash], deck);

    it("stands the posts on the deck", () => {
      for (const { y, z } of posts) {
        expect(Math.abs(y)).toBeLessThanOrEqual(1.5);
        expect(z).toBe(12);
      }
    });

    it("keeps each post on its own side", () => {
      expect(posts.map(({ y }) => Math.sign(y))).toEqual([1, -1, 1, -1]);
    });
  });

  describe("with no ground above the floor before the gate middle", () => {
    const peak = (x: number, y: number): number => (x === 0 && y === 0 ? 5 : 0);

    it("stands the post at the middle", () => {
      const posts = shortcutPosts([shortcut("Peak", [[0, 0]])], peak);
      expect(posts.map(({ x, y, z }) => [x, y, z])).toEqual([
        [0, 0, 5],
        [0, 0, 5],
      ]);
    });
  });
});

describe("ShortcutMarkers", () => {
  it("draws its cones from the pack atlas", () => {
    const atlas = new Texture();
    const cone = new Group().add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    const markers = new ShortcutMarkers(
      [dash],
      height,
      new Map([["traffic_cone", cone]]),
      atlas,
      false,
    );
    const layers: Object3D[] = [];
    markers.root.traverse((object) => {
      if (object instanceof InstancedMesh) layers.push(object);
    });
    expect(
      layers.map((layer) => ((layer as InstancedMesh).material as MeshStandardMaterial).map),
    ).toEqual([atlas]);
  });
});
