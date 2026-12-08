import { BufferAttribute, BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { checkPieces, type Piece } from "./buildings/check.ts";
import type { RecordedPiece } from "./cityGeometry.ts";
import { PARAPET_DROP } from "./buildings/envelope.ts";
import { bodyHeight } from "./buildings/storeys.ts";
import { BAY_METRES, GROUND_FLOOR_METRES, storeyMetres } from "./facadeAtlas.ts";
import { NO_ATLAS, WALL_SURFACE, facadeStyle, roofSurface, type RoofShape } from "./facades.ts";
import {
  EDGE_MARGIN,
  blocksGeometry,
  exitRects,
  HAZE_BAND_RISE,
  horizonSilhouettes,
  silhouetteGeometry,
  outskirtBlocks,
  setHaze,
  type Block,
  type Rect,
  type RooflineDetail,
} from "./skyline.ts";

const bounds = { minX: -500, minY: -400, maxX: 500, maxY: 400 };

const overlaps = (a: Rect, b: Rect) =>
  a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;

describe("outskirtBlocks", () => {
  const blocks = outskirtBlocks(bounds, 300, []);

  it("fills a ring around the map", () => {
    expect(blocks.length).toBeGreaterThan(200);
  });

  it("keeps out of the playable map", () => {
    const inner = {
      minX: bounds.minX - EDGE_MARGIN,
      minY: bounds.minY - EDGE_MARGIN,
      maxX: bounds.maxX + EDGE_MARGIN,
      maxY: bounds.maxY + EDGE_MARGIN,
    };
    expect(blocks.some((block) => overlaps(block.rect, inner))).toBe(false);
  });

  it("stays within the band", () => {
    for (const { rect } of blocks) {
      expect(rect.minX).toBeGreaterThan(bounds.minX - 300 - 40);
      expect(rect.maxY).toBeLessThan(bounds.maxY + 300 + 40);
    }
  });

  it("mixes parks among buildings", () => {
    expect(blocks.some((block) => block.park)).toBe(true);
    expect(blocks.some((block) => !block.park && block.height > 10)).toBe(true);
  });

  describe("with a river leaving the map", () => {
    it("leaves the river channel open", () => {
      const water = exitRects([{ edge: "east", from: 300, to: 500 }], bounds, 300);
      const blocks = outskirtBlocks(bounds, 300, water);
      expect(blocks.some((block) => overlaps(block.rect, water[0]!))).toBe(false);
    });
  });
});

describe("exitRects", () => {
  it("extends the exit outward", () => {
    const [rect] = exitRects([{ edge: "south", from: 100, to: 300 }], bounds, 250);
    expect(rect).toEqual({ minX: -400, maxX: -200, minY: -650, maxY: -399 });
  });
});

describe("horizonSilhouettes", () => {
  it("spreads around the full circle", () => {
    const ring = horizonSilhouettes(40);
    expect(ring).toHaveLength(40);
    expect(Math.max(...ring.map((s) => s.angle))).toBeGreaterThan(Math.PI * 1.9);
  });

  describe("with any ring radius", () => {
    it("keeps tops inside the haze band", () => {
      for (const radius of [510, 660, 810]) {
        const position = silhouetteGeometry(horizonSilhouettes(90), radius, 0).getAttribute(
          "position",
        );
        for (let i = 0; i < position.count; i++) {
          expect(position.getY(i) / radius).toBeLessThanOrEqual(HAZE_BAND_RISE);
        }
      }
    });
  });
});

const DESKTOP: RooflineDetail = {
  cornices: true,
  roofShapes: true,
  roofDetail: true,
  chimneys: 1,
};
const PHONE: RooflineDetail = { cornices: true, roofShapes: true, roofDetail: false, chimneys: 0 };
const LOW: RooflineDetail = { cornices: true, roofShapes: false, roofDetail: false, chimneys: 0 };
const flat = () => 0;
const ring = ({ minX, minY, maxX, maxY }: Rect): Vec2[] => [
  [minX, minY],
  [maxX, minY],
  [maxX, maxY],
  [minX, maxY],
];
const styleOf = (block: Block) =>
  facadeStyle({ height: block.height, base: 0, footprint: ring(block.rect) });
const buildings = outskirtBlocks(bounds, 300, []).filter((block) => !block.park);
const shaped = (shape: RoofShape) =>
  buildings.find((block) => styleOf(block).roofShape === shape && block.height < 30)!;

interface Face {
  normalY: number;
  height: number;
  surface: number;
}

function faces(geometry: BufferGeometry): Face[] {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const surface = geometry.getAttribute("wallSurface");
  return Array.from({ length: position.count / 3 }, (_, k) => ({
    normalY: normal.getY(k * 3),
    height: Math.max(position.getY(k * 3), position.getY(k * 3 + 1), position.getY(k * 3 + 2)),
    surface: surface?.getX(k * 3) ?? -1,
  }));
}

const slopes = (geometry: BufferGeometry) =>
  faces(geometry).filter(({ normalY }) => normalY > 0.1 && normalY < 0.99);

function drawn(blocks: readonly Block[], detail: RooflineDetail) {
  const pieces: RecordedPiece[] = [];
  const geometry = blocksGeometry(blocks, flat, { detail, reach: Infinity }, (_, piece) =>
    pieces.push(piece),
  )!;
  return { geometry, pieces };
}

function wallTop(block: Block): number {
  const geometry = blocksGeometry([block], flat, { detail: PHONE, reach: -Infinity })!;
  return Math.max(...faces(geometry).map((face) => face.height));
}

describe("blocksGeometry roofs", () => {
  for (const shape of ["pitched", "mansard"] as const) {
    describe(`with a ${shape} style`, () => {
      it("tiles its slopes to match the style", () => {
        const block = shaped(shape);
        const surfaces = slopes(drawn([block], PHONE).geometry).map((face) => face.surface);
        expect(surfaces.length).toBeGreaterThan(0);
        expect(new Set(surfaces)).toEqual(new Set([roofSurface(styleOf(block).roof)]));
      });
    });
  }

  describe("with a flat style", () => {
    it("lays a felt deck", () => {
      const block = shaped("flat");
      const style = styleOf(block);
      const attic = PHONE.cornices && style.cornice ? PARAPET_DROP : 0;
      const top = bodyHeight(block.height, style, attic, Math.round);
      const deck = faces(drawn([block], PHONE).geometry).filter(
        ({ normalY, height }) => normalY > 0.99 && Math.abs(height - top) < 1e-3,
      );
      expect(deck.length).toBeGreaterThan(0);
      expect(deck.every((face) => face.surface === WALL_SURFACE.felt)).toBe(true);
    });
  });

  describe("with phone detail", () => {
    it("draws no chimneys", () => {
      const chimneys = (detail: RooflineDetail) =>
        drawn(buildings, detail).pieces.filter((piece) => piece.kind === "chimney");
      expect(chimneys(DESKTOP).length).toBeGreaterThan(0);
      expect(chimneys(PHONE)).toEqual([]);
    });
  });

  describe("with low detail", () => {
    const block = shaped("pitched");
    const { geometry } = drawn([block], LOW);

    it("draws a parapet, no roof shapes", () => {
      expect(faces(geometry).some(({ height }) => height > wallTop(block) + 0.1)).toBe(true);
      expect(slopes(geometry)).toEqual([]);
    });
  });

  describe("beyond the reach", () => {
    it("draws a bare deck", () => {
      const block = shaped("pitched");
      const geometry = blocksGeometry([block], flat, { detail: PHONE, reach: block.outside - 1 })!;
      expect(slopes(geometry)).toEqual([]);
      expect(Math.max(...faces(geometry).map((face) => face.height))).toBeCloseTo(wallTop(block));
    });
  });

  for (const [name, detail] of [
    ["desktop", DESKTOP],
    ["phone", PHONE],
  ] as const) {
    describe(`with ${name} detail on a slope`, () => {
      it("finds nothing loose on the roofs", () => {
        const slope = (x: number, y: number) => x * 0.04 - y * 0.03;
        const pieces: Piece[] = [];
        blocksGeometry(
          buildings,
          slope,
          { detail, reach: Infinity },
          (building, { kind, geometry }) => pieces.push({ building, kind, geometry }),
        );
        const footprints = buildings.map((block) => ring(block.rect));
        const loose = checkPieces({ pieces, footprints, terrainAt: slope }).filter(
          ({ invariant }) => ["I3", "I4", "I5"].includes(invariant),
        );
        expect(loose).toEqual([]);
      }, 20_000);
    });
  }
});

describe("outskirt wall tops", () => {
  it("end on whole storeys", () => {
    const offStorey = buildings.filter((block) => {
      const style = styleOf(block);
      const ground = style.shops ? GROUND_FLOOR_METRES : 0;
      const storey = storeyMetres(style.windows);
      const storeys = (wallTop(block) - ground) / storey;
      return Math.abs(storeys - Math.round(storeys)) > 1e-6;
    });
    expect(offStorey.length).toBe(0);
  });
});

describe("setHaze", () => {
  const at = (x: number, y: number) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array([x, 0, -y]), 3));
    setHaze(geometry, bounds, 300);
    return geometry.getAttribute("haze").getX(0);
  };

  it("leaves the edge clear", () => {
    expect(at(bounds.maxX + 10, 0)).toBe(0);
  });

  it("thickens with distance", () => {
    expect(at(0, bounds.maxY + 150)).toBeGreaterThan(at(0, bounds.maxY + 80));
  });

  it("nearly hides the far ring", () => {
    expect(at(bounds.minX - 300, 0)).toBeGreaterThan(0.85);
  });

  it("measures corners diagonally", () => {
    expect(at(bounds.maxX + 100, bounds.maxY + 100)).toBeGreaterThan(at(bounds.maxX + 100, 0));
  });
});

describe("blocksGeometry walls", () => {
  const block = (maxX: number): Block => ({
    rect: { minX: 0, minY: 0, maxX, maxY: 9 },
    height: 12,
    outside: 0,
    park: false,
    party: [],
  });
  const walls = (geometry: BufferGeometry) => {
    const normal = geometry.getAttribute("normal");
    const facade = geometry.getAttribute("facade");
    const uv = geometry.getAttribute("uv");
    return Array.from({ length: normal.count }, (_, i) => ({
      x: normal.getX(i),
      y: normal.getY(i),
      row: facade.getX(i),
      u: uv.getX(i),
    })).filter(({ y }) => Math.abs(y) < 0.1);
  };

  describe("with a wall too short for a window", () => {
    it("keeps it plain", () => {
      const geometry = blocksGeometry([block(1)], flat, { detail: PHONE, reach: -Infinity })!;
      const short = walls(geometry).filter(({ x }) => Math.abs(x) < 0.5);
      expect(short.length).toBeGreaterThan(0);
      expect(new Set(short.map(({ row }) => row))).toEqual(new Set([NO_ATLAS]));
    });
  });

  it("starts each wall on a bay edge", () => {
    const geometry = blocksGeometry([block(9)], flat, { detail: PHONE, reach: -Infinity })!;
    for (const { u } of walls(geometry))
      expect(Math.abs(u - Math.round(u / BAY_METRES) * BAY_METRES)).toBeLessThan(1e-3);
  });
});
