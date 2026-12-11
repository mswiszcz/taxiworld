import { CARS, CollisionWorld, TICK_DT, createCarState, type CityData } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../game/cabLook.ts";
import { FrameHistory, extrapolateVisualFrame, type DevVisualFrame } from "./frameHistory.ts";

function buildFlatCity(): CityData {
  return {
    id: "london",
    name: "Test",
    attribution: "",
    origin: { lat: 51.5, lon: -0.13 },
    bounds: { minX: -200, minY: -200, maxX: 200, maxY: 200 },
    roads: [
      {
        kind: "major",
        width: 10,
        bridge: false,
        points: [
          [-200, 0],
          [200, 0],
        ],
      },
    ],
    buildings: [],
    areas: [],
    landmarks: [],
    spawnPoints: [[0, 0]],
    terrain: { cellSize: 1, cols: 1, rows: 1, minX: 0, minY: 0, waterLevel: -10, heights: "AAA=" },
    props: [],
    perimeter: [],
    adSlots: [],
  };
}

describe("FrameHistory", () => {
  it("evicts oldest frames beyond limit and tracks cursor cleanly across step and seek", () => {
    const history = new FrameHistory<number>(4);
    for (let i = 1; i <= 6; i += 1) history.push(i);

    expect(history.count).toBe(4);
    expect(history.index).toBe(3);
    expect(history.current()).toBe(6);
    expect(history.previous()).toBe(5);
    expect(history.at(0)).toBe(3);
    expect(history.atLatest).toBe(true);

    // Stepping forward at HEAD returns undefined so callers know to step live/extrapolate.
    expect(history.step(1)).toBeUndefined();

    // Step backwards, then forwards inside history.
    expect(history.step(-1)).toBe(5);
    expect(history.step(-2)).toBe(3);
    expect(history.index).toBe(0);
    expect(history.atLatest).toBe(false);

    // Clamps at start and seek works cleanly.
    expect(history.step(-5)).toBe(3);
    expect(history.seek(2)).toBe(5);
    expect(history.index).toBe(2);
    expect(history.step(5)).toBe(6);
    expect(history.atLatest).toBe(true);
  });

  it("trims trailing extrapolated frames when resuming", () => {
    const history = new FrameHistory<{ id: number; extrapolated?: boolean }>(10);
    history.push({ id: 1 });
    history.push({ id: 2 });
    history.push({ id: 3, extrapolated: true });
    history.push({ id: 4, extrapolated: true });
    history.seek(1);

    history.trimWhere((f) => Boolean(f.extrapolated));
    expect(history.count).toBe(2);
    expect(history.current()).toEqual({ id: 2 });
    expect(history.atLatest).toBe(true);
  });
});

describe("extrapolateVisualFrame", () => {
  it("advances own car physics, remote cabs, and traffic velocity without mutating source frame", () => {
    const city = buildFlatCity();
    const world = new CollisionWorld(city);
    const carState = createCarState([0, 0], 0, world);
    carState.vx = 18;
    carState.vy = 0;

    const prev: DevVisualFrame = {
      time: 10,
      skyTime: 100,
      remotes: [],
      traffic: new Map([[7, { x: 10, y: 4, z: 0, heading: 0, deck: false }]]),
      customers: [],
      parcels: [],
      traps: [],
      carrying: false,
    };

    const current: DevVisualFrame = {
      time: 10 + TICK_DT,
      skyTime: 100 + TICK_DT,
      own: {
        pose: { x: carState.x, y: carState.y, z: carState.z, heading: 0 },
        motion: {
          forward: 18,
          steer: 0,
          braking: false,
          reversing: false,
          airborne: false,
          drifting: false,
        },
        spin: 0,
        scaleXZ: 1,
        scaleY: 1,
        cabVisible: true,
        seated: [],
        net: 0,
        vx: 18,
        vy: 0,
        tier: "plain",
        effects: [],
        car: "cabbie",
        persona: "driver",
        look: DEFAULT_LOOK,
        immune: false,
        speedMps: 18,
        carState,
      },
      remotes: [
        {
          net: 2,
          x: 20,
          y: -4,
          z: 0,
          heading: 0,
          vx: 12,
          vy: 0,
          tier: "plain",
          effects: [],
          car: "cabbie",
          persona: "driver",
          look: DEFAULT_LOOK,
        },
      ],
      traffic: new Map([[7, { x: 10 + 15 * TICK_DT, y: 4, z: 0, heading: 0, deck: false }]]),
      customers: [],
      parcels: [],
      traps: [],
      carrying: false,
    };

    const next = extrapolateVisualFrame(current, prev, TICK_DT, world, CARS.cabbie, "sunny", {
      throttle: 1,
      steer: 0,
      handbrake: false,
      nitro: false,
    });

    expect(next.extrapolated).toBe(true);
    expect(next.time).toBeCloseTo(current.time + TICK_DT, 6);
    expect(next.own!.pose.x).toBeGreaterThan(0.2);
    expect(current.own!.pose.x).toBe(0);
    expect(next.remotes[0]!.x).toBeCloseTo(20 + 12 * TICK_DT, 4);
    expect(next.traffic.get(7)!.x).toBeCloseTo(10 + 30 * TICK_DT, 4);
  });
});
