import type { CityData, CityEvent } from "@taxiworld/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Minimap, type MinimapState } from "./minimap.ts";

const EVENT_RED = "#e5484d";

interface Stroke {
  lineWidth: number;
  strokeStyle: string;
  dash: number[];
}

interface StubContext {
  strokes: Stroke[];
}

function stubContext(): StubContext {
  let dash: number[] = [];
  const state: Record<string | symbol, unknown> = {
    strokes: [],
    lineWidth: 1,
    strokeStyle: "",
    stroke: () => {
      (state.strokes as Stroke[]).push({
        lineWidth: state.lineWidth as number,
        strokeStyle: state.strokeStyle as string,
        dash,
      });
    },
    setLineDash: (next: number[]) => {
      dash = next;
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

const city = (): CityData =>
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
  }) as unknown as CityData;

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

  describe("when roadworks are underway", () => {
    it("paints a dashed stroke and no end bars", () => {
      const contexts = stubDocument();
      new Minimap(city(), [roadworksEvent()]);
      const roads = contexts[1]!;
      expect(roads.strokes.some((stroke) => stroke.dash.length > 0)).toBe(true);
      expect(endBars(roads.strokes)).toHaveLength(0);
    });
  });
});
