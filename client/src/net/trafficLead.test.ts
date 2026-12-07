import { describe, expect, it } from "vitest";
import {
  CARS,
  CollisionWorld,
  TICK_DT,
  createCarState,
  encodeHeights,
  stepCar,
  wrapAngle,
  type CarState,
  type DriveInput,
  type TrafficView,
} from "@taxiworld/shared";
import { TrafficBrakes } from "../render/trafficBrake.ts";
import { InterpolationBuffer, type Pose } from "./interpolation.ts";
import {
  CarPredictor,
  TRAFFIC_CONTACT,
  TrafficTrack,
  type TrafficBody,
  type TrafficContact,
} from "./prediction.ts";
import { TRAFFIC_LEAD, TrafficLead, type LeadFrame } from "./trafficLead.ts";

type Car = Pose & { deck: boolean };

const DT = 1 / 60;
const COLS = 21;
const flat = new CollisionWorld({
  bounds: { minX: -500, minY: -500, maxX: 500, maxY: 500 },
  buildings: [],
  areas: [],
  roads: [],
  terrain: {
    cellSize: 50,
    cols: COLS,
    rows: COLS,
    minX: -500,
    minY: -500,
    waterLevel: -1,
    heights: encodeHeights(Array.from({ length: COLS * COLS }, () => 0)),
  },
});

const car = (x: number, y = 0, heading = 0): Car => ({ x, y, z: 0.4, heading, deck: true });
const body = (x: number, overrides: Partial<TrafficBody> = {}): TrafficBody => ({
  id: 1,
  x,
  y: 0,
  z: 0,
  heading: 0,
  turn: 0,
  slowing: 0,
  vx: 0,
  vy: 0,
  lift: 0,
  knocked: false,
  ...overrides,
});
const contact = (x: number, vx: number, vy = 0): TrafficContact => ({
  id: 1,
  x,
  y: 0,
  z: 0,
  closing: 10,
  knocked: true,
  after: { x, y: 0, vx, vy },
});

function frame(overrides: Partial<LeadFrame<Car>> = {}): LeadFrame<Car> {
  return {
    delayed: new Map([[1, car(0)]]),
    bodies: [body(0)],
    knocked: new Set([1]),
    own: { x: 0, y: 5 },
    lead: 0,
    dt: DT,
    ...overrides,
  };
}

function drawn(lead: TrafficLead<Car>, overrides: Partial<LeadFrame<Car>> = {}): Car {
  return lead.update(frame(overrides)).get(1)!;
}

interface Truth {
  x: number;
  y: number;
  knocked?: boolean;
}

interface Stream {
  truth: (server: number) => Truth;
  seconds: number;
  own: Pick<Pose, "x" | "y">;
  late?: (snapshot: number) => boolean;
  knocks?: ReadonlyMap<number, TrafficContact>;
}

interface Sample {
  time: number;
  at: Car;
  aim: Truth;
}

const ARRIVAL = 0.05;
const LEAD_OVER_ARRIVAL = 0.1;

function stream({ truth, seconds, own, late = () => false, knocks }: Stream): Sample[] {
  const track = new TrafficTrack(flat);
  const buffer = new InterpolationBuffer<number, Car>();
  const lead = new TrafficLead<Car>();
  const samples: Sample[] = [];
  let bodies: TrafficBody[] = [];
  let next = 0;
  let latest = 0;
  for (let n = 0; n * DT <= seconds; n++) {
    const time = n * DT;
    while (next * 2 * TICK_DT + ARRIVAL + (late(next) ? TICK_DT : 0) <= time + 1e-9) {
      latest = next * 2 * TICK_DT;
      const { x, y, knocked = false } = truth(latest);
      const view: TrafficView = { id: 1, x, y, heading: 0, lift: 0, knocked, deck: false };
      bodies = track.observe(next * 2, [view]);
      buffer.push(time * 1000, next * 2, [[1, car(x, y)]]);
      next++;
    }
    const knock = knocks?.get(n);
    if (knock) lead.knock(knock);
    const delayed = buffer.sample(time * 1000 - 100);
    const leadSeconds = time - latest + LEAD_OVER_ARRIVAL;
    const knocked = new Set(knocks ? [1] : []);
    const at = lead.update({ delayed, bodies, knocked, own, lead: leadSeconds, dt: DT }).get(1);
    if (at) samples.push({ time, at, aim: truth(latest + leadSeconds) });
  }
  return samples;
}

function steps(samples: readonly Sample[], from: number) {
  return samples.slice(1).flatMap((sample, i) => {
    if (sample.time < from) return [];
    const before = samples[i]!.at;
    const vx = (sample.at.x - before.x) / DT;
    const vy = (sample.at.y - before.y) / DT;
    return [{ time: sample.time, vx, vy, speed: Math.hypot(vx, vy) }];
  });
}

function braking(samples: readonly Sample[], from: number): boolean[] {
  const brakes = new TrafficBrakes();
  return steps(samples, from).map((step) => brakes.update(1, step.vx, step.vy, DT));
}

const cruising = (server: number): Truth => ({ x: -10 + 11 * server, y: 0 });
const stopping = (server: number): Truth => {
  const braking = Math.min(Math.max(server - 1, 0), 11 / 4);
  return { x: -10 + 11 * Math.min(server, 1) + 11 * braking - 2 * braking ** 2, y: 0 };
};

describe("TrafficLead", () => {
  describe("with a constant-speed car near the cab", () => {
    const samples = stream({
      truth: cruising,
      seconds: 2,
      own: { x: 0, y: 5 },
      late: (snapshot) => snapshot % 3 === 1,
    });
    const moves = steps(samples, 0.5);

    it("moves at its speed every frame", () => {
      const worst = Math.max(...moves.map((step) => Math.abs(step.speed - 11)));
      expect(moves.length).toBeGreaterThan(80);
      expect(worst).toBeLessThan(11 * 0.2);
    });

    it("stays on the car at the cab's time", () => {
      const late = samples.filter((sample) => sample.time >= 0.5);
      const worst = Math.max(...late.map(({ at, aim }) => Math.hypot(at.x - aim.x, at.y - aim.y)));
      expect(worst).toBeLessThan(0.3);
    });

    it("shows no brake light", () => {
      expect(braking(samples, 1)).not.toContain(true);
    });
  });

  describe("when a car drives into the near ring", () => {
    it("moves at its speed every frame", () => {
      const samples = stream({
        truth: (server) => ({ x: -70 + 11 * server, y: 3 }),
        seconds: 50 / 11,
        own: { x: 0, y: 0 },
      });
      const moves = steps(samples, 0.5);
      const worst = Math.max(...moves.map((step) => Math.abs(step.speed - 11)));
      expect(samples.at(-1)!.at.x).toBeGreaterThan(-25);
      expect(worst).toBeLessThan(11 * 0.4);
    });
  });

  describe("with a car braking to a stop", () => {
    const samples = stream({ truth: stopping, seconds: 5, own: { x: 0, y: 5 } });
    const moves = steps(samples, 0.5);

    it("never speeds up or backs off", () => {
      const rises = moves.slice(1).map((step, i) => step.vx - moves[i]!.vx);
      expect(Math.max(...rises)).toBeLessThan(1);
      expect(Math.min(...moves.map((step) => step.vx))).toBeGreaterThanOrEqual(0);
      expect(moves.at(-1)!.vx).toBe(0);
    });

    it("shows a brake light", () => {
      expect(braking(samples, 0.5)).toContain(true);
    });
  });

  describe.each([
    ["the server's hardest", 7],
    ["half the server's", 3.5],
  ])("with a car braking at %s rate", (_, rate) => {
    const stop = 1 + 11 / rate;
    const samples = stream({
      truth: (server) => {
        const braking = Math.min(Math.max(server - 1, 0), 11 / rate);
        const x = -10 + 11 * Math.min(server, 1) + 11 * braking - (rate / 2) * braking ** 2;
        return { x, y: 0 };
      },
      seconds: stop + 1,
      own: { x: 0, y: 5 },
    });
    const moves = steps(samples, 0.5);

    it("backs off at most 0.1 m in total", () => {
      const back = moves.reduce((sum, step) => sum + Math.min(0, step.vx) * DT, 0);
      expect(back).toBeGreaterThan(-0.1);
    });

    it("rests on the car 0.5 s after it stops", () => {
      const rest = samples.find((sample) => sample.time >= stop - LEAD_OVER_ARRIVAL + 0.5)!;
      expect(Math.abs(rest.at.x - rest.aim.x)).toBeLessThan(0.15);
    });
  });

  describe("when a predicted knock is confirmed late", () => {
    const knockFrame = 60;
    const knockTime = knockFrame * DT;
    const fling = { vx: 20, vy: 4 };
    const start = cruising(knockTime + LEAD_OVER_ARRIVAL);
    const knocked = contact(start.x + 0.3, fling.vx, fling.vy);
    const truth = (server: number): Truth => {
      const confirmed = server + ARRIVAL >= knockTime + 0.25;
      if (!confirmed) return cruising(server);
      const flying = server - knockTime - LEAD_OVER_ARRIVAL;
      return {
        x: knocked.after.x + fling.vx * flying,
        y: knocked.after.y + fling.vy * flying + 1,
        knocked: true,
      };
    };
    const samples = stream({
      truth,
      seconds: 1.6,
      own: { x: 0, y: 5 },
      knocks: new Map([[knockFrame, knocked]]),
    });
    const moves = steps(samples, knockTime + DT / 2);
    const speed = Math.hypot(fling.vx, fling.vy);

    it("flies at the predicted velocity", () => {
      const first = moves[0]!;
      expect(Math.hypot(first.vx - fling.vx, first.vy - fling.vy)).toBeLessThan(speed * 0.1);
    });

    it("hands over to the server without a jump", () => {
      expect(Math.max(...moves.map((step) => step.speed))).toBeLessThan(speed * 1.5);
    });

    it("ends on the server's car", () => {
      const { at, aim } = samples.at(-1)!;
      expect(Math.hypot(at.x - aim.x, at.y - aim.y)).toBeLessThan(0.05);
    });
  });

  describe("with the ids of both inputs", () => {
    it("keeps exactly the delayed ids", () => {
      const result = new TrafficLead<Car>().update(
        frame({
          delayed: new Map([
            [1, car(0)],
            [2, car(9)],
          ]),
          bodies: [body(0), body(0, { id: 3 })],
        }),
      );
      expect([...result.keys()]).toEqual([1, 2]);
    });

    it("keeps lift and deck from the delayed pose", () => {
      const result = drawn(new TrafficLead(), { bodies: [body(4, { z: 9 })] });
      expect(result).toEqual({ ...car(4), heading: 0 });
    });
  });

  describe("when leading a near car", () => {
    it("moves it by velocity times lead", () => {
      const result = drawn(new TrafficLead(), { bodies: [body(2, { vx: 10, vy: -4 })], lead: 0.3 });
      expect(result.x).toBeCloseTo(5);
      expect(result.y).toBeCloseTo(-1.2);
    });

    it("caps the lead", () => {
      const result = drawn(new TrafficLead(), { bodies: [body(0, { vx: 10 })], lead: 2 });
      expect(result.x).toBeCloseTo(10 * TRAFFIC_CONTACT.lead);
    });

    it("never leads backwards", () => {
      const result = drawn(new TrafficLead(), { bodies: [body(0, { vx: 10 })], lead: -1 });
      expect(result.x).toBe(0);
    });

    it("turns it by its turn rate", () => {
      const result = drawn(new TrafficLead(), { bodies: [body(2, { turn: 2 })], lead: 0.3 });
      expect(result.heading).toBeCloseTo(0.6);
    });

    it("takes the body heading the short way", () => {
      const result = drawn(new TrafficLead(), {
        delayed: new Map([[1, car(50, 0, Math.PI - 0.1)]]),
        bodies: [body(45, { heading: -Math.PI + 0.1 })],
        own: { x: 0, y: 0 },
      });
      expect(Math.abs(wrapAngle(result.heading - Math.PI))).toBeLessThan(0.01);
    });
  });

  describe("with a car between near and far", () => {
    it("draws it part way to the led pose", () => {
      const result = drawn(new TrafficLead(), {
        delayed: new Map([[1, car(48)]]),
        bodies: [body(45)],
        own: { x: 0, y: 0 },
      });
      expect(result.x).toBeCloseTo(48 - 3 * 0.5);
    });
  });

  describe("with a car beyond far", () => {
    it("draws the delayed pose", () => {
      const result = drawn(new TrafficLead(), {
        delayed: new Map([[1, car(70)]]),
        bodies: [body(65, { heading: 1 })],
        own: { x: 0, y: 0 },
      });
      expect(result).toEqual(car(70));
    });
  });

  describe("without the own cab", () => {
    it("draws the delayed pose", () => {
      expect(drawn(new TrafficLead(), { bodies: [body(4)], own: undefined })).toEqual(car(0));
    });
  });

  describe("without a body for the car", () => {
    it("draws the delayed pose", () => {
      expect(drawn(new TrafficLead(), { bodies: [] })).toEqual(car(0));
    });
  });

  describe("when the led pose jumps", () => {
    it("eases a small jump in", () => {
      const lead = new TrafficLead<Car>();
      drawn(lead, { bodies: [body(0)] });
      expect(drawn(lead, { bodies: [body(1)] }).x).toBeLessThan(0.5);
    });

    it("steps back over a big jump", () => {
      const lead = new TrafficLead<Car>();
      drawn(lead, { bodies: [body(2, { vx: 5 })] });
      expect(drawn(lead, { bodies: [body(0, { vx: 5 })] }).x).toBeLessThan(2);
    });

    it("snaps once both poses teleport", () => {
      const lead = new TrafficLead<Car>();
      const own = { x: 20, y: 0 };
      drawn(lead, { bodies: [body(0)], own });
      expect(drawn(lead, { bodies: [body(40)], own }).x).toBe(0);
      expect(drawn(lead, { bodies: [body(40)], delayed: new Map([[1, car(40)]]), own }).x).toBe(40);
    });
  });

  describe("when a knock starts a flight", () => {
    it("flies whatever the distance", () => {
      const lead = new TrafficLead<Car>();
      drawn(lead, { delayed: new Map([[1, car(0, 0, 0.7)]]), own: { x: 500, y: 0 } });
      lead.knock(contact(3, 12));
      const far = { own: { x: 500, y: 0 }, delayed: new Map([[1, car(0, 0, 1.5)]]) };
      expect(drawn(lead, far)).toMatchObject({ x: 3, heading: 0.7 });
      expect(drawn(lead, far)).toMatchObject({ x: 3 + 12 * DT, heading: 0.7 });
    });

    it("restarts on a second knock", () => {
      const lead = new TrafficLead<Car>();
      lead.knock(contact(3, 12));
      drawn(lead);
      lead.knock(contact(-2, -6));
      drawn(lead);
      expect(drawn(lead).x).toBeCloseTo(-2 - 6 * DT);
    });
  });

  const handoverFrames = Math.ceil(TRAFFIC_LEAD.handover / DT) + 1;

  function flight(change: () => Partial<LeadFrame<Car>>, frames: number): number[] {
    const lead = new TrafficLead<Car>();
    drawn(lead);
    lead.knock(contact(3, 12));
    return Array.from({ length: frames }, (_, i) => drawn(lead, i === 0 ? {} : change()).x);
  }

  describe("when the server reports the knock", () => {
    const xs = flight(() => ({ bodies: [body(0, { knocked: true })] }), handoverFrames + 2);

    it("hands over to the led pose", () => {
      expect(xs.at(-1)).toBeCloseTo(0, 6);
    });

    it("hands over without a jump", () => {
      const moves = xs.slice(1).map((x, i) => Math.abs(x - xs[i]!));
      const gap = 3 + 12 * TRAFFIC_LEAD.handover;
      expect(Math.abs(xs[1]! - 3)).toBeLessThan(0.3);
      expect(Math.max(...moves)).toBeLessThan((gap / TRAFFIC_LEAD.handover + 12) * DT);
    });
  });

  describe("when the flight outlives its memory", () => {
    const flying = Math.round(TRAFFIC_CONTACT.memory / DT);
    const xs = flight(() => ({}), flying + handoverFrames + 2);

    it("flies until then", () => {
      expect(xs[flying - 1]).toBeCloseTo(3 + 12 * (flying - 1) * DT, 6);
    });

    it("hands over to the led pose", () => {
      expect(xs.at(-1)).toBeCloseTo(0, 6);
    });
  });

  describe("when the predictor drops the knock", () => {
    const xs = flight(() => ({ knocked: new Set() }), handoverFrames + 2);

    it("hands over to the led pose", () => {
      expect(xs[1]).toBeGreaterThan(2);
      expect(xs.at(-1)).toBeCloseTo(0, 6);
    });
  });

  describe("when the predictor keeps the knock", () => {
    it("keeps flying", () => {
      const xs = flight(() => ({ knocked: new Set([1]) }), handoverFrames + 2);
      expect(xs.at(-1)).toBeCloseTo(3 + 12 * (handoverFrames + 1) * DT, 6);
    });
  });

  describe("when the car loses its body mid-flight", () => {
    let frames = 0;
    const xs = flight(() => {
      frames++;
      return { bodies: [], delayed: new Map([[1, car(2 * frames * DT)]]) };
    }, handoverFrames + 2);
    const moves = xs.slice(1).map((x, i) => x - xs[i]!);

    it("slows without a jump", () => {
      expect(Math.min(...moves)).toBeGreaterThan(0);
      expect(Math.max(...moves)).toBeLessThan(12 * DT + 1e-9);
    });

    it("moves on with the delayed pose", () => {
      expect(moves.at(-1)).toBeCloseTo(2 * DT, 6);
    });
  });

  describe("when a led car loses its body", () => {
    it("moves on with the delayed pose", () => {
      const lead = new TrafficLead<Car>();
      const at = (frame: number, bodies: TrafficBody[]) =>
        drawn(lead, { bodies, lead: 0.3, delayed: new Map([[1, car(6 * frame * DT)]]) }).x;
      const xs = Array.from({ length: 30 }, (_, i) => at(i, [body(6 * (i * DT + 0.2), { vx: 6 })]));
      const lost = Array.from({ length: 6 }, (_, i) => at(30 + i, []));
      const all = [...xs, ...lost];
      const moves = all.slice(1).map((x, i) => x - all[i]!);
      expect(lost[0]! - xs.at(-1)!).toBeCloseTo(6 * DT, 6);
      expect(Math.min(...moves.slice(10))).toBeGreaterThan(0);
    });
  });

  describe("when a led car respawns far away", () => {
    it("stays with the delayed pose", () => {
      const lead = new TrafficLead<Car>();
      const at = (frame: number, x: number) =>
        drawn(lead, {
          bodies: [body(x, { vx: 6 })],
          lead: 0.3,
          delayed: new Map([[1, car(6 * frame * DT)]]),
        }).x;
      const before = Array.from({ length: 30 }, (_, i) => at(i, 6 * (i * DT + 0.2))).at(-1)!;
      expect(at(30, 400) - before).toBeCloseTo(6 * DT, 6);
    });
  });

  describe("when the car leaves the delayed set", () => {
    it("forgets its flight", () => {
      const lead = new TrafficLead<Car>();
      lead.knock(contact(3, 12));
      drawn(lead);
      expect(lead.update(frame({ delayed: new Map() })).size).toBe(0);
      expect(drawn(lead).x).toBe(0);
    });
  });

  describe("when cleared", () => {
    it("forgets flights and led poses", () => {
      const lead = new TrafficLead<Car>();
      drawn(lead, { bodies: [body(2)] });
      lead.knock(contact(3, 12));
      lead.clear();
      expect(drawn(lead, { bodies: [body(8)] }).x).toBe(8);
    });
  });
});

describe("TrafficLead with the real predictor", () => {
  const spec = CARS.cabbie;
  const drive: DriveInput = { throttle: 1, steer: 0, handbrake: false, nitro: false };

  interface Pass {
    trafficX: number;
    trafficV: number;
    oneWay: number;
  }

  function contactGap({ trafficX, trafficV, oneWay }: Pass): number {
    const start: CarState = { ...createCarState([0, 0], 0, flat), vx: 15 };
    const server = { ...start };
    const heading = trafficV < 0 ? Math.PI : 0;
    const traffic = (tick: number): TrafficView => ({
      id: 1,
      x: trafficX + trafficV * tick * TICK_DT,
      y: 0,
      heading,
      lift: 0,
      knocked: false,
      deck: false,
    });
    const track = new TrafficTrack(flat);
    const buffer = new InterpolationBuffer<number, Car>();
    const lead = new TrafficLead<Car>();
    const inbox: { at: number; seq: number }[] = [];
    const outbox: { at: number; tick: number; state: CarState; acked: number }[] = [];
    let predictor: CarPredictor | undefined;
    let acked = 0;
    let tick = 0;
    let seq = 0;
    let accumulator = 0;
    for (let n = 0; n < 600; n++) {
      const now = n * DT;
      while (tick * TICK_DT <= now + 1e-9) {
        const input = inbox[0];
        if (input && input.at <= tick * TICK_DT + 1e-9) {
          inbox.shift();
          stepCar(server, drive, spec, flat, TICK_DT);
          acked = input.seq;
        }
        if (tick % 2 === 0) {
          outbox.push({ at: tick * TICK_DT + oneWay, tick, state: { ...server }, acked });
        }
        tick++;
      }
      while (outbox[0] && outbox[0].at <= now + 1e-9) {
        const snapshot = outbox.shift()!;
        const view = traffic(snapshot.tick);
        const bodies = track.observe(snapshot.tick, [view]);
        if (predictor) {
          predictor.setTraffic(bodies);
          predictor.reconcile(snapshot.state, snapshot.acked, []);
        } else {
          predictor = new CarPredictor(spec, flat, snapshot.state);
        }
        buffer.push(now * 1000, snapshot.tick, [[1, car(view.x, 0, heading)]]);
      }
      if (!predictor) continue;
      accumulator += DT;
      while (accumulator >= TICK_DT - 1e-9) {
        accumulator -= TICK_DT;
        seq++;
        predictor.applyInput(seq, drive);
        for (const touch of predictor.contacts) if (touch.knocked) lead.knock(touch);
        inbox.push({ at: now + oneWay, seq });
      }
      const pose = lead.update({
        delayed: buffer.sample(now * 1000 - 100),
        bodies: predictor.trafficBodies,
        knocked: predictor.knockedCars,
        own: predictor.state,
        lead: predictor.pendingCount * TICK_DT + accumulator,
        dt: DT,
      });
      if (predictor.contacts.length === 0) continue;
      const own = predictor.state;
      const drawnCar = pose.get(1)!;
      const { offset } = predictor;
      return Math.hypot(drawnCar.x - own.x - offset.x, drawnCar.y - own.y - offset.y);
    }
    throw new Error("no contact");
  }

  const passes: [string, Omit<Pass, "oneWay">][] = [
    ["head-on", { trafficX: 60, trafficV: -11 }],
    ["rear-end", { trafficX: 25, trafficV: 5 }],
  ];
  describe.each(passes)("when hitting a car %s", (_, pass) => {
    it.each([0.01, 0.08])("touches it at %s s one way", (oneWay) => {
      expect(Math.abs(contactGap({ ...pass, oneWay }) - 4.4)).toBeLessThan(0.6);
    });
  });
});
