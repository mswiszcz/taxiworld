import { Box3, Group, PerspectiveCamera, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { CAR_IDS, type CarId } from "@taxiworld/shared";
import { GARAGE_FOCI, type GarageFocus } from "../game/garageFocus.ts";
import { measureCab } from "./cabSize.ts";
import { carModel } from "./models/testModels.ts";
import {
  FULL_VIEW,
  ROOM,
  focusSubject,
  insideSafeArea,
  markCab,
  showroomFigureSpot,
  showroomLens,
  showroomShot,
  type CabMarks,
  type SafeArea,
} from "./showroomShots.ts";

const DESKTOP: SafeArea = { left: 0.22, right: 0.26, top: 0, bottom: 0.24 };
const TALL_PHONE: SafeArea = { left: 0, right: 0, top: 0, bottom: 0.55 };
const STAGES: [string, number, SafeArea][] = [
  ["a tall phone stage", 0.42, TALL_PHONE],
  ["a tall phone stage, no menus", 0.42, FULL_VIEW],
  ["a square stage", 1, DESKTOP],
  ["a square stage, no menus", 1, FULL_VIEW],
  ["a wide desktop stage", 2.4, DESKTOP],
  ["a wide desktop stage, no menus", 2.4, FULL_VIEW],
];

function corners({ min, max }: Box3): Vector3[] {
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

function shotCamera(focus: GarageFocus, cab: CabMarks, aspect: number, safe: SafeArea) {
  const { eye, target } = showroomShot(focus, cab, aspect, safe);
  const camera = new PerspectiveCamera(40, aspect, 0.1, 100);
  showroomLens(camera, aspect, safe);
  camera.position.copy(eye);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return camera;
}

const marks = new Map<CarId, CabMarks>();

beforeAll(async () => {
  for (const id of CAR_IDS) {
    const model = await carModel(id);
    marks.set(id, markCab(model, measureCab(model)));
  }
});

describe("markCab", () => {
  it("finds the cabbie's marked parts", () => {
    const cab = marks.get("cabbie")!;
    const wheel = cab.wheel.getCenter(new Vector3());
    expect(wheel.x).toBeGreaterThan(1);
    expect(Math.round(wheel.y)).toBe(0);
    expect(wheel.z).toBeLessThan(-0.5);
    expect(cab.plate.max.x).toBeLessThan(-cab.halfLength + 0.25);
    expect(cab.sign.min.y).toBeGreaterThan(1.45);
    expect(cab.seat.z).toBeGreaterThan(0.3);
    expect(Math.abs(cab.seat.x)).toBeLessThan(cab.halfLength);
  });

  describe("without marked parts", () => {
    it("falls back to the cab's bounds", () => {
      const bounds = { height: 2, halfWidth: 1, halfLength: 2.5 };
      const cab = markCab(new Group(), bounds);
      expect(cab.wheel.max.z).toBeLessThan(0);
      expect(cab.plate.min.x).toBe(-2.5);
      expect(cab.sign.max.y).toBe(2);
      expect(cab.seat.toArray()).toEqual([0.3, 0, 0.4]);
    });
  });
});

describe("showroomShot", () => {
  for (const [stage, aspect, safe] of STAGES) {
    describe(`with ${stage}`, () => {
      for (const focus of GARAGE_FOCI) {
        it(`frames every cab's ${focus}`, () => {
          for (const id of CAR_IDS) {
            const cab = marks.get(id)!;
            const camera = shotCamera(focus, cab, aspect, safe);
            expect(insideSafeArea(camera, corners(focusSubject(focus, cab)), safe), id).toBe(true);
          }
        });

        it(`keeps the ${focus} eye in the room`, () => {
          for (const id of CAR_IDS) {
            const { eye } = showroomShot(focus, marks.get(id)!, aspect, safe);
            expect(eye.y, id).toBeGreaterThan(0);
            expect(eye.y, id).toBeLessThan(ROOM.height);
            expect(Math.abs(eye.x), id).toBeLessThan(ROOM.halfLength);
            expect(Math.abs(eye.z), id).toBeLessThan(ROOM.halfWidth);
          }
        });
      }
    });
  }

  describe("with a part in focus", () => {
    const PARTS: [GarageFocus, "wheel" | "sign" | "plate"][] = [
      ["wheel", "wheel"],
      ["roof", "sign"],
      ["plate", "plate"],
    ];
    for (const [focus, part] of PARTS) {
      it(`shows the ${focus} with the body around`, () => {
        for (const id of CAR_IDS) {
          const cab = marks.get(id)!;
          const camera = shotCamera(focus, cab, 1.6, DESKTOP);
          const xs = corners(cab[part]).map((point) => point.project(camera).x);
          const share =
            (Math.max(...xs) - Math.min(...xs)) / (2 * (1 - DESKTOP.left - DESKTOP.right));
          expect(share, id).toBeGreaterThan(0.1);
          expect(share, id).toBeLessThan(0.5);
        }
      });
    }
  });

  describe("with menus covering the sides", () => {
    it("centres the cab in the free middle", () => {
      const cab = marks.get("cabbie")!;
      const camera = shotCamera("whole", cab, 1.6, DESKTOP);
      const centre = new Vector3(0, cab.height / 2, 0).project(camera);
      expect(centre.x).toBeCloseTo(-0.04, 4);
      expect(centre.y).toBeCloseTo(0.24, 4);
    });
  });

  describe("with the figure spot", () => {
    it("stands beside the driver door on every cab", () => {
      for (const id of CAR_IDS) {
        const cab = marks.get(id)!;
        const spot = showroomFigureSpot(cab);
        expect(spot.y, id).toBe(0);
        expect(spot.z, id).toBeGreaterThan(cab.halfWidth);
        expect(spot.z - cab.halfWidth, id).toBeLessThan(0.6);
        expect(spot.x, id).toBeCloseTo(cab.seat.x, 4);
        expect(Math.abs(spot.x), id).toBeLessThan(cab.halfLength);
      }
    });

    it("never stands at the rear of any cab", () => {
      for (const id of CAR_IDS) {
        const cab = marks.get(id)!;
        expect(showroomFigureSpot(cab).x, id).toBeGreaterThan(-cab.halfLength * 0.5);
      }
    });
  });

  describe("with persona foci", () => {
    it("zooms closer onto the standing character spot than the whole showroom", () => {
      const cab = marks.get("cabbie")!;
      const spot = showroomFigureSpot(cab);
      const whole = showroomShot("whole", cab, 1.6, DESKTOP);
      const persona = showroomShot("persona", cab, 1.6, DESKTOP);
      expect(persona.target.x).toBeCloseTo(spot.x, 4);
      expect(persona.target.z).toBeCloseTo(spot.z, 4);
      expect(persona.eye.distanceTo(persona.target)).toBeLessThan(
        whole.eye.distanceTo(whole.target),
      );
    });

    it("zooms closer on each edited zone in vertical body order", () => {
      const cab = marks.get("cabbie")!;
      const shotFor = (focus: GarageFocus) => showroomShot(focus, cab, 1.6, DESKTOP);
      const persona = shotFor("persona");
      const personaDist = persona.eye.distanceTo(persona.target);
      const head = shotFor("personaHead");
      const top = shotFor("personaTop");
      const bottom = shotFor("personaBottom");
      const shoes = shotFor("personaShoes");
      for (const shot of [head, top, bottom, shoes]) {
        expect(shot.eye.distanceTo(shot.target)).toBeLessThan(personaDist);
      }
      expect(head.target.y).toBeGreaterThan(top.target.y);
      expect(top.target.y).toBeGreaterThan(bottom.target.y);
      expect(bottom.target.y).toBeGreaterThan(shoes.target.y);
    });
  });
});
