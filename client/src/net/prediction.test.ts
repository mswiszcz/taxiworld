import { describe, expect, it } from "vitest";
import {
  CARS,
  CollisionWorld,
  NITRO,
  TICK_DT,
  applyEffects,
  createCarState,
  encodeHeights,
  stepCar,
  tickEffects,
  type ActiveEffect,
  type CarState,
  type DriveInput,
} from "@taxiworld/shared";
import { CarPredictor, SNAP_DISTANCE, type ServerCarState } from "./prediction.ts";

const spec = CARS.cabbie;
const COLS = 81;
const slope = Array.from({ length: COLS * COLS }, (_, i) => Math.max(0, ((i % COLS) - 40) * 2.5));
const world = new CollisionWorld({
  bounds: { minX: -2000, minY: -2000, maxX: 2000, maxY: 2000 },
  buildings: [],
  areas: [],
  roads: [],
  terrain: {
    cellSize: 50,
    cols: COLS,
    rows: COLS,
    minX: -2000,
    minY: -2000,
    waterLevel: 0,
    heights: encodeHeights(slope),
  },
});

function input(overrides: Partial<DriveInput> = {}): DriveInput {
  return { throttle: 1, steer: 0.4, handbrake: false, hop: false, dash: false, ...overrides };
}

function snapshotOf(car: CarState): ServerCarState {
  const { x, y, z, heading, vx, vy, drifting, airborne, nitro } = car;
  return { x, y, z, heading, vx, vy, drifting, airborne, nitro };
}

class ServerCab {
  car: CarState;
  effects: ActiveEffect[];

  constructor(start: CarState, effects: ActiveEffect[] = []) {
    this.car = { ...start };
    this.effects = effects.map((effect) => ({ ...effect }));
  }

  run(inputs: DriveInput[]): this {
    for (const step of inputs) {
      const driven = applyEffects(spec, step, this.effects);
      stepCar(this.car, driven.input, driven.spec, world, TICK_DT);
      this.effects = tickEffects(this.effects, TICK_DT);
    }
    return this;
  }
}

const start = createCarState([0, 0], 0, world);
const dash = input({ steer: 0, dash: true });
const cruise = input({ steer: 0 });
const origin = snapshotOf(start);

describe("CarPredictor", () => {
  describe("when the server acks part of the inputs", () => {
    const inputs = Array.from({ length: 20 }, (_, i) => input({ steer: i % 3 === 0 ? -1 : 0.5 }));

    it("replays to match local simulation", () => {
      const predictor = new CarPredictor(spec, world, origin);
      inputs.forEach((step, i) => predictor.applyInput(i + 1, step));
      const server = new ServerCab(start).run(inputs.slice(0, 8));
      predictor.reconcile(snapshotOf(server.car), 8, []);
      const expected = new ServerCab(start).run(inputs).car;
      expect(predictor.state.x).toBeCloseTo(expected.x, 6);
      expect(predictor.state.y).toBeCloseTo(expected.y, 6);
      expect(predictor.state.heading).toBeCloseTo(expected.heading, 6);
    });

    it("drops acknowledged inputs", () => {
      const predictor = new CarPredictor(spec, world, origin);
      inputs.forEach((step, i) => predictor.applyInput(i + 1, step));
      predictor.reconcile(snapshotOf(new ServerCab(start).run(inputs.slice(0, 8)).car), 8, []);
      expect(predictor.pendingCount).toBe(12);
    });

    it("leaves no visual error when in sync", () => {
      const predictor = new CarPredictor(spec, world, origin);
      inputs.forEach((step, i) => predictor.applyInput(i + 1, step));
      predictor.reconcile(snapshotOf(new ServerCab(start).run(inputs.slice(0, 8)).car), 8, []);
      expect(Math.hypot(predictor.offset.x, predictor.offset.y)).toBeLessThan(1e-6);
    });
  });

  describe("with effects active", () => {
    const inputs = Array.from({ length: 60 }, () => input({ steer: 0.2 }));
    const effects: ActiveEffect[] = [
      { kind: "turbo", remaining: 1.5 },
      { kind: "slick", remaining: 0.6 },
      { kind: "spin", remaining: 0.6 },
    ];

    it("predicts the server path exactly", () => {
      const predictor = new CarPredictor(spec, world, origin, effects);
      inputs.forEach((step, i) => predictor.applyInput(i + 1, step));
      const expected = new ServerCab(start, effects).run(inputs).car;
      expect(predictor.state.x).toBeCloseTo(expected.x, 6);
      expect(predictor.state.heading).toBeCloseTo(expected.heading, 6);
    });

    it("converges after a mid-run reconcile", () => {
      const predictor = new CarPredictor(spec, world, origin, effects);
      inputs.forEach((step, i) => predictor.applyInput(i + 1, step));
      const server = new ServerCab(start, effects).run(inputs.slice(0, 25));
      predictor.reconcile(snapshotOf(server.car), 25, server.effects);
      const expected = server.run(inputs.slice(25)).car;
      expect(predictor.state.x).toBeCloseTo(expected.x, 6);
      expect(predictor.state.y).toBeCloseTo(expected.y, 6);
    });

    it("runs effects out like the server", () => {
      const predictor = new CarPredictor(spec, world, origin, effects);
      inputs.forEach((step, i) => predictor.applyInput(i + 1, step));
      expect(predictor.activeEffects).toEqual([]);
    });

    it("differs from a run without effects", () => {
      const predictor = new CarPredictor(spec, world, origin, effects);
      inputs.forEach((step, i) => predictor.applyInput(i + 1, step));
      const plain = new ServerCab(start).run(inputs).car;
      const gap = Math.hypot(predictor.state.x - plain.x, predictor.state.y - plain.y);
      expect(gap).toBeGreaterThan(1);
    });
  });

  describe("when the server state is uphill", () => {
    it("keeps the car on the slope", () => {
      const server = new ServerCab(createCarState([500, 0], 0, world)).run(
        Array.from({ length: 30 }, () => input({ steer: 0 })),
      );
      const predictor = new CarPredictor(spec, world, snapshotOf(server.car));
      expect(predictor.state.airborne).toBe(false);
      expect(predictor.state.z).toBeCloseTo(world.groundHeight(server.car.x, server.car.y), 2);
    });
  });

  describe("when the server disagrees slightly", () => {
    it("keeps a decaying visual offset", () => {
      const predictor = new CarPredictor(spec, world, origin);
      const inputs = Array.from({ length: 10 }, () => input());
      inputs.forEach((step, i) => predictor.applyInput(i + 1, step));
      const server = new ServerCab(start).run(inputs.slice(0, 5)).car;
      server.x += 2;
      predictor.reconcile(snapshotOf(server), 5, []);
      expect(predictor.offset.x).toBeCloseTo(-2, 1);
      predictor.decayOffset(1);
      expect(Math.abs(predictor.offset.x)).toBeLessThan(0.01);
    });
  });

  describe("when the server teleports the car", () => {
    it("snaps without a visual offset", () => {
      const predictor = new CarPredictor(spec, world, origin);
      predictor.applyInput(1, input());
      predictor.reconcile({ ...origin, x: -SNAP_DISTANCE * 4 }, 1, []);
      expect(predictor.state.x).toBe(-SNAP_DISTANCE * 4);
      expect(predictor.offset.x).toBe(0);
    });
  });

  describe("with a stale ack", () => {
    it("replays every pending input", () => {
      const predictor = new CarPredictor(spec, world, origin);
      const inputs = Array.from({ length: 6 }, () => input());
      inputs.forEach((step, i) => predictor.applyInput(i + 1, step));
      predictor.reconcile(origin, 0, []);
      expect(predictor.pendingCount).toBe(6);
      expect(predictor.state.x).toBeCloseTo(new ServerCab(start).run(inputs).car.x, 6);
    });
  });

  describe("with nitro", () => {
    it("takes the server's nitro, then replays", () => {
      const predictor = new CarPredictor(spec, world, origin);
      const inputs = [cruise, dash, ...Array.from({ length: 40 }, () => cruise), dash, cruise];
      inputs.forEach((step, i) => predictor.applyInput(i + 1, step));
      const server = new ServerCab(start).run(inputs.slice(0, 10));
      server.car.nitro = 0.5;
      predictor.reconcile(snapshotOf(server.car), 10, []);
      const expected = server.run(inputs.slice(10)).car;
      expect(predictor.state.nitro).toBeCloseTo(expected.nitro, 9);
      expect(predictor.state.nitro).toBeLessThan(0.5 - NITRO.dashCost + 0.1);
    });

    it("refuses a dash below one charge", () => {
      const low = { ...origin, nitro: NITRO.dashCost / 2 };
      const predictor = new CarPredictor(spec, world, low);
      predictor.applyInput(1, dash);
      expect(predictor.state.dashCooldown).toBe(0);
      expect(predictor.state.nitro).toBeCloseTo(
        NITRO.dashCost / 2 + NITRO.regenPerSecond * TICK_DT,
        9,
      );
    });

    it("spends a charge on a dash", () => {
      const predictor = new CarPredictor(spec, world, origin);
      predictor.applyInput(1, dash);
      expect(predictor.state.nitro).toBeCloseTo(1 - NITRO.dashCost, 2);
    });
  });
});
