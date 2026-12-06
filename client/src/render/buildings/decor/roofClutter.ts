import { BufferGeometry, Color } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { direction, hash2, lerp, longestEdgeAngle, ringCentroid } from "../../cityMath.ts";
import { PLINTH_STONE, WALL_SURFACE, type FacadeStyle } from "../../facades.ts";
import {
  apart,
  roofUnits,
  unitQuads,
  type JointLine,
  type UnitKind,
} from "../../roofKit/clutter.ts";
import { chimneyPots, potQuads, type ChimneyTop } from "../../roofKit/pots.ts";
import type { RoofEnvelope } from "../envelope.ts";
import type { Joint } from "../plots.ts";
import { boxQuads, quadGeometry, type Quad } from "../quads.ts";
import type { RoofDeck } from "../roofShape.ts";
import { boxRing, roofBoxes } from "./roofDetail.ts";

export const VISIBLE_RISE = 22;
export const OVERLOOKED_RISE = 15;

const CHIMNEY_STACK = 1.5;
const CHIMNEY_SIZE: [number, number, number] = [0.9, CHIMNEY_STACK, 0.6];
const CHIMNEY_COLOR = new Color("#B5543F");
const CHIMNEY_SALT = 61;
const POT_SALT = 67;
const FLAT_MARGIN = 1;
const DECK_MARGIN = 0.4;
const LOW_BOX = 0.1;
const LOW_UNITS: ReadonlySet<UnitKind> = new Set(["ac", "vent"]);

export interface RoofKit {
  chimneys: number;
  pots: number;
  units: number;
}

export interface ClutterRoof {
  ring: Vec2[];
  style: FacadeStyle;
  start: number;
  top: number;
  roof: RoofEnvelope;
  joints: readonly Joint[];
  covered: boolean;
}

export interface RoofClutter {
  chimney: BufferGeometry[];
  pot: BufferGeometry[];
  aerial: BufferGeometry[];
  roofUnit: BufferGeometry[];
}

interface Stack {
  ring: Vec2[];
  top: ChimneyTop;
  quads: Quad[];
}

export function roofClutter(
  { ring, style, start, top, roof, joints, covered }: ClutterRoof,
  kit: RoofKit,
): RoofClutter {
  const parts: RoofClutter = { chimney: [], pot: [], aerial: [], roofUnit: [] };
  const inner = roof.inner;
  const deck: RoofDeck = { height: inner ? roof.crest : top, heightAt: roof.heightAt };
  const rise = deck.height - start;
  const seen = !covered && rise <= VISIBLE_RISE;
  const overlooked = rise <= OVERLOOKED_RISE;
  const boxes = roofBoxes(ring, style, top - start, inner && { rise: roof.rise, top: inner });
  const blocks = boxes
    .filter((box) => box.size[1] > LOW_BOX)
    .map((box) => boxRing(box.at, box.angle, box.size));
  const stacks = (style.roofDetail === "chimneys" ? chimneyStacks(ring, deck, start) : []).filter(
    (stack) => blocks.every((block) => apart(stack.ring, block, 0)),
  );
  for (const stack of stacks) {
    if (hash2(...stack.top.at, CHIMNEY_SALT) >= kit.chimneys) continue;
    parts.chimney.push(quadGeometry(stack.quads)!);
    if (!seen) continue;
    for (const pot of chimneyPots([stack.top]))
      if (hash2(pot.position[0], pot.position[2], POT_SALT) < kit.pots)
        parts.pot.push(quadGeometry(potQuads(pot))!);
  }
  const floor = !inner ? ring : roof.shape === "mansard" ? inner : undefined;
  if (!seen || !floor || style.kind === "gothic") return parts;
  const units = roofUnits({
    ring: floor,
    margin: inner ? DECK_MARGIN : FLAT_MARGIN,
    base: deck.height,
    keepOuts: [...stacks.map((stack) => stack.ring), ...blocks],
    joints: joints.map(({ edge, at }): JointLine => {
      const [a, b] = [ring[edge]!, ring[(edge + 1) % ring.length]!];
      return { through: [lerp(a[0], b[0], at), lerp(a[1], b[1], at)], along: direction(a, b) };
    }),
    hut: !inner && !boxes.some((box) => box.louvred),
  });
  for (const unit of units) {
    if (unit.rank >= kit.units || (LOW_UNITS.has(unit.kind) && !overlooked)) continue;
    const geometry = quadGeometry(unitQuads(unit, start))!;
    (unit.kind === "aerial" ? parts.aerial : parts.roofUnit).push(geometry);
  }
  return parts;
}

function chimneyStacks(ring: Vec2[], deck: RoofDeck, start: number): Stack[] {
  const angle = longestEdgeAngle(ring);
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const back = ring.reduce((best, point) => {
    const along = point[0] * dx + point[1] * dy;
    return along < best[0] * dx + best[1] * dy ? point : best;
  }, ring[0]!);
  const centre = ringCentroid(ring);
  const span = ring.reduce(
    (max, p) => Math.max(max, (p[0] - back[0]) * dx + (p[1] - back[1]) * dy),
    0,
  );
  return [0.2, 0.8].flatMap((t): Stack[] => {
    const along = span * t;
    const px = back[0] + dx * along;
    const py = back[1] + dy * along;
    const at: Vec2 = [px + (centre[0] - px) * 0.35, py + (centre[1] - py) * 0.35];
    const stack = boxRing(at, angle, CHIMNEY_SIZE);
    const feet = stack.map(([x, y]) => deck.heightAt(x, y));
    if (!feet.every((foot) => foot !== undefined)) return [];
    const high = deck.height + CHIMNEY_STACK;
    const { sides, top } = boxQuads(stack, feet, high, start, CHIMNEY_COLOR, WALL_SURFACE.brick);
    return [
      {
        ring: stack,
        top: { at, angle, size: [CHIMNEY_SIZE[0], CHIMNEY_SIZE[2]], top: high },
        quads: [...sides, { ...top, color: PLINTH_STONE, surface: WALL_SURFACE.stone }],
      },
    ];
  });
}
