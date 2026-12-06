import { Group, Sprite, SpriteMaterial, type Object3D } from "three";
import type { Shortcut, ShortcutGate, Vec2 } from "@taxiworld/shared";
import { Cones, type PlacedCone } from "./cones.ts";
import { toScene } from "./coords.ts";
import { arcadeLabel } from "./markers.ts";

const KICKER = "SHORTCUT";
const SIGN_LIFT = 5.4;
const SIGN_SCALE: [number, number] = [8, 2.5];
const POST = { scale: 1.6, tint: "#ffffff" };
const POST_STEP = 0.5;
const POST_SEARCH = 0.25;

export interface ShortcutSign {
  title: string;
  x: number;
  y: number;
  z: number;
}

export interface ShortcutLayout {
  signs: ShortcutSign[];
  posts: PlacedCone[];
}

type Height = (x: number, y: number) => number;

function middle({ left, right }: ShortcutGate): Vec2 {
  return [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
}

export function shortcutLayout(shortcuts: readonly Shortcut[], height: Height): ShortcutLayout {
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
  return {
    signs: shortcuts.flatMap((shortcut) =>
      [shortcut.gates[0]!, shortcut.gates.at(-1)!].map((gate) => {
        const [x, y] = middle(gate);
        return { title: shortcut.name.toUpperCase(), x, y, z: height(x, y) + SIGN_LIFT };
      }),
    ),
    posts: shortcuts.flatMap(({ gates }) =>
      gates.flatMap((gate) => [post(gate.left, middle(gate)), post(gate.right, middle(gate))]),
    ),
  };
}

export class ShortcutMarkers {
  readonly root = new Group();
  private readonly cones: Cones;
  private readonly materials = new Map<string, SpriteMaterial>();

  constructor(
    shortcuts: readonly Shortcut[],
    height: Height,
    models: ReadonlyMap<string, Object3D>,
    shadows: boolean,
  ) {
    const { signs, posts } = shortcutLayout(shortcuts, height);
    this.cones = new Cones(this.root, models, shadows);
    this.cones.draw(posts);
    for (const { title, x, y, z } of signs) {
      const material =
        this.materials.get(title) ?? new SpriteMaterial({ map: arcadeLabel(KICKER, title) });
      this.materials.set(title, material);
      const sign = new Sprite(material);
      sign.scale.set(SIGN_SCALE[0], SIGN_SCALE[1], 1);
      toScene(x, y, z, sign.position);
      this.root.add(sign);
    }
  }

  dispose(): void {
    this.cones.dispose();
    for (const material of this.materials.values()) {
      material.map?.dispose();
      material.dispose();
    }
  }
}
