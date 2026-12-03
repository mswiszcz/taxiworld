import { BoxGeometry, type BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import type { PieceKind } from "../cityGeometry.ts";
import type { CheckInput } from "./checkStore.ts";
import { profileDefects } from "./checkProfiles.ts";

const block = (top: number): BufferGeometry =>
  new BoxGeometry(10, top, 10).translate(5, top / 2, -5);

function drawing(name: string, ...kinds: [PieceKind, number][]): [string, CheckInput] {
  return [
    name,
    {
      pieces: kinds.map(([kind, top]) => ({ building: 0, kind, geometry: block(top) })),
      footprints: [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 10],
        ],
      ],
      terrainAt: () => 0,
    },
  ];
}

const details = (drawings: [string, CheckInput][]) =>
  profileDefects(drawings).map(({ invariant, detail }) => ({ invariant, detail }));

describe("profileDefects", () => {
  describe("with the same shape on every profile", () => {
    it("finds nothing", () => {
      const shape: [PieceKind, number][] = [
        ["body", 10],
        ["roof", 12],
      ];
      expect(details([drawing("desktop", ...shape), drawing("low", ...shape)])).toEqual([]);
    });
  });

  describe("with a lower top on one profile", () => {
    it("reports the difference", () => {
      expect(details([drawing("desktop", ["body", 10]), drawing("low", ["body", 9])])).toEqual([
        { invariant: "I8", detail: "top 9.00 m on low, 10.00 m on desktop" },
      ]);
    });
  });

  describe("without the roof on one profile", () => {
    it("reports the missing piece", () => {
      const drawings = [
        drawing("desktop", ["body", 10], ["roof", 10]),
        drawing("low", ["body", 10]),
      ];
      expect(details(drawings)).toEqual([{ invariant: "I8", detail: "no roof on low" }]);
    });
  });

  describe("with detail only on one profile", () => {
    it("finds nothing", () => {
      const drawings = [
        drawing("desktop", ["body", 10], ["chimney", 10]),
        drawing("low", ["body", 10]),
      ];
      expect(details(drawings)).toEqual([]);
    });
  });
});
