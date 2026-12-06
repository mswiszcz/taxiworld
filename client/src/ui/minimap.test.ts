import type { CityData, CityEvent, Shortcut } from "@taxiworld/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Minimap, type MinimapState } from "./minimap.ts";

const EVENT_RED = "#e5484d";
const SHORTCUT_GOLD = "#ffd23f";
const INK = "#1b1b1f";

interface Stroke {
  lineWidth: number;
  strokeStyle: string;
  dash: number[];
  points: [number, number][];
}

type SourceRect = [number, number, number, number];

interface StubContext {
  strokes: Stroke[];
  draws: SourceRect[];
  dashes: number[][];
}

function stubContext(): StubContext {
  let dash: number[] = [];
  let path: [number, number][] = [];
  const state: Record<string | symbol, unknown> = {
    strokes: [],
    draws: [],
    dashes: [],
    lineWidth: 1,
    strokeStyle: "",
    beginPath: () => {
      path = [];
    },
    lineTo: (x: number, y: number) => {
      path.push([x, y]);
    },
    stroke: () => {
      (state.strokes as Stroke[]).push({
        lineWidth: state.lineWidth as number,
        strokeStyle: state.strokeStyle as string,
        dash,
        points: [...path],
      });
    },
    setLineDash: (next: number[]) => {
      dash = next;
      (state.dashes as number[][]).push(next);
    },
    drawImage: (_image: unknown, sx: number, sy: number, sw: number, sh: number) => {
      (state.draws as SourceRect[]).push([sx, sy, sw, sh]);
    },
  };
  return new Proxy(state, {
    get: (target, key) => (key in target ? target[key] : () => {}),
  }) as unknown as StubContext;
}

function stubDocument(): StubContext[] {
  const contexts: StubContext[] = [];
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  vi.stubGlobal("document", {
    createElement: () => {
      const context = stubContext();
      contexts.push(context);
      return {
        getContext: () => context,
        setAttribute: () => {},
        className: "",
        width: 0,
        height: 0,
        clientWidth: 400,
        clientHeight: 300,
      };
    },
  });
  return contexts;
}

const city = (extra: Partial<CityData> = {}): CityData =>
  ({
    bounds: { minX: 0, minY: 0, maxX: 200, maxY: 200 },
    areas: [],
    roads: [
      {
        kind: "major",
        width: 10,
        bridge: false,
        points: [
          [0, 0],
          [100, 0],
        ],
      },
    ],
    ...extra,
  }) as unknown as CityData;

const shortcut = (id: string, path: [number, number][]): Shortcut => ({
  id,
  name: id,
  path,
  gates: [],
  maxSeconds: 30,
});

const blockade = (x: number) => ({
  kind: "blockade" as const,
  position: [x, 0] as [number, number],
  heading: 0,
  width: 8,
});

const shutEvent = (): CityEvent => ({
  kind: "protest",
  street: null,
  path: [
    [10, 0],
    [90, 0],
  ],
  roadWidth: 8,
  ends: [blockade(10), blockade(90)],
  obstacles: [],
});

const roadworksEvent = (): CityEvent => ({ ...shutEvent(), kind: "roadworks" });

const endBars = (strokes: Stroke[], width = 2) =>
  strokes.filter((stroke) => stroke.lineWidth === width && stroke.strokeStyle === EVENT_RED);

const state = (): MinimapState => ({
  position: [50, 0],
  heading: 0,
  customers: [],
  stampCustomers: new Set(),
  parcels: [],
  destination: undefined,
  route: [],
  cabs: [],
  landmarks: [],
});

describe("Minimap", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("when a street is shut", () => {
    it("paints the end bars on the canvas that paints the roads", () => {
      const contexts = stubDocument();
      new Minimap(city(), [shutEvent()]);
      const [visible, roads] = contexts;
      expect(endBars(roads!.strokes)).toHaveLength(2);
      expect(endBars(visible!.strokes)).toHaveLength(0);
    });
  });

  describe.each(["full", "overlay"] as const)("with the %s map", (mode) => {
    it("paints the end bars at frame scale", () => {
      const contexts = stubDocument();
      const minimap = new Minimap(city(), [shutEvent()]);
      minimap.setMode(mode);
      minimap.draw(state());
      const layer = contexts.at(-1)!;
      expect(contexts).toHaveLength(3);
      expect(endBars(layer.strokes, 3.2)).toHaveLength(2);
    });
  });

  describe("when following with a heading", () => {
    it("samples the layer ahead of the cab", () => {
      const contexts = stubDocument();
      const minimap = new Minimap(city(), []);
      minimap.draw({ ...state(), heading: Math.PI / 2 });
      const [sx, sy, sw, sh] = contexts[0]!.draws[0]!;
      const centreColumn = 25;
      const centreRow = 55;
      expect(sx + sw / 2).toBeCloseTo(centreColumn);
      expect(sy + sh / 2).toBeCloseTo(centreRow);
    });
  });

  describe("when roadworks are underway", () => {
    it("paints a dashed stroke and no end bars", () => {
      const contexts = stubDocument();
      new Minimap(city(), [roadworksEvent()]);
      const roads = contexts[1]!;
      expect(roads.strokes.some((stroke) => stroke.dash.length > 0)).toBe(true);
      expect(endBars(roads.strokes)).toHaveLength(0);
    });
  });

  describe("when the city has shortcuts", () => {
    it("paints a dashed gold stroke per shortcut", () => {
      const contexts = stubDocument();
      new Minimap(
        city({
          shortcuts: [
            shortcut("a", [
              [20, 50],
              [120, 50],
            ]),
            shortcut("b", [
              [40, 150],
              [40, 190],
            ]),
          ],
        }),
        [],
      );
      const dashedGold = contexts[1]!.strokes.filter(
        (stroke) => stroke.strokeStyle === SHORTCUT_GOLD && stroke.dash.length > 0,
      );
      expect(dashedGold.map((stroke) => stroke.points)).toEqual([
        [
          [10, 75],
          [60, 75],
        ],
        [
          [20, 25],
          [20, 5],
        ],
      ]);
      expect(dashedGold.every((stroke) => stroke.lineWidth === 5)).toBe(true);
    });

    it("cases each dash in a wider ink line", () => {
      const contexts = stubDocument();
      const path: [number, number][] = [
        [20, 50],
        [120, 50],
      ];
      new Minimap(city({ shortcuts: [shortcut("a", path)] }), []);
      const strokes = contexts[1]!.strokes.filter((stroke) => stroke.dash.length > 0);
      expect(strokes.map(({ strokeStyle, lineWidth }) => [strokeStyle, lineWidth])).toEqual([
        [INK, 9],
        [SHORTCUT_GOLD, 5],
      ]);
      expect(strokes[0]!.points).toEqual(strokes[1]!.points);
      expect(strokes[0]!.dash).toEqual(strokes[1]!.dash);
    });
  });

  describe("when the city has no shortcuts", () => {
    it("sets no dash pattern for a shortcut", () => {
      const contexts = stubDocument();
      new Minimap(city(), []);
      expect(contexts[1]!.dashes.some((dash) => dash.length > 0)).toBe(false);
    });
  });
});
