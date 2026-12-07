import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  CAR_IDS,
  PERSONA_BODIES,
  dayKey,
  defaultPersona,
  encodePersona,
  type CityData,
  type ServerMessage,
} from "@taxiworld/shared";
import { createCityRuntime } from "../src/game/simulation.ts";
import { World } from "../src/game/world.ts";

const HUMANS = Number(process.env.HUMANS ?? 100);
const BOTS = Number(process.env.BOTS ?? 20);
const WARMUP_TICKS = 300;
const MEASURED_TICKS = Number(process.env.TICKS ?? 900);

const path = fileURLToPath(new URL("../../shared/data/london.json", import.meta.url));
const buildStart = performance.now();
const city = createCityRuntime("london", JSON.parse(readFileSync(path, "utf8")) as CityData);
const buildMs = performance.now() - buildStart;

let seed = 7;
const random = () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed / 2_147_483_648;
};

const world = new World(
  "bench",
  city,
  dayKey(new Date()),
  { record: () => undefined },
  {
    random,
    botTarget: HUMANS + BOTS,
  },
);
let snapshotBytes = 0;
let snapshots = 0;
let largestSnapshot = 0;
let eventBytes = 0;
for (let i = 0; i < HUMANS; i++) {
  world.add(
    {
      id: `human-${i}`,
      name: `Driver${i}`,
      car: CAR_IDS[i % CAR_IDS.length]!,
      persona: encodePersona(defaultPersona(PERSONA_BODIES[i % PERSONA_BODIES.length]!)),
      guest: true,
      bot: false,
      platform: "web",
      body: "hackney",
      loadout: { tuning: {}, cosmetics: {} },
      passport: null,
    },
    {
      send: (message: ServerMessage) => {
        const bytes = Buffer.byteLength(JSON.stringify(message));
        if (message.t === "snapshot") {
          snapshotBytes += bytes;
          largestSnapshot = Math.max(largestSnapshot, bytes);
          snapshots++;
        } else if (message.t === "events") eventBytes += bytes;
      },
    },
  );
}

const eventCounts: Record<string, number> = {};
const simulationStep = world.simulation.step.bind(world.simulation);
world.simulation.step = () => {
  const events = simulationStep();
  for (const event of events) eventCounts[event.kind] = (eventCounts[event.kind] ?? 0) + 1;
  return events;
};

const durations: number[] = [];
let seq = 0;
for (let tick = 0; tick < WARMUP_TICKS + MEASURED_TICKS; tick++) {
  if (tick % 60 === 0) {
    for (let i = 0; i < HUMANS; i++) {
      world.handle(`human-${i}`, {
        t: "input",
        seq: ++seq,
        throttle: random() < 0.85 ? 1 : -1,
        steer: random() * 2 - 1,
        handbrake: random() < 0.1,
        nitro: random() < 0.1,
      });
      if (random() < 0.3) world.handle(`human-${i}`, { t: "useItem" });
    }
  }
  if (tick === WARMUP_TICKS) {
    snapshotBytes = 0;
    snapshots = 0;
    largestSnapshot = 0;
    eventBytes = 0;
    for (const kind of Object.keys(eventCounts)) delete eventCounts[kind];
  }
  const start = performance.now();
  world.step();
  if (tick >= WARMUP_TICKS) durations.push(performance.now() - start);
}

durations.sort((a, b) => a - b);
const mean = durations.reduce((sum, d) => sum + d, 0) / durations.length;
const percentile = (p: number) => durations[Math.floor(durations.length * p)]!.toFixed(2);
const simulation = world.simulation;
const cabs = [...simulation.cabs()];
const bots = cabs.filter((cab) => cab.profile.bot);
console.log(
  JSON.stringify(
    {
      humans: HUMANS,
      bots: bots.length,
      traffic: simulation.traffic.cars.length,
      customers: simulation.customers.all.length,
      parcels: simulation.parcels.parcels.length,
      cityBuildMs: Number(buildMs.toFixed(1)),
      tickMs: {
        mean: mean.toFixed(2),
        p50: percentile(0.5),
        p95: percentile(0.95),
        max: percentile(0.999),
      },
      bytesPerSnapshot: { mean: Math.round(snapshotBytes / snapshots), max: largestSnapshot },
      eventBytesPerClientPerSecond: Math.round(eventBytes / HUMANS / (MEASURED_TICKS / 30)),
      measuredSeconds: MEASURED_TICKS / 30,
      events: eventCounts,
    },
    null,
    2,
  ),
);
