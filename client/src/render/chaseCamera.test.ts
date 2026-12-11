import { Box3, PerspectiveCamera, Ray, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHASE_FRAMINGS } from "../game/framings.ts";
import {
  ChaseCamera,
  MAX_ROLL,
  chaseRollTarget,
  fitFraming,
  type CameraDrive,
  type ChasePose,
  type RollInput,
} from "./chaseCamera.ts";
import { CameraObstacles } from "./cameraObstacles.ts";
import { BodyDynamics } from "./suspension.ts";

const CRUISE: RollInput = { forward: 15, lateral: 6, airborne: false, calm: false };
let calm = false;

beforeEach(() => {
  calm = false;
  vi.stubGlobal("window", {
    matchMedia: () => ({
      get matches() {
        return calm;
      },
    }),
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("chaseRollTarget", () => {
  it("leans out of a left turn", () => {
    expect(chaseRollTarget(CRUISE)).toBeGreaterThan(0);
  });

  it("leans the other way out of a right turn", () => {
    expect(chaseRollTarget({ ...CRUISE, lateral: -6 })).toBeLessThan(0);
  });

  it("caps the lean at 4 degrees", () => {
    expect(chaseRollTarget({ ...CRUISE, lateral: 50 })).toBeCloseTo(MAX_ROLL);
    expect(chaseRollTarget({ ...CRUISE, lateral: -50 })).toBeCloseTo(-MAX_ROLL);
  });

  it("grows with lateral acceleration", () => {
    expect(chaseRollTarget({ ...CRUISE, lateral: 1.5 })).toBeLessThan(
      chaseRollTarget({ ...CRUISE, lateral: 3 }),
    );
  });

  it("stays level when driving straight", () => {
    expect(chaseRollTarget({ ...CRUISE, lateral: 0 })).toBe(0);
  });

  it("stays level at walking pace", () => {
    expect(chaseRollTarget({ ...CRUISE, forward: 2, lateral: 20 })).toBe(0);
  });

  it("fades in from low speed without jitter", () => {
    const slow = chaseRollTarget({ ...CRUISE, forward: 6 });
    const fast = chaseRollTarget({ ...CRUISE, forward: 12 });
    expect(slow).toBeGreaterThan(0);
    expect(slow).toBeLessThan(fast);
  });

  it("stays level when airborne", () => {
    expect(chaseRollTarget({ ...CRUISE, airborne: true })).toBe(0);
  });

  it("stays level when reversing", () => {
    expect(chaseRollTarget({ ...CRUISE, forward: -15 })).toBe(0);
  });

  it("stays level with reduced motion", () => {
    expect(chaseRollTarget({ ...CRUISE, calm: true })).toBe(0);
  });
});

describe("fitFraming", () => {
  const close = CHASE_FRAMINGS.close;

  it("keeps the framing for stock heights", () => {
    for (const height of [1.6, 1.85, 2.05]) {
      expect(fitFraming(close, height)).toEqual({ framing: close, pivotHeight: 1.5, raise: 2.2 });
    }
  });

  describe("with a taller cab", () => {
    const fit = fitFraming(close, 3.075);

    it("backs off in proportion", () => {
      expect(fit.framing.distance).toBeCloseTo(close.distance * 1.5);
      expect(fit.pivotHeight).toBeCloseTo(2.25);
    });

    it("looks down over the roof more steeply", () => {
      expect(fit.framing.height / fit.framing.distance).toBeGreaterThan(
        close.height / close.distance,
      );
    });
  });

  describe("with a smaller cab", () => {
    it("closes in", () => {
      const fit = fitFraming(close, 1.4);
      expect(fit.framing.distance).toBeLessThan(close.distance);
      expect(fit.framing.height).toBeLessThan(close.height);
    });
  });
});

describe("ChaseCamera over a tall cab", () => {
  interface Cab {
    halfLength: number;
    halfWidth: number;
    height: number;
  }
  interface Scene {
    wall?: number;
    speed?: number;
  }
  const HACKNEY: Cab = { halfLength: 2.48, halfWidth: 1.15, height: 2.07 };
  const TALL_CABS: Record<string, Cab> = {
    "double decker": { halfLength: 2.96, halfWidth: 1.36, height: 3.47 },
    "ninety-nine van": { halfLength: 2.56, halfWidth: 1.36, height: 3.66 },
  };
  const SCENES: Record<string, Scene> = {
    "when standing still": {},
    "when at speed": { speed: 40 },
    "with a wall close behind": { wall: 1.5 },
  };

  function view({ halfLength, halfWidth, height }: Cab, { wall, speed = 0 }: Scene) {
    const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 1000);
    const behind = -halfLength - (wall ?? 0);
    const walls =
      wall === undefined
        ? undefined
        : new CameraObstacles([{ ax: behind, ay: -30, bx: behind, by: 30, bottom: 0, top: 30 }]);
    const chase = new ChaseCamera(camera, () => 0, walls);
    chase.fit(height);
    const drive: CameraDrive = { speed, forward: speed, lateral: 0 };
    for (let frame = 0; frame < 300; frame++) {
      chase.update({ x: 0, y: 0, z: 0, heading: 0 }, drive, 1 / 60);
    }
    camera.updateMatrixWorld();
    const body = new Box3(
      new Vector3(-halfLength, 0, -halfWidth),
      new Vector3(halfLength, height, halfWidth),
    );
    const screen = new Box3();
    for (let corner = 0; corner < 8; corner++) {
      const point = new Vector3(
        corner & 1 ? body.max.x : body.min.x,
        corner & 2 ? body.max.y : body.min.y,
        corner & 4 ? body.max.z : body.min.z,
      );
      screen.expandByPoint(point.project(camera).clampScalar(-1, 1).setZ(0));
    }
    const size = screen.getSize(new Vector3());
    return { share: (size.x * size.y) / 4, road: firstRoad(camera, body, halfLength) };
  }

  function firstRoad(camera: PerspectiveCamera, body: Box3, nose: number): number {
    const hit = new Vector3();
    for (let ahead = 0; ahead <= 120; ahead += 0.5) {
      const ground = new Vector3(nose + ahead, 0, 0);
      const onScreen = ground.clone().project(camera);
      if (Math.abs(onScreen.x) > 1 || Math.abs(onScreen.y) > 1) continue;
      const toGround = ground.clone().sub(camera.position);
      const blocked = new Ray(camera.position, toGround.clone().normalize()).intersectBox(
        body,
        hit,
      );
      if (!blocked || camera.position.distanceTo(hit) >= toGround.length()) return ahead;
    }
    return Infinity;
  }

  for (const [name, cab] of Object.entries(TALL_CABS)) {
    describe(`with the ${name}`, () => {
      for (const [when, scene] of Object.entries(SCENES)) {
        describe(when, () => {
          it("fills no more than the Hackney", () => {
            expect(view(cab, scene).share).toBeLessThanOrEqual(view(HACKNEY, scene).share * 1.2);
          });

          it("shows the road close ahead", () => {
            expect(view(cab, scene).road).toBeLessThanOrEqual(view(HACKNEY, scene).road * 1.5);
          });
        });
      }
    });
  }
});

describe("ChaseCamera roll", () => {
  const turning = (t: number): ChasePose => ({ x: 0, y: 0, z: 0, heading: 1.2 * t });
  const straight: (t: number) => ChasePose = () => ({ x: 0, y: 0, z: 0, heading: 0 });
  const TICK = 1 / 30;

  function horizonAfter(
    seconds: number,
    pose: (t: number) => ChasePose,
    { forward = 15, airborne = false, repeat = 1 } = {},
  ) {
    const camera = new PerspectiveCamera(50, 1, 1, 1000);
    const chase = new ChaseCamera(camera);
    const suspension = new BodyDynamics();
    const drive: CameraDrive = { speed: Math.abs(forward), forward, lateral: 0 };
    const dt = TICK / repeat;
    for (let t = 0; t < seconds; t += TICK) {
      const { heading } = pose(t);
      for (let frame = 0; frame < repeat; frame++) {
        suspension.update({ forward, heading, z: 0, airborne, drifting: false }, dt);
        drive.lateral = suspension.lateralAccel;
        chase.update(pose(t), drive, dt, airborne);
      }
    }
    const horizon = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion.clone().invert());
    return horizon.x;
  }

  it("when cornering tilts the horizon against the turn", () => {
    expect(horizonAfter(2, turning)).toBeLessThan(-0.01);
  });

  it("when driving straight keeps the horizon level", () => {
    expect(Math.abs(horizonAfter(2, straight))).toBeLessThan(1e-6);
  });

  it("when airborne in a turn keeps the horizon level", () => {
    expect(Math.abs(horizonAfter(2, turning, { airborne: true }))).toBeLessThan(1e-6);
  });

  it("with reduced motion keeps the horizon level in a turn", () => {
    calm = true;
    expect(Math.abs(horizonAfter(2, turning))).toBeLessThan(1e-6);
  });

  it("in a hard turn never leans past 4 degrees", () => {
    const hard = (t: number): ChasePose => ({ x: 0, y: 0, z: 0, heading: 2.2 * t });
    expect(Math.abs(horizonAfter(3, hard, { forward: 30 }))).toBeLessThanOrEqual(
      Math.sin(MAX_ROLL) + 1e-9,
    );
  });

  describe("when each pose repeats across frames", () => {
    const settled = (repeat: number) => horizonAfter(3, turning, { repeat });

    it("leans the same at 60 and 120 frames per second", () => {
      const reference = settled(1);
      expect(settled(2)).toBeCloseTo(reference, 3);
      expect(settled(4)).toBeCloseTo(reference, 3);
    });
  });
});

describe("ChaseCamera impacts", () => {
  const FRAME = 1 / 60;
  const parked: ChasePose = { x: 0, y: 0, z: 0, heading: 0 };
  const still: CameraDrive = { speed: 0, forward: 0, lateral: 0 };

  function settled() {
    const camera = new PerspectiveCamera(50, 1, 1, 1000);
    const chase = new ChaseCamera(camera);
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += FRAME) chase.update(parked, still, FRAME);
      return camera;
    };
    run(3);
    return { chase, camera, run, rest: camera.position.clone(), fov: camera.fov };
  }

  describe("when jolted east", () => {
    it("shoves the view east at once", () => {
      const { chase, run, rest } = settled();
      chase.jolt(0.5, 0);
      const moved = run(FRAME).position.x - rest.x;
      expect(moved).toBeGreaterThan(0.3);
      expect(moved).toBeLessThanOrEqual(0.5);
    });

    it("keeps looking straight ahead", () => {
      const { chase, camera, run } = settled();
      const aim = camera.quaternion.clone();
      chase.jolt(0.5, 0);
      expect(run(FRAME).quaternion.angleTo(aim)).toBeLessThan(1e-6);
    });

    it("settles back within a second", () => {
      const { chase, run, rest } = settled();
      chase.jolt(0.5, 0);
      expect(run(1).position.distanceTo(rest)).toBeLessThan(0.001);
    });
  });

  describe("when jolted north", () => {
    it("shoves the view north", () => {
      const { chase, run, rest } = settled();
      chase.jolt(0, 0.5);
      expect(run(FRAME).position.z - rest.z).toBeLessThan(-0.3);
    });
  });

  describe("when kicked", () => {
    it("widens the field of view", () => {
      const { chase, run, fov } = settled();
      chase.kick(1, 0);
      expect(run(FRAME).fov).toBeGreaterThan(fov + 5);
    });

    it("caps oversized fov kicks at one full kick", () => {
      const normal = settled();
      normal.chase.kick(1, 0);
      const oversized = settled();
      oversized.chase.kick(6, 0);
      expect(oversized.run(FRAME).fov).toBeCloseTo(normal.run(FRAME).fov, 6);
    });
  });

  describe("with reduced motion", () => {
    it("ignores a jolt", () => {
      const { chase, run, rest } = settled();
      calm = true;
      chase.jolt(0.5, 0.5);
      expect(run(FRAME).position.distanceTo(rest)).toBeLessThan(1e-6);
    });

    it("ignores a kick", () => {
      const { chase, run, rest, fov } = settled();
      calm = true;
      chase.kick(1, 1);
      const camera = run(FRAME);
      expect(camera.fov).toBeCloseTo(fov, 6);
      expect(camera.position.distanceTo(rest)).toBeLessThan(1e-6);
    });
  });

  describe("when reset", () => {
    it("drops a jolt in flight", () => {
      const { chase, run, rest } = settled();
      chase.jolt(0.5, 0);
      chase.reset();
      expect(run(3).position.distanceTo(rest)).toBeLessThan(0.001);
    });
  });
});
