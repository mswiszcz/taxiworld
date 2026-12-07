import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CAR_IDS } from "@taxiworld/shared";
import { measureCab, type CabBounds } from "./cabSize.ts";
import { carModel } from "./models/testModels.ts";
import { PREVIEW_FOV, STOCK_SHOT, figureSpot, previewShot } from "./previewStage.ts";

const LANDING_ASPECTS = [443 / 553, 548 / 663, 506 / 531, 819 / 843];
const STAGES = {
  "the landing box at 1280x720": LANDING_ASPECTS[0]!,
  "the landing box at 1440x900": LANDING_ASPECTS[1]!,
  "the garage stage at 1920x1080": 326 / 769,
  "the garage stage at 1440x900": 326 / 589,
  "the garage stage on a phone": 338 / 247,
  "the landing box on a phone": 352 / 314,
  "the landing box on a phone held sideways": 228 / 360,
};
const TURNS = 24;
const FIGURE_RADIUS = 0.35;
const FIGURE_HEIGHT = 1.9;

function boxCorners(min: Vector3, max: Vector3): Vector3[] {
  return Array.from(
    { length: 8 },
    (_, corner) =>
      new Vector3(
        corner & 1 ? max.x : min.x,
        corner & 2 ? max.y : min.y,
        corner & 4 ? max.z : min.z,
      ),
  );
}

function staysInFrame(size: CabBounds, aspect: number): boolean {
  const { eye, target } = previewShot(size, aspect);
  const camera = new PerspectiveCamera(PREVIEW_FOV, aspect, 0.1, 100);
  camera.position.copy(eye);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const spot = figureSpot(size);
  const figure = new Vector3(FIGURE_RADIUS, 0, FIGURE_RADIUS);
  const corners = [
    ...boxCorners(
      new Vector3(-size.halfLength, 0, -size.halfWidth),
      new Vector3(size.halfLength, size.height, size.halfWidth),
    ),
    ...boxCorners(spot.clone().sub(figure), spot.clone().add(figure).setY(FIGURE_HEIGHT)),
  ];
  for (let turn = 0; turn < TURNS; turn++) {
    const angle = (turn / TURNS) * Math.PI * 2;
    for (const corner of corners) {
      const point = corner
        .clone()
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
      it("keeps today's camera in the landing box", async () => {
        const size = measureCab(await carModel(id));
        for (const aspect of LANDING_ASPECTS) expect(previewShot(size, aspect)).toEqual(STOCK_SHOT);
      });
    });
  }

  for (const [stage, aspect] of Object.entries(STAGES)) {
    describe(`with ${stage}`, () => {
      for (const id of CAR_IDS) {
        it(`keeps the ${id} and figure in frame`, async () => {
          expect(staysInFrame(measureCab(await carModel(id)), aspect)).toBe(true);
        });
      }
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
