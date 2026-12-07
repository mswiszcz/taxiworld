import { Group, type Object3D, type Texture } from "three";
import type { Shortcut, ShortcutGate, Vec2 } from "@taxiworld/shared";
import { Cones, type PlacedCone } from "./cones.ts";

const POST = { scale: 1.6, tint: "#ffffff" };
const POST_STEP = 0.5;
const POST_SEARCH = 0.25;

type Height = (x: number, y: number) => number;

function middle({ left, right }: ShortcutGate): Vec2 {
  return [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
}

export function shortcutPosts(shortcuts: readonly Shortcut[], height: Height): PlacedCone[] {
  const post = (end: Vec2, [mx, my]: Vec2): PlacedCone => {
    const floor = height(mx, my) - POST_STEP;
    const steps = Math.ceil(Math.hypot(mx - end[0], my - end[1]) / POST_SEARCH);
    for (let k = 0; k < steps; k++) {
      const x = end[0] + ((mx - end[0]) * k) / steps;
      const y = end[1] + ((my - end[1]) * k) / steps;
      const z = height(x, y);
      if (z >= floor) return { x, y, z, ...POST };
    }
    return { x: mx, y: my, z: height(mx, my), ...POST };
  };
  return shortcuts.flatMap(({ gates }) =>
    gates.flatMap((gate) => [post(gate.left, middle(gate)), post(gate.right, middle(gate))]),
  );
}

export class ShortcutMarkers {
  readonly root = new Group();
  private readonly cones: Cones;

  constructor(
    shortcuts: readonly Shortcut[],
    height: Height,
    models: ReadonlyMap<string, Object3D>,
    packAtlas: Texture,
    shadows: boolean,
  ) {
    this.cones = new Cones(this.root, models, packAtlas, shadows);
    this.cones.draw(shortcutPosts(shortcuts, height));
  }

  dispose(): void {
    this.cones.dispose();
  }
}
