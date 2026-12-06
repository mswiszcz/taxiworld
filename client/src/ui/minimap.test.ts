import type { CityData, CityEvent } from "@taxiworld/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Minimap } from "./minimap.ts";

const EVENT_RED = "#e5484d";

interface Stroke {
  lineWidth: number;
  strokeStyle: string;
  dash: number[];
}

interface StubContext {
  strokes: Stroke[];
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  beginPath(): void;
  lineTo(x: number, y: number): void;
  fill(): void;
  stroke(): void;
  setLineDash(dash: number[]): void;
}

function stubContext(): StubContext {
  let dash: number[] = [];
  const context: StubContext = {
    strokes: [],
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    beginPath: () => {},
    lineTo: () => {},
    fill: () => {},
    stroke: () => {
      context.strokes.push({
        lineWidth: context.lineWidth,
        strokeStyle: context.strokeStyle,
        dash,
      });
    },
    setLineDash: (next) => {
      dash = next;
    },
  };
  return context;
}

function stubDocument(): StubContext[] {
  const contexts: StubContext[] = [];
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

const endBars = (strokes: Stroke[]) =>
  strokes.filter((stroke) => stroke.lineWidth === 2 && stroke.strokeStyle === EVENT_RED);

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
