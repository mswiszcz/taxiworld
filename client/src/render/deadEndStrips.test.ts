import { describe, expect, it } from "vitest";
import { Mesh, MeshBasicMaterial } from "three";
import type { BlockadeProp, CityData, Vec2 } from "@taxiworld/shared";
import {
  DeadEndStrips,
  RIBBON_BOTTOM_Y,
  STRIP_BOTTOM_Y,
  STRIP_CURTAIN_HEIGHT,
  visiblePerimeterLines,
} from "./deadEndStrips.ts";

const STRIP: BlockadeProp = {
  kind: "blockade",
  position: [40, 10],
  heading: Math.PI,
  width: 12,
};

describe("DeadEndStrips", () => {
  it("stays empty when there are no permanent blockades or flank ribbons", () => {
    const strips = new DeadEndStrips([], [], () => 0);
    expect(strips.root.children).toHaveLength(0);
    strips.dispose();
  });

  it("builds suspended yellow holo-tape, ground glow, and grounded stanchions on terrain and scrolls on animate", () => {
    const ribbon: Vec2[] = [
      [40, 16],
      [40, 34],
    ];
    const strips = new DeadEndStrips([STRIP], [ribbon], (x) => x * 0.1);
    const meshes = strips.root.children.filter((c): c is Mesh => c instanceof Mesh);
    expect(meshes).toHaveLength(4);

    // Ground height at x=40 is 4.0 m.
    const groundY = 4.0;
    const [groundMesh, curtainMesh, ribbonMesh, stanchionMesh] = meshes as [Mesh, Mesh, Mesh, Mesh];
    for (const mesh of meshes) {
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox!;
      expect(box.min.y).toBeGreaterThanOrEqual(groundY - 0.1);
      expect(box.max.y).toBeLessThanOrEqual(groundY + STRIP_CURTAIN_HEIGHT + 0.1);
    }

    // Suspended strips & flank ribbons float well above the ground.
    expect(curtainMesh.geometry.boundingBox!.min.y).toBeGreaterThan(
      groundY + STRIP_BOTTOM_Y - 0.05,
    );
    expect(ribbonMesh.geometry.boundingBox!.min.y).toBeGreaterThan(
      groundY + RIBBON_BOTTOM_Y - 0.05,
    );

    // Ground glow sits right above road surface; stanchions stand grounded up to emitter caps.
    expect(groundMesh.geometry.boundingBox!.min.y).toBeLessThanOrEqual(groundY + 0.25);
    expect(stanchionMesh.geometry.boundingBox!.min.y).toBeLessThanOrEqual(groundY + 0.05);

    strips.animate(1.25);
    const curtainMat = curtainMesh.material as MeshBasicMaterial;
    const ribbonMat = ribbonMesh.material as MeshBasicMaterial;
    expect(curtainMat.map!.offset.x).toBeGreaterThan(0);
    expect(ribbonMat.map!.offset.x).toBeGreaterThan(0);

    strips.dispose();
    expect(strips.root.children).toHaveLength(0);
  });
});

describe("visiblePerimeterLines", () => {
  it("splits cleanly at ribbon landings on rect, keeps playable flanks intact, and suppresses the sealed pocket between them", () => {
    const city: Pick<CityData, "bounds" | "perimeter" | "closureRibbons" | "roads"> = {
      bounds: { minX: -100, minY: -100, maxX: 100, maxY: 100 },
      // East side x=95 runs CCW from y=-95 to y=95 (inward normal points -X).
      perimeter: [
        [
          [95, -95],
          [95, 95],
        ],
      ],
      closureRibbons: [
        [
          [75, -12],
          [95, -20],
        ],
        [
          [75, 12],
          [95, 20],
        ],
      ],
      roads: [
        {
          name: "Sealed Branch",
          kind: "major",
          width: 12,
          bridge: false,
          points: [
            [20, 0],
            [110, 0],
          ],
        },
      ],
    };
    const pulledBlockade: BlockadeProp = {
      kind: "blockade",
      position: [75, 0],
      heading: Math.PI,
      width: 24, // spans y=-12..12 at x=75, sealed out to [95, -20] and [95, 20]
    };

    const kept = visiblePerimeterLines(city, [pulledBlockade]);
    // Exactly two playable halves: [-95 -> -20] and [20 -> 95], meeting the ribbon landings with 0 m gap!
    expect(kept).toHaveLength(2);
    expect(kept[0]![0]).toEqual([95, -95]);
    expect(kept[0]!.at(-1)).toEqual([95, -20]);
    expect(kept[1]![0]).toEqual([95, 20]);
    expect(kept[1]!.at(-1)).toEqual([95, 95]);
  });

  it("suppresses perimeter stubs enclosed between buildings and a pulled-back blockade while preserving joins next to outer blockades", () => {
    const city: Pick<CityData, "bounds" | "perimeter" | "closureRibbons" | "roads" | "buildings"> =
      {
        bounds: { minX: -100, minY: -100, maxX: 100, maxY: 100 },
        perimeter: [
          // Short gap between buildings straddling a pulled-back sealed street at y=-40.
          [
            [95, -50],
            [95, -30],
          ],
          // Segment abutting an outer blockade spanning y=-7..7 at x=95.
          [
            [95, 7],
            [95, 55],
          ],
        ],
        buildings: [
          {
            base: 0,
            height: 12,
            footprint: [
              [60, -70],
              [98, -70],
              [98, -48],
              [60, -48],
            ],
          },
          {
            base: 0,
            height: 12,
            footprint: [
              [60, -32],
              [98, -32],
              [98, -10],
              [60, -10],
            ],
          },
        ],
        roads: [
          {
            name: "Sealed Branch",
            kind: "minor",
            width: 10,
            bridge: false,
            points: [
              [20, -40],
              [110, -40],
            ],
          },
          {
            name: "Outer Road",
            kind: "major",
            width: 10,
            bridge: false,
            points: [
              [20, 0],
              [110, 0],
            ],
          },
        ],
      };
    const pulledBlockade: BlockadeProp = {
      kind: "blockade",
      position: [62, -40],
      heading: Math.PI,
      width: 18, // spans y=-49..-31 right between the two buildings
    };
    const outerBlockade: BlockadeProp = {
      kind: "blockade",
      position: [95, 0],
      heading: Math.PI,
      width: 14,
    };

    const kept = visiblePerimeterLines(city, [pulledBlockade, outerBlockade]);
    // Sealed stub [-50..-30] is completely suppressed; playable segment next to outerBlockade stays intact.
    expect(kept).toHaveLength(1);
    expect(kept[0]![0]).toEqual([95, 7]);
    expect(kept[0]!.at(-1)).toEqual([95, 55]);
  });

  it("preserves open park edges and curved grazing roads when no barrier seals off the perimeter", () => {
    const city: Pick<CityData, "bounds" | "perimeter" | "closureRibbons" | "roads"> = {
      bounds: { minX: -300, minY: -300, maxX: 300, maxY: 300 },
      // South side y=-295 runs CCW from x=-295 to x=295 (inward normal +Y).
      perimeter: [
        [
          [-260, -295],
          [260, -295],
        ],
      ],
      roads: [
        // Grazing curved bend inside the perimeter without a barrier separating it from the park edge.
        {
          name: "Curved Lane",
          kind: "minor",
          width: 8,
          bridge: false,
          points: [
            [-40, -240],
            [0, -288],
            [40, -240],
          ],
        },
      ],
    };
    const farPulledBlockade: BlockadeProp = {
      kind: "blockade",
      position: [-260, 260],
      heading: 0,
      width: 14,
    };

    const kept = visiblePerimeterLines(city, [farPulledBlockade]);
    expect(kept).toHaveLength(1);
    expect(kept[0]![0]).toEqual([-260, -295]);
    expect(kept[0]!.at(-1)).toEqual([260, -295]);
  });
});
