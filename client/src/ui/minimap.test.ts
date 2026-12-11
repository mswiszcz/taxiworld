import type { CityData, CityEvent, Shortcut } from "@taxiworld/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FLAG_GLYPH } from "../game/minimapRoute.ts";
import { Minimap, type MinimapState } from "./minimap.ts";

const EVENT_RED = "#e5484d";
const BACKGROUND = "#3c4456";
const OFF_MAP = "#262b37";
const HATCH = { hatch: true };
const SHORTCUT_GOLD = "#ffd23f";
const INK = "#1b1b1f";
const CARRYING = "#3be37a";
const HUNTING = "#ffc21a";
const ROUTE_COLOURS = [CARRYING, HUNTING];
const SMALL_DISC_SIZE = 256;
const DISC_CENTRE = SMALL_DISC_SIZE / 2;
const FLAG_RIM = 4;

interface Stroke {
  lineWidth: number;
  strokeStyle: string;
  dash: number[];
  points: [number, number][];
}

type SourceRect = [number, number, number, number];
type Matrix = [number, number, number, number, number, number];

interface Draw {
  source: SourceRect;
  transform: Matrix;
}

interface Fill {
  style: unknown;
  rect?: SourceRect;
}

interface StubContext {
  strokes: Stroke[];
  draws: Draw[];
  fills: Fill[];
  dashes: number[][];
  texts: string[];
  properties: Map<string, string>;
}

interface StubCanvas {
  width: number;
  height: number;
}

function stubContext(): StubContext {
  let dash: number[] = [];
  let path: [number, number][] = [];
  let transform: Matrix = [1, 0, 0, 1, 0, 0];
  const state: Record<string | symbol, unknown> = {
    strokes: [],
    draws: [],
    fills: [],
    dashes: [],
    texts: [],
    lineWidth: 1,
    strokeStyle: "",
    fillText: (text: string) => {
      (state.texts as string[]).push(text);
    },
    measureText: (text: string) => ({ width: text.length * 8 }),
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
    setTransform: (...next: Matrix) => {
      transform = next;
    },
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createPattern: () => HATCH,
    fillRect: (x: number, y: number, w: number, h: number) => {
      (state.fills as Fill[]).push({ style: state.fillStyle, rect: [x, y, w, h] });
    },
    fill: () => {
      (state.fills as Fill[]).push({ style: state.fillStyle });
    },
    drawImage: (_image: unknown, sx: number, sy: number, sw: number, sh: number) => {
      (state.draws as Draw[]).push({ source: [sx, sy, sw, sh], transform });
    },
  };
  return new Proxy(state, {
    get: (target, key) => (key in target ? target[key] : () => {}),
  }) as unknown as StubContext;
}

function stubDocument(canvases: StubCanvas[] = []): StubContext[] {
  const contexts: StubContext[] = [];
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  vi.stubGlobal("document", {
    createElement: () => {
      const context = stubContext();
      contexts.push(context);
      const canvas = {
        getContext: () => context,
        setAttribute: () => {},
        className: "",
        width: 0,
        height: 0,
        clientWidth: 400,
        clientHeight: 300,
      };
      canvases.push(canvas);
      return canvas;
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

const EPSILON = 1e-6;

const within = ([x, y, w, h]: SourceRect, canvas: StubCanvas) =>
  x >= -EPSILON &&
  y >= -EPSILON &&
  x + w <= canvas.width + EPSILON &&
  y + h <= canvas.height + EPSILON;

const corners = ({ width, height }: StubCanvas): [number, number][] => [
  [0, 0],
  [width, 0],
  [0, height],
  [width, height],
];

const invert = ([a, b, c, d, e, f]: Matrix, [x, y]: [number, number]): [number, number] => {
  const det = a * d - b * c;
  return [(d * (x - e) - c * (y - f)) / det, (a * (y - f) - b * (x - e)) / det];
};

const covers = ([x, y, w, h]: SourceRect, [px, py]: [number, number]) =>
  px >= x - 1 && py >= y - 1 && px <= x + w + 1 && py <= y + h + 1;

const endBars = (strokes: Stroke[], width = 2) =>
  strokes.filter((stroke) => stroke.lineWidth === width && stroke.strokeStyle === EVENT_RED);

const state = (): MinimapState => ({
  position: [50, 0],
  heading: 0,
  customers: [],
  parcels: [],
  destination: undefined,
  route: [],
  routed: true,
  cabs: [],
  landmarks: [],
});

describe("Minimap", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("defaults to standard mode", () => {
    stubDocument();
    expect(new Minimap(city(), []).mode).toBe("standard");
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

  describe("with the full map", () => {
    it("paints the end bars at frame scale", () => {
      const contexts = stubDocument();
      const minimap = new Minimap(city(), [shutEvent()]);
      minimap.setMode("full");
      minimap.draw(state());
      expect(endBars(contexts.at(-1)!.strokes, 3.2)).toHaveLength(2);
    });

    it("hatches the frame around the city", () => {
      const contexts = stubDocument();
      const minimap = new Minimap(city(), []);
      minimap.setMode("full");
      minimap.draw(state());
      const [offMap, backdrop, hatch] = contexts[0]!.fills;
      expect(offMap!.style).toBe(OFF_MAP);
      expect(backdrop!.style).toBe(BACKGROUND);
      expect(backdrop!.rect![0]).toBeGreaterThan(0);
      expect(backdrop!.rect![2]).toBeLessThan(offMap!.rect![2]);
      expect(hatch!.style).toBe(HATCH);
    });
  });

  describe.each([0, 0.7, Math.PI / 2, 2.5, Math.PI, -1.2])("when heading %s", (heading) => {
    const bigCity = city({ bounds: { minX: -5000, minY: -5000, maxX: 5000, maxY: 5000 } });

    it.each(["mini", "standard", "overlay"] as const)("fills the %s disc", (mode) => {
      const canvases: StubCanvas[] = [];
      const contexts = stubDocument(canvases);
      const minimap = new Minimap(bigCity, []);
      minimap.setMode(mode);
      minimap.draw({ ...state(), position: [120, -340], heading });
      const ground = canvases[2]!;
      for (const { source } of contexts[0]!.draws) expect(within(source, ground)).toBe(true);
      const sample = contexts[2]!.draws[0]!;
      for (const corner of corners(ground)) {
        expect(covers(sample.source, invert(sample.transform, corner))).toBe(true);
      }
    });
  });

  describe("when the cab is at the city edge", () => {
    it("samples only inside the city layer", () => {
      const canvases: StubCanvas[] = [];
      const contexts = stubDocument(canvases);
      const minimap = new Minimap(city(), [], "mini");
      minimap.draw({ ...state(), position: [0, 0], heading: 0.4 });
      const [left, top, width, height] = contexts[2]!.draws[0]!.source;
      expect(left).toBe(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(left + width).toBeLessThanOrEqual(canvases[1]!.width);
      expect(top + height).toBe(canvases[1]!.height);
    });

    it("hatches the disc beyond the city", () => {
      const contexts = stubDocument();
      const minimap = new Minimap(city(), [], "mini");
      minimap.draw({ ...state(), position: [0, 0], heading: 0.4 });
      expect(contexts[2]!.fills.map((fill) => fill.style)).toEqual([OFF_MAP, BACKGROUND]);
      expect(contexts[0]!.fills.map((fill) => fill.style)).toContain(HATCH);
    });
  });

  describe("with the see-through map", () => {
    it("paints no backdrop", () => {
      const contexts = stubDocument();
      const minimap = new Minimap(city(), []);
      minimap.setMode("overlay");
      minimap.draw(state());
      const styles = [contexts[0]!, contexts[2]!].flatMap((c) => c.fills.map((f) => f.style));
      expect(styles).not.toContain(BACKGROUND);
      expect(styles).toContain(HATCH);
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

  describe("without a route", () => {
    const destination: [number, number] = [200, 0];
    const POLE = [-1.5, -20, 3, 21];

    const routeStrokes = (context: StubContext) =>
      context.strokes.filter((stroke) => ROUTE_COLOURS.includes(stroke.strokeStyle));

    const recordFills = (context: StubContext) => {
      const fills: number[][] = [];
      const visible = context as unknown as Record<string, unknown>;
      visible.fillRect = (...args: number[]) => fills.push(args);
      return fills;
    };

    describe.each(["mini", "full"] as const)("with the %s map", (mode) => {
      it("strokes no route line and still draws the flag", () => {
        const contexts = stubDocument();
        const minimap = new Minimap(city(), []);
        const fills = recordFills(contexts[0]!);
        minimap.setMode(mode);
        minimap.draw({ ...state(), destination, routed: false });
        expect(routeStrokes(contexts[0]!)).toEqual([]);
        expect(fills).toContainEqual(POLE);
      });
    });

    it("keeps the pinned flag inside the disc", () => {
      const contexts = stubDocument();
      const minimap = new Minimap(city(), []);
      const visible = contexts[0]! as unknown as Record<string, unknown>;
      const flags: [number, number][] = [];
      let at: [number, number] = [NaN, NaN];
      visible.translate = (x: number, y: number) => {
        at = [x, y];
      };
      visible.fillRect = (...args: number[]) => {
        if (args.every((value, index) => value === POLE[index])) flags.push(at);
      };
      minimap.setMode("mini");
      minimap.draw({ ...state(), destination: [50 + 2000, 0], routed: false });
      expect(routeStrokes(contexts[0]!)).toEqual([]);
      expect(flags).toHaveLength(1);
      const [x, y] = flags[0]!;
      const reach = FLAG_GLYPH.corners.map(([cx, cy]) =>
        Math.hypot(x + cx - DISC_CENTRE, y + cy - DISC_CENTRE),
      );
      expect(Math.max(...reach)).toBeCloseTo(DISC_CENTRE - FLAG_RIM);
    });

    it("keeps the straight line when the route is on", () => {
      const contexts = stubDocument();
      const minimap = new Minimap(city(), []);
      minimap.setMode("mini");
      minimap.draw({ ...state(), destination, routed: true });
      expect(routeStrokes(contexts[0]!).map((stroke) => stroke.strokeStyle)).toEqual([CARRYING]);
    });

    it("keeps minimap visible and hides only the GPS route at routeOpacity 0", () => {
      const contexts = stubDocument();
      const minimap = new Minimap(city(), [], "mini");
      const visible = contexts[0]!;
      const fills = recordFills(visible);
      minimap.draw({
        ...state(),
        destination,
        route: [destination],
        routed: true,
        routeOpacity: 0,
      });
      expect(
        visible.fills.some(
          (f) => typeof f.style === "string" && f.style.startsWith("rgba(184, 192, 200"),
        ),
      ).toBe(false);
      expect(visible.texts).not.toContain("NO GPS");
      expect(routeStrokes(visible)).toEqual([]);
      expect(fills).toContainEqual(POLE);
    });
  });

  describe("landmark visibility by mode", () => {
    const landmark = {
      name: "Big Ben",
      position: [60, 0] as [number, number],
    };
    const landmarkFills = (context: StubContext) =>
      context.fills.filter((fill) => fill.style === INK && fill.rect === undefined);

    it.each(["mini", "standard"] as const)(
      "hides standard landmarks in %s mode while keeping orbs, customers, destination, and live events",
      (mode) => {
        const contexts = stubDocument();
        const minimap = new Minimap(city(), [], mode);
        minimap.draw({
          ...state(),
          landmarks: [landmark],
          customers: [{ id: 1, x: 70, y: 0, passenger: "regular", destination: 0, stops: 1 }],
          destination: [100, 0],
          liveEvent: {
            position: [80, 0],
            sites: [
              [80, 0],
              [50, 20],
            ],
            radius: 40,
            color: "#ffd60a",
            sirens: [{ id: 1, x: 75, y: 5 }],
            fugitives: [{ net: 4, x: 85, y: -5 }],
            hotPotatoes: [{ net: 5, x: 65, y: 10, passes: 2, jackpot: 75, item: "minister" }],
            busPortals: [{ id: 1, x: 55, y: -15 }],
            tourHubs: [[90, -10]],
          },
          chaosOrb: { position: [90, 0], color: "#ec4899", live: true },
        });
        const visible = contexts[0]!;
        expect(landmarkFills(visible)).toHaveLength(0);
        expect(visible.texts).toEqual([]);
        expect(visible.fills.some((fill) => fill.style === "#ec4899")).toBe(true);
        expect(visible.fills.some((fill) => fill.style === "#22c55e")).toBe(true);
        expect(visible.fills.some((fill) => fill.style === "#ffd60a")).toBe(true);
        expect(visible.fills.some((fill) => fill.style === "#ef4444")).toBe(true);
        expect(visible.fills.some((fill) => fill.style === "#ff5722")).toBe(true);
        expect(visible.fills.some((fill) => fill.rect !== undefined && fill.style === INK)).toBe(
          true,
        );
      },
    );

    it("draws landmarks in see-through mode without names", () => {
      const contexts = stubDocument();
      const minimap = new Minimap(city(), [], "overlay");
      minimap.draw({ ...state(), landmarks: [landmark] });
      const visible = contexts[0]!;
      expect(landmarkFills(visible)).toHaveLength(1);
      expect(visible.texts).toEqual([]);
    });

    it("draws landmarks with names in full mode", () => {
      const contexts = stubDocument();
      const minimap = new Minimap(city(), [], "full");
      minimap.draw({ ...state(), landmarks: [landmark] });
      const visible = contexts[0]!;
      expect(landmarkFills(visible)).toHaveLength(1);
      expect(visible.texts).toEqual(["Big Ben"]);
    });
  });

  describe("in colorblind mode", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("draws yellow carrying route, sky-blue/magenta customers, white hazard dashes on shut roads, and revenge target ring", () => {
      const contexts = stubDocument();
      const minimap = new Minimap(city(), [shutEvent()], "mini", true);
      minimap.draw({
        ...state(),
        destination: [100, 0],
        route: [
          [0, 0],
          [100, 0],
        ],
        customers: [
          { id: 1, x: 40, y: 0, passenger: "regular", destination: 0, stops: 1 },
          { id: 2, x: 60, y: 0, passenger: "impatient", destination: 0, stops: 1 },
        ],
        cabs: [{ net: 7, x: 30, y: 0, bot: false }],
        revengeNet: 7,
      });
      const visible = contexts[0]!;
      const followLayer = contexts[1]!;
      expect(visible.strokes.some((stroke) => stroke.strokeStyle === "#ffc21a")).toBe(true);
      expect(visible.strokes.some((stroke) => stroke.strokeStyle === CARRYING)).toBe(false);
      expect(visible.fills.some((fill) => fill.style === "#38bdf8")).toBe(true);
      expect(visible.fills.some((fill) => fill.style === "#ff5a8a")).toBe(true);
      expect(visible.fills.some((fill) => fill.style === "#ff4db8")).toBe(true);
      expect(visible.strokes.some((stroke) => stroke.strokeStyle === "#ffffff")).toBe(true);
      expect(followLayer.strokes.some((stroke) => stroke.strokeStyle === "#ff4db8")).toBe(true);
      expect(followLayer.strokes.some((stroke) => stroke.strokeStyle === "#ffffff")).toBe(true);
    });

    it("rebuilds cached layers when setColorblind is toggled live", () => {
      const contexts = stubDocument();
      const minimap = new Minimap(city(), [shutEvent()], "mini", false);
      const beforeLayer = contexts[1]!;
      expect(beforeLayer.strokes.some((stroke) => stroke.strokeStyle === EVENT_RED)).toBe(true);

      minimap.setColorblind(true);
      const afterLayer = contexts.at(-1)!;
      expect(afterLayer.strokes.some((stroke) => stroke.strokeStyle === "#ff4db8")).toBe(true);
      minimap.draw({ ...state(), destination: [100, 0] });
      expect(contexts[0]!.strokes.some((stroke) => stroke.strokeStyle === "#ffc21a")).toBe(true);
    });
  });
});
