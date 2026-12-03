import { BufferAttribute, Color, LatheGeometry, Vector2, type BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const PROFILE = [new Vector2(0.2, 0), new Vector2(0.15, 0.4), new Vector2(0.18, 0.5)];
const SIDES = 6;
const TERRACOTTA = new Color("#B8643A");
const PAIR_SPACING = 0.45;

export function chimneyPot(): BufferGeometry {
  const geometry = new LatheGeometry(PROFILE, SIDES);
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) TERRACOTTA.toArray(colors, i * 3);
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  return geometry;
}

export function chimneyPotPair(): BufferGeometry {
  const left = chimneyPot().translate(-PAIR_SPACING / 2, 0, 0);
  const right = chimneyPot().translate(PAIR_SPACING / 2, 0, 0);
  return mergeGeometries([left, right])!;
}
