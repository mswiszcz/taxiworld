import type { BlockadeProp, CityData, RampProp, SmashableProp, Vec2 } from "./city.ts";
import { blockadeSpan, isBlockade } from "./perimeter.ts";
import { pointInPolygon } from "./physics.ts";

export const BLOCKADE_CONE_SETBACK = 2.4;
export const BLOCKADE_CONE_SPACING = 2.6;
const CONE_STAGGER = 0.6;
const SIGN_APPROACH = 1.2;
const SIGN_KERB_OFFSET = 0.65;
const SIGN_KERB_FALLBACK = 0.35;

const round3 = (value: number): number => Math.round(value * 1000) / 1000;
const roundPoint = ([x, y]: Vec2): Vec2 => [round3(x), round3(y)];

export function blockadeConeProps(blockade: BlockadeProp): SmashableProp[] {
  const { heading, width } = blockade;
  const [a, b] = blockadeSpan(blockade);
  const cones = Math.max(2, Math.floor(width / BLOCKADE_CONE_SPACING));
  return Array.from({ length: cones }, (_, k) => {
    const t = (k + 0.5) / cones;
    const out = BLOCKADE_CONE_SETBACK + (k % 2 === 0 ? 0 : CONE_STAGGER);
    return {
      kind: "cone",
      position: roundPoint([
        a[0] + (b[0] - a[0]) * t + Math.cos(heading) * out,
        a[1] + (b[1] - a[1]) * t + Math.sin(heading) * out,
      ]),
      heading,
    };
  });
}

function insideBuilding(city: CityData, [x, y]: Vec2): boolean {
  return city.buildings.some((building) => pointInPolygon(x, y, building.footprint));
}

function onewayTravelDirection(city: CityData, ramp: RampProp): 1 | -1 | null {
  const [px, py] = ramp.position;
  const rCos = Math.cos(ramp.heading);
  const rSin = Math.sin(ramp.heading);
  let bestDist = Infinity;
  let bestOneway = false;
  let bestDot = 0;
  for (const road of city.roads) {
    if ((road.kind !== "major" && road.kind !== "minor") || road.bridge) continue;
    const maxDist = road.width / 2 + 1;
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = road.points[i]!;
      const b = road.points[i + 1]!;
      const sx = b[0] - a[0];
      const sy = b[1] - a[1];
      const len = Math.hypot(sx, sy);
      if (len < 1e-6) continue;
      const dot = (sx / len) * rCos + (sy / len) * rSin;
      if (Math.abs(dot) <= 0.7) continue;
      const t = Math.max(0, Math.min(1, ((px - a[0]) * sx + (py - a[1]) * sy) / (len * len)));
      const dist = Math.hypot(px - (a[0] + t * sx), py - (a[1] + t * sy));
      if (dist <= maxDist && dist < bestDist) {
        bestDist = dist;
        bestOneway = road.oneway === true;
        bestDot = dot;
      }
    }
  }
  if (!bestOneway) return null;
  return bestDot >= 0 ? 1 : -1;
}

function bumpSignProps(city: CityData, ramp: RampProp): SmashableProp[] {
  const cos = Math.cos(ramp.heading);
  const sin = Math.sin(ramp.heading);
  const pt = (u: number, v: number): Vec2 => [
    ramp.position[0] + u * cos - v * sin,
    ramp.position[1] + u * sin + v * cos,
  ];
  const halfL = ramp.length / 2;
  const halfW = ramp.width / 2;
  const oneway = onewayTravelDirection(city, ramp);
  const specs =
    oneway !== null
      ? (() => {
          const uOffset = -oneway * (halfL + SIGN_APPROACH);
          const faceHeading = oneway > 0 ? ramp.heading + Math.PI : ramp.heading;
          return [
            [uOffset, 1, faceHeading],
            [uOffset, -1, faceHeading],
          ] as const;
        })()
      : ([
          [-halfL - SIGN_APPROACH, 1, ramp.heading + Math.PI],
          [halfL + SIGN_APPROACH, -1, ramp.heading],
        ] as const);
  const signs: SmashableProp[] = [];
  for (const [uOffset, side, faceHeading] of specs) {
    let position = pt(uOffset, side * (halfW + SIGN_KERB_OFFSET));
    if (insideBuilding(city, position)) {
      position = pt(uOffset, side * (halfW + SIGN_KERB_FALLBACK));
      if (insideBuilding(city, position)) continue;
    }
    signs.push({ kind: "bump_sign", position: roundPoint(position), heading: faceHeading });
  }
  return signs;
}

function segmentDistance(px: number, py: number, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  const t =
    lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / lenSq));
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}

function approachClearLength(
  city: CityData,
  entry: Vec2,
  out: Vec2,
  left: Vec2,
  halfProbe: number,
  maxReach = 9,
): number {
  const drivables = city.roads.filter((road) => !road.bridge && road.kind !== "pedestrian");
  if (drivables.length === 0) return maxReach;
  for (let d = 1; d <= maxReach; d += 0.5) {
    for (const s of [-halfProbe, 0, halfProbe]) {
      const px = entry[0] + out[0] * d + left[0] * s;
      const py = entry[1] + out[1] * d + left[1] * s;
      for (const road of drivables) {
        const limit = road.width / 2 + 0.8;
        for (let i = 1; i < road.points.length; i++) {
          if (segmentDistance(px, py, road.points[i - 1]!, road.points[i]!) < limit) {
            return Math.max(4, d - 0.5);
          }
        }
      }
    }
  }
  return maxReach;
}

/** Place dense warning cones and ROAD ENDS signs in front of cantilevered jump-bridge entrances. */
function cantileverWarningProps(city: CityData): SmashableProp[] {
  const props: SmashableProp[] = [];
  for (const road of city.roads) {
    if (!road.bridge || !road.cantilever || road.points.length < 2) continue;
    const entry = road.cantilever === "end" ? road.points[0]! : road.points.at(-1)!;
    const inner = road.cantilever === "end" ? road.points[1]! : road.points.at(-2)!;
    const edx = entry[0] - inner[0];
    const edy = entry[1] - inner[1];
    const len = Math.hypot(edx, edy);
    if (len < 1e-6) continue;
    const ox = edx / len;
    const oy = edy / len;
    const lx = -oy;
    const ly = ox;
    const faceHeading = Math.atan2(oy, ox);
    const halfW = road.width / 2;
    const maxOut = approachClearLength(city, entry, [ox, oy], [lx, ly], halfW + 1.35);
    const pt = (dOut: number, side: number): Vec2 => [
      entry[0] + ox * dOut + lx * side,
      entry[1] + oy * dOut + ly * side,
    ];
    const dFront = Math.min(maxOut - 1.2, 6.2);
    for (let k = 0; k < 5; k++) {
      const u = (k / 4) * 2 - 1;
      const stagger = k % 2 === 0 ? 0 : -0.22;
      const pos = pt(dFront + stagger, u * (halfW + 0.7));
      if (!insideBuilding(city, pos)) {
        props.push({ kind: "cone", position: roundPoint(pos), heading: faceHeading });
      }
    }
    for (const dOut of [dFront * 0.68, dFront * 0.36, 1.0]) {
      for (const sSign of [-1, 1] as const) {
        const pos = pt(dOut, sSign * (halfW + 0.55));
        if (!insideBuilding(city, pos)) {
          props.push({ kind: "cone", position: roundPoint(pos), heading: faceHeading });
        }
      }
    }
    const dSign = Math.min(maxOut - 0.5, dFront + 0.8);
    for (const sSign of [-1, 1] as const) {
      let pos = pt(dSign, sSign * (halfW + 1.35));
      if (insideBuilding(city, pos)) {
        pos = pt(dSign, sSign * (halfW + 0.75));
        if (insideBuilding(city, pos)) continue;
      }
      props.push({ kind: "road_end_sign", position: roundPoint(pos), heading: faceHeading });
    }
  }
  return props;
}

export function derivedSmashableProps(city: CityData): SmashableProp[] {
  const derived: SmashableProp[] = [...cantileverWarningProps(city)];
  for (const prop of city.props) {
    if (isBlockade(prop)) derived.push(...blockadeConeProps(prop));
    else if (prop.kind === "ramp" && prop.style === "bump") {
      derived.push(...bumpSignProps(city, prop));
    }
  }
  return derived;
}
