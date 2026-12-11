import { describe, expect, it } from "vitest";
import {
  CARS,
  CollisionWorld,
  ITEMS,
  NITRO,
  TICK_DT,
  TICK_RATE,
  VERTICAL_CLEARANCE,
  applyEffects,
  applyPassengerPhysics,
  createCarState,
  encodeHeights,
  stepCar,
  tickEffects,
  type ActiveEffect,
  type CarState,
  type DriveInput,
  type TrafficView,
} from "@taxiworld/shared";
import { TELEPORT_DISTANCE } from "./interpolation.ts";
import {
  CarPredictor,
  SNAP_DISTANCE,
  TRAFFIC_CONTACT,
  TrafficTrack,
  trafficAhead,
  type ServerCarState,
  type TrafficBody,
} from "./prediction.ts";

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
  return { throttle: 1, steer: 0.4, handbrake: false, nitro: false, ...overrides };
}

function snapshotOf(car: CarState): ServerCarState {
  const { x, y, z, heading, vx, vy, drifting, airborne, nitro, boosting } = car;
  return { x, y, z, heading, vx, vy, drifting, airborne, nitro, boosting };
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
const burn = input({ steer: 0, nitro: true });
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
      { kind: "overdrive", remaining: 1.5 },
      { kind: "spin", remaining: 0.6 },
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
      const inputs = [cruise, ...Array.from({ length: 30 }, () => burn), cruise];
      inputs.forEach((step, i) => predictor.applyInput(i + 1, step));
      const server = new ServerCab(start).run(inputs.slice(0, 10));
      server.car.nitro = 0.5;
      predictor.reconcile(snapshotOf(server.car), 10, []);
      const expected = server.run(inputs.slice(10)).car;
      expect(predictor.state.nitro).toBeCloseTo(expected.nitro, 9);
      expect(predictor.state.nitro).toBeLessThan(0.5);
    });

    it("adopts the server's burn", () => {
      const low = { ...origin, nitro: NITRO.igniteMin / 2 };
      const predictor = new CarPredictor(spec, world, low);
      for (let seq = 1; seq <= 6; seq++) predictor.applyInput(seq, burn);
      expect(predictor.state.boosting).toBe(false);
      predictor.reconcile({ ...low, boosting: true }, 3, []);
      expect(predictor.state.boosting).toBe(true);
      expect(predictor.state.nitro).toBeLessThan(NITRO.igniteMin / 2);
    });
  });
});

describe("CarPredictor with traffic", () => {
  const flat = new CollisionWorld({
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
      waterLevel: -1,
      heights: encodeHeights(Array.from({ length: COLS * COLS }, () => 0)),
    },
  });
  const level = createCarState([0, 0], 0, flat);
  const parked = (x: number, overrides: Partial<TrafficBody> = {}): TrafficBody => ({
    id: 1,
    x,
    y: 0,
    z: level.z,
    heading: 0,
    turn: 0,
    vx: 0,
    vy: 0,
    slowing: 0,
    lift: 0,
    knocked: false,
    ...overrides,
  });

  function drive(traffic: TrafficBody[], speed: number, inputs: DriveInput[]): CarPredictor {
    const predictor = new CarPredictor(spec, flat, { ...snapshotOf(level), vx: speed });
    predictor.setTraffic(traffic);
    inputs.forEach((step, i) => predictor.applyInput(i + 1, step));
    return predictor;
  }

  const coast = Array.from({ length: 30 }, () => input({ throttle: 0, steer: 0 }));
  const free = drive([], 15, coast).state.vx;

  describe("when creeping into a parked car", () => {
    it("stops at its bumper", () => {
      const predictor = new CarPredictor(spec, flat, snapshotOf(level));
      predictor.setTraffic([parked(4.7)]);
      const gaps = Array.from({ length: 60 }, (_, i) => {
        predictor.applyInput(i + 1, input({ throttle: 0.1, steer: 0 }));
        return 4.7 - predictor.state.x;
      });
      expect(Math.min(...gaps)).toBeGreaterThan(4.39);
    });
  });

  describe("when ramming a car at speed", () => {
    it("loses some speed once", () => {
      const { vx } = drive([parked(6)], 15, coast).state;
      expect(vx).toBeGreaterThan(free * 0.3);
      expect(vx).toBeLessThan(free * 0.8);
    });
  });

  describe("when the server acks before the hit", () => {
    it("replays the hit without a correction", () => {
      const predictor = drive([parked(6)], 15, coast);
      const early = drive([parked(6)], 15, coast.slice(0, 2)).state;
      predictor.reconcile(snapshotOf(early), 2, []);
      expect(Math.hypot(predictor.offset.x, predictor.offset.y)).toBeLessThan(1e-6);
    });
  });

  describe("with a car in the air", () => {
    it("drives under it", () => {
      const lift = TRAFFIC_CONTACT.airborne + 0.1;
      expect(drive([parked(6, { lift })], 15, coast).state.vx).toBeCloseTo(free);
    });
  });

  describe("with a car just off the ground", () => {
    it("still hits it", () => {
      const lift = TRAFFIC_CONTACT.airborne - 0.1;
      expect(drive([parked(6, { lift })], 15, coast).state.vx).toBeLessThan(free * 0.8);
    });
  });

  describe("with a knocked car", () => {
    it("shares the push like the server", () => {
      const backed = (knocked: boolean) => {
        const predictor = new CarPredictor(spec, flat, snapshotOf(level));
        predictor.setTraffic([parked(3.4, { knocked })]);
        predictor.applyInput(1, input({ throttle: 0, steer: 0 }));
        return -predictor.state.x;
      };
      expect(backed(true)).toBeLessThan(backed(false) * 0.7);
    });
  });

  describe("when the server reports a car it knocked", () => {
    it("forgets the local knock", () => {
      const speedAfter = (traffic: TrafficBody[]) => {
        const predictor = drive([parked(6)], 15, coast.slice(0, 15));
        predictor.setTraffic(traffic.map((car) => ({ ...car, x: predictor.state.x + car.x })));
        predictor.reconcile(snapshotOf(predictor.state), 15, []);
        for (let i = 16; i <= 30; i++) predictor.applyInput(i, coast[0]!);
        return predictor.state.vx;
      };
      expect(speedAfter([parked(4.5)])).toBeLessThan(speedAfter([]) - 0.5);
    });
  });

  describe("with a car on another level", () => {
    it("passes it by", () => {
      expect(drive([parked(6, { z: level.z + 5 })], 15, coast).state.vx).toBeCloseTo(free);
    });
  });

  describe("with a car pulling away", () => {
    it("keeps the gap at its future pose", () => {
      const ahead = parked(5, { vx: 15 });
      expect(drive([ahead], 15, coast.slice(0, 12)).state.x).toBeCloseTo(
        drive([], 15, coast.slice(0, 12)).state.x,
      );
    });
  });

  function contactsPerStep(predictor: CarPredictor, steps: DriveInput[], from = 1) {
    return steps.map((step, i) => {
      predictor.applyInput(from + i, step);
      return [...predictor.contacts];
    });
  }

  describe("with a car braking toward the cab", () => {
    const touches = (slowing: number) => {
      const predictor = new CarPredictor(spec, flat, snapshotOf(level));
      predictor.setTraffic([parked(9, { heading: Math.PI, vx: -10, slowing })]);
      return contactsPerStep(predictor, coast.slice(0, 15)).flat();
    };

    it("meets it where it will stop", () => {
      expect(touches(40)).toEqual([]);
    });

    it("would meet it at its linear guess", () => {
      expect(touches(0)).not.toEqual([]);
    });
  });

  describe("when overtaking a car 3 m to the side", () => {
    it("passes it untouched", () => {
      const predictor = new CarPredictor(spec, flat, { ...snapshotOf(level), vx: 25 });
      predictor.setTraffic([parked(2, { y: 3, vx: 10 })]);
      expect(contactsPerStep(predictor, coast).flat()).toEqual([]);
      expect(predictor.state.y).toBe(drive([], 25, coast).state.y);
      expect(predictor.state.x).toBe(drive([], 25, coast).state.x);
    });
  });

  describe("when ramming a car", () => {
    it("reports one new knock", () => {
      const predictor = new CarPredictor(spec, flat, { ...snapshotOf(level), vx: 15 });
      predictor.setTraffic([parked(6)]);
      const steps = contactsPerStep(predictor, coast);
      const hit = steps.findIndex((contacts) => contacts.length > 0);
      const contacts = steps.flat();
      expect(contacts).toHaveLength(1);
      expect(contacts[0]).toMatchObject({ id: 1, knocked: true });
      expect(contacts[0]!.closing).toBeCloseTo(drive([], 15, coast.slice(0, hit + 1)).state.vx);
      expect(contacts[0]!.after.vx).toBeGreaterThan(0);
    });

    it("clears contacts on an empty step", () => {
      const predictor = drive([parked(6)], 15, coast);
      expect(predictor.contacts).toEqual([]);
    });
  });

  describe("when touching a car gently", () => {
    it("reports a contact without a knock", () => {
      const predictor = new CarPredictor(spec, flat, { ...snapshotOf(level), vx: 0.5 });
      predictor.setTraffic([parked(4.38)]);
      predictor.applyInput(1, coast[0]!);
      expect(predictor.contacts).toMatchObject([{ id: 1, knocked: false }]);
    });
  });

  describe("when a fast head-on is off-centre", () => {
    const cases = [0, 0.5, 1, 1.5, 1.8].flatMap((offset) =>
      [20, 40, 62].flatMap((closing) => [0, 1, 2, 3].map((phase) => [offset, closing, phase])),
    );

    it.each(cases)("knocks it at %s m, %s m/s, phase %s", (offset, closing, phase) => {
      const travel = closing * TICK_DT;
      const oncoming = parked(6 + travel * (1 + phase / 4), {
        y: offset,
        heading: Math.PI,
        vx: 20 - closing,
      });
      const predictor = new CarPredictor(spec, flat, { ...snapshotOf(level), vx: 20 });
      predictor.setTraffic([oncoming]);
      const contacts = contactsPerStep(predictor, coast.slice(0, 12)).flat();
      expect(contacts).toMatchObject([{ id: 1, knocked: true }]);
    });
  });

  describe("with a turning car beside the cab", () => {
    it("meets its turned body", () => {
      const touches = (turn: number) => {
        const predictor = new CarPredictor(spec, flat, snapshotOf(level));
        predictor.setTraffic([parked(0, { y: 3, turn })]);
        return contactsPerStep(predictor, coast.slice(0, 12)).flat().length;
      };
      expect(touches(0)).toBe(0);
      expect(touches(4)).toBeGreaterThan(0);
    });
  });

  describe("when reconcile replays a contact", () => {
    it("keeps the last step's contacts", () => {
      const predictor = new CarPredictor(spec, flat, { ...snapshotOf(level), vx: 15 });
      predictor.setTraffic([parked(6)]);
      const steps = contactsPerStep(predictor, coast);
      const hit = steps.findIndex((contacts) => contacts.length > 0);
      const replayed = drive([parked(6)], 15, coast.slice(0, hit + 1));
      const reported = [...replayed.contacts];
      const early = drive([parked(6)], 15, coast.slice(0, 1)).state;
      replayed.reconcile(snapshotOf(early), 1, []);
      expect(replayed.contacts).toEqual(reported);
      expect(reported).toHaveLength(1);
    });
  });
});

describe("TrafficTrack", () => {
  const car = (x: number): TrafficView => ({
    id: 3,
    x,
    y: 0,
    heading: 0,
    lift: 0,
    knocked: false,
    deck: false,
  });
  const bridged = new CollisionWorld({
    bounds: { minX: -250, minY: -250, maxX: 250, maxY: 250 },
    buildings: [],
    areas: [],
    roads: [
      {
        kind: "major",
        width: 10,
        bridge: true,
        points: [
          [-100, 0],
          [100, 0],
        ],
      },
    ],
    terrain: {
      cellSize: 50,
      cols: 11,
      rows: 11,
      minX: -250,
      minY: -250,
      waterLevel: -1,
      heights: encodeHeights(Array.from({ length: 121 }, () => 0)),
    },
  });

  it("keeps the car's heading", () => {
    expect(new TrafficTrack(world).observe(10, [{ ...car(-100), heading: 1.2 }])[0]!.heading).toBe(
      1.2,
    );
  });

  describe("with a turning car", () => {
    it("reports its turn rate", () => {
      const track = new TrafficTrack(world);
      track.observe(10, [car(-100)]);
      const turned = { ...car(-98), heading: 0.2 };
      expect(track.observe(12, [turned])[0]!.turn).toBeCloseTo(0.2 / (2 * TICK_DT));
    });

    it("reports no turn when new", () => {
      expect(new TrafficTrack(world).observe(10, [{ ...car(-100), heading: 2 }])[0]!.turn).toBe(0);
    });
  });

  describe("when tracking slowing", () => {
    const slowing = (...views: TrafficView[]) => {
      const track = new TrafficTrack(world);
      return views.map((view, i) => track.observe(10 + 2 * i, [view])[0]!.slowing);
    };
    const knocked = (x: number): TrafficView => ({ ...car(x), knocked: true });

    it("measures the speed lost per second", () => {
      const lost = (30 - 22.5) / (2 * TICK_DT);
      expect(slowing(car(-100), car(-98), car(-96.5))).toEqual([0, 0, expect.closeTo(lost)]);
    });

    it("reports none while speeding up", () => {
      expect(slowing(car(-100), car(-99), car(-97)).at(-1)).toBe(0);
    });

    it("reports none across a teleport", () => {
      const far = -98 + TELEPORT_DISTANCE + 1;
      expect(slowing(car(-100), car(-98), car(far), car(far + 0.1))).toEqual([0, 0, 0, 0]);
    });

    it("reports none across a knock", () => {
      expect(slowing(car(-100), car(-98), knocked(-90), knocked(-89.9))).toEqual([0, 0, 0, 0]);
    });
  });

  it("derives velocity from server ticks", () => {
    const track = new TrafficTrack(world);
    track.observe(10, [car(-100)]);
    expect(track.observe(12, [car(-98)])[0]!.vx).toBeCloseTo(TICK_RATE);
  });

  describe("with a teleported car", () => {
    it("holds it still", () => {
      const track = new TrafficTrack(world);
      track.observe(10, [car(-100)]);
      expect(track.observe(12, [car(-100 + TELEPORT_DISTANCE + 1)])[0]!.vx).toBe(0);
    });
  });

  describe("with a new car", () => {
    it("holds it still", () => {
      expect(new TrafficTrack(world).observe(10, [car(-100)])[0]!.vx).toBe(0);
    });

    it("puts it on the ground, not a deck", () => {
      expect(bridged.groundHeight(0, 0)).toBeGreaterThan(2);
      expect(new TrafficTrack(bridged).observe(10, [car(0)])[0]!.z).toBe(0);
    });

    it("puts it on the deck it drives on", () => {
      const onDeck = { ...car(0), deck: true };
      expect(new TrafficTrack(bridged).observe(10, [onDeck])[0]!.z).toBe(
        bridged.groundHeight(0, 0),
      );
    });
  });
});

describe("trafficAhead", () => {
  const car = { x: 1, y: 2, vx: 3, vy: 4, slowing: 0 };

  it("moves a steady car by velocity", () => {
    expect(trafficAhead(car, 0.5)).toEqual({ x: 2.5, y: 4 });
  });

  it("slows a braking car", () => {
    const at = trafficAhead({ ...car, slowing: 10 }, 0.2);
    expect(at.x).toBeCloseTo(1 + 0.8 * 0.6);
    expect(at.y).toBeCloseTo(2 + 0.8 * 0.8);
  });

  it("stops a braking car where it rests", () => {
    const at = trafficAhead({ ...car, slowing: 10 }, 2);
    expect(at.x).toBeCloseTo(1 + 1.25 * 0.6);
    expect(at.y).toBeCloseTo(2 + 1.25 * 0.8);
  });

  it("leaves a still car in place", () => {
    expect(trafficAhead({ ...car, vx: 0, vy: 0, slowing: 5 }, 1)).toEqual({ x: 1, y: 2 });
  });
});

describe("CarPredictor drift mini-turbo determinism", () => {
  it("matches server state across charged drift and release reconciliations", () => {
    const flatWorld = new CollisionWorld({
      bounds: { minX: -2000, minY: -2000, maxX: 2000, maxY: 2000 },
      buildings: [],
      areas: [],
      roads: [],
    });
    const flatStart = createCarState([0, 0], 0, flatWorld);
    const inputs: DriveInput[] = [
      ...Array.from({ length: 60 }, () => input({ steer: 0 })),
      ...Array.from({ length: 45 }, () => input({ steer: 1, handbrake: true })),
      ...Array.from({ length: 25 }, () => input({ steer: 0, handbrake: false })),
    ];

    class FlatServer {
      car = { ...flatStart };
      run(list: DriveInput[]): this {
        for (const step of list) stepCar(this.car, step, spec, flatWorld, TICK_DT);
        return this;
      }
    }

    const predictor = new CarPredictor(spec, flatWorld, snapshotOf(flatStart));
    inputs.forEach((step, i) => predictor.applyInput(i + 1, step));

    // Reconcile mid-drift (while drifting === true) then near release
    const mid = new FlatServer().run(inputs.slice(0, 90));
    expect(mid.car.drifting).toBe(true);
    predictor.reconcile(snapshotOf(mid.car), 90, []);
    expect(Math.hypot(predictor.offset.x, predictor.offset.y)).toBeLessThan(1e-6);

    const end = new FlatServer().run(inputs);
    predictor.reconcile(snapshotOf(end.car), inputs.length, []);
    expect(predictor.state.x).toBeCloseTo(end.car.x, 6);
    expect(predictor.state.y).toBeCloseTo(end.car.y, 6);
    expect(predictor.state.vx).toBeCloseTo(end.car.vx, 6);
    expect(predictor.state.vy).toBeCloseTo(end.car.vy, 6);
    expect(predictor.state.driftCharge).toBe(0);
    expect(Math.hypot(predictor.offset.x, predictor.offset.y)).toBeLessThan(1e-6);
  });
});

describe("CarPredictor wave 1 superpowers", () => {
  it("applyVault launches airborne, clears offset.z, and passes over ground traffic", () => {
    const flatWorld = new CollisionWorld({
      bounds: { minX: -2000, minY: -2000, maxX: 2000, maxY: 2000 },
      buildings: [],
      areas: [],
      roads: [],
    });
    const predictor = new CarPredictor(spec, flatWorld, {
      ...snapshotOf(createCarState([0, 0])),
      vx: 15,
    });
    predictor.offset.z = 1.5;
    predictor.applyVault();
    expect(predictor.state.airborne).toBe(true);
    expect(predictor.state.vz).toBeGreaterThanOrEqual(ITEMS.vault.vz);
    expect(predictor.offset.z).toBe(0);

    predictor.setTraffic([
      {
        id: 1,
        x: 9,
        y: 0,
        z: 0,
        heading: 0,
        turn: 0,
        vx: 0,
        vy: 0,
        slowing: 0,
        lift: 0,
        knocked: false,
      },
    ]);
    for (let i = 1; i <= 20; i++) {
      predictor.applyInput(i, input({ throttle: 1, steer: 0 }));
      if (predictor.state.z > VERTICAL_CLEARANCE) {
        expect(predictor.contacts).toEqual([]);
      }
    }
    expect(predictor.state.x).toBeGreaterThan(12);
  });

  it("phases through traffic under hyperGrip and plows traffic under tubeExpress", () => {
    const trafficCar = {
      id: 1,
      x: 12,
      y: 0,
      z: 0,
      heading: 0,
      lift: 0,
      knocked: false,
      deck: false,
      vx: 0,
      vy: 0,
      turn: 0,
      slowing: 0,
    };
    const cityWorld = new CollisionWorld({
      bounds: { minX: -500, minY: -500, maxX: 500, maxY: 500 },
      buildings: [],
      areas: [],
      roads: [],
    });
    const start = { ...snapshotOf(createCarState([9, 0])), vx: 22 };
    const gripPredictor = new CarPredictor(spec, cityWorld, start, [
      { kind: "hyperGrip", remaining: 5 },
    ]);
    gripPredictor.setTraffic([trafficCar]);
    gripPredictor.applyInput(1, input({ throttle: 1, steer: 0 }));
    expect(gripPredictor.contacts).toEqual([]);

    const expressPredictor = new CarPredictor(spec, cityWorld, start, [
      { kind: "tubeExpress", remaining: 2 },
    ]);
    expressPredictor.setTraffic([trafficCar]);
    expressPredictor.applyInput(1, input({ throttle: 1, steer: 0 }));
    expect(expressPredictor.contacts.some((c) => c.knocked)).toBe(true);
  });

  it("matches server zone braking and anti-reverse hold when setStopZone is active", () => {
    const cityWorld = new CollisionWorld({
      bounds: { minX: -500, minY: -500, maxX: 500, maxY: 500 },
      buildings: [],
      areas: [],
      roads: [],
    });
    const start = { ...createCarState([0, 0], 0, cityWorld), vx: 25 };
    const server = { ...start };
    const predictor = new CarPredictor(spec, cityWorld, snapshotOf(start));
    predictor.setStopZone((x, y) => Math.hypot(x, y) <= 30);
    const brake = input({ throttle: -1, steer: 0 });
    for (let seq = 1; seq <= 20; seq++) {
      predictor.applyInput(seq, brake);
      stepCar(server, { ...brake, inStopZone: true }, spec, cityWorld, TICK_DT);
    }
    expect(predictor.state.x).toBeCloseTo(server.x, 4);
    expect(predictor.state.vx).toBeCloseTo(server.vx, 4);
    expect(predictor.state.vx).toBe(0);
  });

  it("matches server Drift Sensei physics when setPassenger('drifter') is active", () => {
    const cityWorld = new CollisionWorld({
      bounds: { minX: -500, minY: -500, maxX: 500, maxY: 500 },
      buildings: [],
      areas: [],
      roads: [],
    });
    const start = { ...createCarState([0, 0], 0, cityWorld), vx: 25 };
    const server = { ...start };
    const predictor = new CarPredictor(spec, cityWorld, snapshotOf(start));
    predictor.setPassenger("drifter");
    const drift = input({ throttle: 1, steer: 1, handbrake: true });
    for (let seq = 1; seq <= 25; seq++) {
      predictor.applyInput(seq, drift);
      const driven = applyPassengerPhysics(spec, drift, "drifter");
      stepCar(server, driven.input, driven.spec, cityWorld, TICK_DT);
    }
    expect(predictor.state.x).toBeCloseTo(server.x, 4);
    expect(predictor.state.y).toBeCloseTo(server.y, 4);
    expect(predictor.state.driftCharge).toBeCloseTo(server.driftCharge, 4);
  });

  it("reconciles mid-NFS-drift smoothly across server acks", () => {
    const cityWorld = new CollisionWorld({
      bounds: { minX: -500, minY: -500, maxX: 500, maxY: 500 },
      buildings: [],
      areas: [],
      roads: [],
    });
    const initial = { ...createCarState([0, 0], 0, cityWorld), vx: 28 };
    const predictor = new CarPredictor(spec, cityWorld, snapshotOf(initial));
    const server = { ...initial };
    const expected = { ...initial };
    const seqInputs: DriveInput[] = [
      input({ throttle: 1, steer: 1, handbrake: true }),
      input({ throttle: 1, steer: 1, handbrake: true }),
      input({ throttle: 1, steer: 1, handbrake: true }),
      ...Array.from({ length: 20 }, () => input({ throttle: 1, steer: 0.4, handbrake: false })),
    ];
    seqInputs.forEach((step, idx) => {
      predictor.applyInput(idx + 1, step);
      if (idx < 10) stepCar(server, step, spec, cityWorld, TICK_DT);
      stepCar(expected, step, spec, cityWorld, TICK_DT);
    });
    predictor.reconcile(snapshotOf(server), 10, []);
    expect(predictor.state.drifting).toBe(expected.drifting);
    expect(predictor.state.driftDir).toBe(expected.driftDir);
    expect(predictor.state.x).toBeCloseTo(expected.x, 4);
    expect(predictor.state.y).toBeCloseTo(expected.y, 4);
  });
});
