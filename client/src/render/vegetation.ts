import { Color } from "three";
import { hash2 } from "./cityMath.ts";
import type { ScatterKind } from "./scatter.ts";

export interface PropVariation {
  size: number;
  tint: Color | undefined;
}

const GROUND_COVER_KINDS = [
  "grass_tuft",
  "grass_clump",
  "flowers_yellow",
  "flowers_white",
  "fern",
  "reeds",
] as const satisfies readonly ScatterKind[];
export type SolidKind = Exclude<ScatterKind, (typeof GROUND_COVER_KINDS)[number]>;

export const GROUND_COVER: ReadonlySet<ScatterKind> = new Set(GROUND_COVER_KINDS);
export const isSolid = (kind: ScatterKind): kind is SolidKind => !GROUND_COVER.has(kind);

export const NEAR_ONLY: ReadonlySet<ScatterKind> = new Set([...GROUND_COVER, "rock", "rock_flat"]);

const TREE_KINDS = [
  "tree_round",
  "tree_tall",
  "tree_small",
  "tree_autumn",
] as const satisfies readonly ScatterKind[];

export const FOLIAGE_MODELS: ReadonlySet<string> = new Set([
  ...TREE_KINDS,
  ...TREE_KINDS.map((kind) => `${kind}_far`),
  "bush",
  "hedge",
  ...GROUND_COVER_KINDS,
]);

const HUE_TINTED: ReadonlySet<ScatterKind> = new Set([
  "tree_round",
  "tree_tall",
  "bush",
  "hedge",
  ...GROUND_COVER,
]);
const VALUE_TINTED: ReadonlySet<ScatterKind> = new Set([
  "tree_small",
  "tree_autumn",
  "rock",
  "rock_flat",
]);
const SCALED: ReadonlySet<ScatterKind> = new Set([...TREE_KINDS, "bush", ...NEAR_ONLY]);

const ACCENT_TINTED: ReadonlySet<ScatterKind> = new Set(["parasol"]);
const ACCENTS = ["#FF8A00", "#E2231A", "#1FB8B0", "#F29BB4", "#FFC21A", "#7B3FD0"].map(
  (hex) => new Color(hex),
);
const MIN_SIZE = 0.85;
const SIZE_SPAN = 0.35;
const HUE_SPAN = 0.06;
const VALUE_SPAN = 0.06;
const LEAF = new Color("#4CBB4A");
const LEAF_HSL = LEAF.getHSL({ h: 0, s: 0, l: 0 });
const SIZE_SALT = 81;
const TINT_SALT = 82;
const ACCENT_SALT = 83;

function hueTint(shift: number, target: Color): Color {
  target.setHSL((LEAF_HSL.h + shift + 1) % 1, LEAF_HSL.s, LEAF_HSL.l);
  return target.setRGB(target.r / LEAF.r, target.g / LEAF.g, target.b / LEAF.b);
}

export const instanceSize = (kind: ScatterKind, x: number, y: number): number =>
  SCALED.has(kind) ? MIN_SIZE + hash2(x, y, SIZE_SALT) * SIZE_SPAN : 1;

export function propVariation(kind: ScatterKind, x: number, y: number): PropVariation {
  const size = instanceSize(kind, x, y);
  const signed = hash2(x, y, TINT_SALT) * 2 - 1;
  if (ACCENT_TINTED.has(kind)) {
    const pick = Math.floor(hash2(x, y, ACCENT_SALT) * ACCENTS.length);
    return { size, tint: ACCENTS[pick]!.clone() };
  }
  if (HUE_TINTED.has(kind)) return { size, tint: hueTint(signed * HUE_SPAN, new Color()) };
  if (VALUE_TINTED.has(kind)) {
    return { size, tint: new Color().setScalar(1 + signed * VALUE_SPAN) };
  }
  return { size, tint: undefined };
}
