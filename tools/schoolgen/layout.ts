import {
  FARE_STREETS,
  JUMP_COURSE,
  LESSONS,
  LESSON_ORDER,
  SCHOOL_LEVEL_ID,
  type Area,
  type Building,
  type CityData,
  type RampProp,
  type Road,
  type SmashableProp,
  type Vec2,
} from "@taxiworld/shared";
import { counterClockwise, type Rect } from "../mapgen/geometry.ts";
import { innerRect, perimeterLines } from "../mapgen/perimeter.ts";
import { buildTerrain } from "../mapgen/terrain.ts";

const BOUNDS: Rect = { minX: -200, minY: -150, maxX: 200, maxY: 150 };
const STRIP_WIDTH = 24;
const STREET_WIDTH = 10;
const SLALOM_RUN_OUT = 80;
const JUMP_LANDING_LENGTH = 100;
const COURSE_CLEARANCE = 6;

const SHEDS: readonly [minX: number, minY: number, maxX: number, maxY: number, height: number][] = [
  [20, 100, 50, 132, 8],
  [65, 104, 95, 132, 12],
  [110, 100, 140, 132, 7],
  [155, 104, 185, 132, 10],
  [130, -60, 160, -20, 9],
  [130, 20, 160, 60, 14],
  [172, -18, 188, 18, 6],
  [-190, -60, -165, -30, 8],
  [-190, 30, -165, 60, 11],
];

const SMASHABLES: readonly [kind: SmashableProp["kind"], x: number, y: number][] = [
  ["bollard", -88, -125.5],
  ["bin", -66, -94.5],
  ["bollard", -44, -125.5],
  ["bin", -22, -94.5],
  ["bollard", 0, -125.5],
  ["bin", 22, -94.5],
  ["bin", -98, 117],
  ["bollard", -92, 102.5],
  ["stall", -78, 118.5],
  ["bin", -66, 102.5],
  ["stall", -147.5, 57.5],
  ["bin", -133, 43],
  ["bin", -47, -43],
  ["stall", 67.5, -57.5],
  ["bin", 53, -43],
  ["bollard", 53, 43],
  ["bin", -33, 43],
];

function smashables(): SmashableProp[] {
  return SMASHABLES.map(([kind, x, y]) => ({ kind, position: [x, y], heading: 0 }));
}

function rectangle(minX: number, minY: number, maxX: number, maxY: number): Vec2[] {
  return counterClockwise([
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ]);
}

function road(kind: Road["kind"], width: number, points: Vec2[]): Road {
  return { kind, width, bridge: false, points };
}

function slalomStrip(): Road {
  const { start, gates } = LESSONS["drift-slalom"];
  const [startX, y] = start.position;
  return road("service", STRIP_WIDTH, [
    [startX - 10, y],
    [gates.at(-1)!.left[0] + SLALOM_RUN_OUT, y],
  ]);
}

function jumpCourse(): { roads: Road[]; ramp: RampProp; channel: Area } {
  const { start, lip, direction } = LESSONS["bridge-jump"];
  const { ramp, channel } = JUMP_COURSE;
  const cos = Math.cos(direction);
  const sin = Math.sin(direction);
  const at = (along: number, across = 0): Vec2 => [
    lip[0] + along * cos - across * sin,
    lip[1] + along * sin + across * cos,
  ];
  const runUp = (start.position[0] - lip[0]) * cos + (start.position[1] - lip[1]) * sin;
  return {
    roads: [
      road("service", STRIP_WIDTH, [at(runUp - 10), at(-ramp.length)]),
      road("service", STRIP_WIDTH, [at(channel.far), at(channel.far + JUMP_LANDING_LENGTH)]),
    ],
    ramp: { kind: "ramp", position: at(-ramp.length / 2), heading: direction, ...ramp },
    channel: {
      kind: "water",
      polygon: counterClockwise([
        at(channel.near, -channel.halfWidth),
        at(channel.far, -channel.halfWidth),
        at(channel.far, channel.halfWidth),
        at(channel.near, channel.halfWidth),
      ]),
    },
  };
}

function fareStreets(): Road[] {
  const { xs, ys } = FARE_STREETS;
  const [west, east] = [xs[0], xs.at(-1)!];
  const [south, north] = [ys[0], ys.at(-1)!];
  return [
    ...ys.map((y) =>
      road("service", STREET_WIDTH, [
        [west, y],
        [east, y],
      ]),
    ),
    ...xs.map((x) =>
      road("service", STREET_WIDTH, [
        [x, south],
        [x, north],
      ]),
    ),
  ];
}

function grown(points: readonly Vec2[], margin: number): Rect {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return {
    minX: Math.min(...xs) - margin,
    minY: Math.min(...ys) - margin,
    maxX: Math.max(...xs) + margin,
    maxY: Math.max(...ys) + margin,
  };
}

function rampCorners({ position, heading, length, width }: RampProp): Vec2[] {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  return [-1, 1].flatMap((u) =>
    [-1, 1].map((v): Vec2 => {
      const along = (u * length) / 2;
      const across = (v * width) / 2;
      return [position[0] + along * cos - across * sin, position[1] + along * sin + across * cos];
    }),
  );
}

function courseKeepouts(roads: readonly Road[], water: readonly Area[], ramp: RampProp): Rect[] {
  return [
    ...roads.map((strip) => grown(strip.points, strip.width / 2 + COURSE_CLEARANCE)),
    ...water.map((area) => grown(area.polygon, COURSE_CLEARANCE)),
    grown(rampCorners(ramp), COURSE_CLEARANCE),
  ];
}

function cuts(yard: Rect, keepouts: readonly Rect[], low: "minX" | "minY", high: "maxX" | "maxY") {
  const values = keepouts.flatMap((rect) => [rect[low], rect[high]]);
  const inside = values.filter((value) => value > yard[low] && value < yard[high]);
  return [...new Set([yard[low], ...inside, yard[high]])].sort((a, b) => a - b);
}

function plazasAround(yard: Rect, keepouts: readonly Rect[]): Area[] {
  const xs = cuts(yard, keepouts, "minX", "maxX");
  const ys = cuts(yard, keepouts, "minY", "maxY");
  const blocked = (x: number, y: number) =>
    keepouts.some((rect) => x > rect.minX && x < rect.maxX && y > rect.minY && y < rect.maxY);
  const plazas: Area[] = [];
  for (let j = 1; j < ys.length; j++) {
    const [minY, maxY] = [ys[j - 1]!, ys[j]!];
    let start: number | undefined;
    for (let i = 1; i <= xs.length; i++) {
      const open = i < xs.length && !blocked((xs[i - 1]! + xs[i]!) / 2, (minY + maxY) / 2);
      if (open && start === undefined) start = xs[i - 1]!;
      if (!open && start !== undefined) {
        plazas.push({ kind: "plaza", polygon: rectangle(start, minY, xs[i - 1]!, maxY) });
        start = undefined;
      }
    }
  }
  return plazas;
}

export function buildSchoolLevel(): CityData {
  const yard = innerRect(BOUNDS);
  const jump = jumpCourse();
  const roads = [slalomStrip(), ...jump.roads, ...fareStreets()];
  const footprints = SHEDS.map(([minX, minY, maxX, maxY]) => rectangle(minX, minY, maxX, maxY));
  const { terrain, bases } = buildTerrain(BOUNDS, () => 0, [], 1, footprints);
  const buildings: Building[] = footprints.map((footprint, index) => ({
    height: SHEDS[index]![4],
    base: bases[index]!,
    footprint,
  }));
  return {
    id: SCHOOL_LEVEL_ID,
    name: "Driving School",
    attribution: "",
    origin: { lat: 51.5, lon: -0.12 },
    bounds: BOUNDS,
    roads,
    buildings,
    areas: [...plazasAround(yard, courseKeepouts(roads, [jump.channel], jump.ramp)), jump.channel],
    landmarks: [],
    spawnPoints: LESSON_ORDER.map((lesson) => lesson.start.position),
    terrain,
    props: [jump.ramp, ...smashables()],
    perimeter: perimeterLines(yard, [], []),
    adSlots: [],
  };
}
