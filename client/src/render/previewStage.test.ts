import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CAR_IDS } from "@taxiworld/shared";
import { measureCab, type CabBounds } from "./cabSize.ts";
import { carModel } from "./models/testModels.ts";
import { STOCK_SHOT, figureSpot, previewShot } from "./previewStage.ts";

const PREVIEW_ASPECT = 0.8;
const TURNS = 24;
const FIGURE_RADIUS = 0.35;

function staysInFrame(size: CabBounds): boolean {
  const { eye, target } = previewShot(size);
  const camera = new PerspectiveCamera(35, PREVIEW_ASPECT, 0.1, 100);
  camera.position.copy(eye);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  for (let turn = 0; turn < TURNS; turn++) {
    const angle = (turn / TURNS) * Math.PI * 2;
    for (let corner = 0; corner < 8; corner++) {
      const point = new Vector3(
        corner & 1 ? size.halfLength : -size.halfLength,
        corner & 2 ? size.height : 0,
        corner & 4 ? size.halfWidth : -size.halfWidth,
      )
        .applyAxisAngle(new Vector3(0, 1, 0), angle)
        .project(camera);
      if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1) return false;
    }
  }
  return true;
}

describe("previewShot", () => {
  for (const id of ["cabbie", "roadster", "hatch"] as const) {
    describe(`with the stock ${id}`, () => {
      it("keeps today's camera", async () => {
        expect(previewShot(measureCab(await carModel(id)))).toEqual(STOCK_SHOT);
      });
    });
  }

  for (const id of CAR_IDS) {
    describe(`with the ${id}`, () => {
      it("keeps the whole cab in frame", async () => {
        expect(staysInFrame(measureCab(await carModel(id)))).toBe(true);
      });
    });
  }
});

describe("figureSpot", () => {
  for (const id of ["cabbie", "roadster", "hatch"] as const) {
    describe(`with the stock ${id}`, () => {
      it("keeps today's spot by the door", async () => {
        expect(figureSpot(measureCab(await carModel(id)))).toEqual(new Vector3(0.3, 0, 1.6));
      });
    });
  }

  for (const id of CAR_IDS) {
    describe(`with the ${id}`, () => {
      it("stands clear of the body", async () => {
        const size = measureCab(await carModel(id));
        expect(figureSpot(size).z - FIGURE_RADIUS).toBeGreaterThan(size.halfWidth);
      });
    });
  }
});
