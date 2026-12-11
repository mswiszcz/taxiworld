import {
  KAIJU_VISUAL_SCALE,
  RC_VISUAL_SCALE,
  defaultPersona,
  encodePersona,
  type Area,
  type CarId,
  type CityEvent,
  type CollisionWorld,
  type CustomerView,
  type EffectKind,
  type Road,
  type TrapView,
} from "@taxiworld/shared";
import { Group, Texture, Vector3 } from "three";
import { DEFAULT_LOOK } from "../game/cabLook.ts";
import { riderArc, riderDoor } from "../game/riderMotion.ts";
import type { Pose } from "../net/interpolation.ts";
import { wheelGround } from "../render/groundTilt.ts";
import { buildCar, PARKED } from "../render/models/car.ts";
import type { MoodVisual } from "../render/moods.ts";
import type { Passenger } from "../render/passengers.ts";
import type { PersonaKit } from "../render/persona/kit.ts";
import type { DrawnGround } from "../render/roadSink.ts";
import type { TrafficPose } from "../render/trafficPoses.ts";
import type { StreetLife } from "../render/streetLife.ts";
import type { QualityProfile } from "../render/quality.ts";
import { WorldView, type Jumper, type WorldViewFrame } from "../render/worldView.ts";
import type { CameraShot, PowerPreview } from "./cameraParams.ts";

type Placement = readonly [x: number, y: number, heading: number];

interface Tableau {
  cab: Placement;
  lift?: number;
  passenger?: Pick<Jumper, "id" | "tint"> & { kerb: [number, number] };
  rival?: Placement;
  rider?: Passenger;
  rivalRider?: Passenger;
  traffic: readonly (readonly [id: number, placement: Placement])[];
  customers?: readonly CustomerView[];
}

export const CAPTURE_TIME = 12;

const TABLEAUX: Record<CameraShot, Tableau> = {
  corner: {
    cab: [-78, -425, 174],
    traffic: [[4, [-97, -423, -6]]],
  },
  pickup: {
    cab: [38, -502, -92],
    passenger: {
      id: 2,
      kerb: [41.3, -502.2],
      tint: "#ed762a",
    },
    traffic: [],
  },
  traffic: {
    cab: [235, -568, 177],
    rival: [226, -573, -4],
    traffic: [
      [4, [214, -573, -4]],
      [8, [197, -566, 176]],
      [11, [186, -571, -4]],
      [16, [173, -563, 176]],
    ],
  },
  air: {
    cab: [-57, -604.9, 175],
    lift: 3.6,
    traffic: [],
  },
  shortcut: {
    cab: [596, 657, -158],
    traffic: [],
  },
  water: {
    cab: [244, -520, 90],
    traffic: [],
  },
  fare: {
    cab: [38, -502, -92],
    rider: { customerId: 2, tint: "#ff3b30" },
    rival: [38.4, -511, -92],
    rivalRider: { customerId: 5, tint: "#22c55e" },
    traffic: [],
  },
};

function placed(world: CollisionWorld, [x, y, degrees]: Placement): Pose {
  return { x, y, z: world.groundHeight(x, y), heading: (degrees * Math.PI) / 180 };
}

function placedTraffic([x, y, degrees]: Placement, deck = false): TrafficPose {
  return { x, y, z: 0, heading: (degrees * Math.PI) / 180, deck };
}

export function cameraActors(
  shot: CameraShot,
  world: CollisionWorld,
  ground: DrawnGround,
  roads: readonly Road[],
  quality: QualityProfile,
  vehicleAtlas: Texture,
  packVehicleAtlas: Texture,
  kit: PersonaKit,
  events: readonly CityEvent[],
  eye: Vector3,
  streetLife: Pick<StreetLife, "grid" | "items">,
  areas: readonly Area[],
  car: CarId,
  exhaust: number,
  power?: PowerPreview,
) {
  const tableau = TABLEAUX[shot];
  const parked = placed(world, tableau.cab);
  const cab = { ...parked, z: parked.z + (tableau.lift ?? 0) };
  const door = riderDoor(cab, 1);
  const passenger = tableau.passenger;
  const persona = defaultPersona("male");
  const rig = buildCar(car, { persona, kit }, "plain", {
    ...DEFAULT_LOOK,
    parts: { ...DEFAULT_LOOK.parts, exhaust },
  });
  rig.root.position.set(cab.x, cab.z, -cab.y);
  rig.root.rotation.y = cab.heading;
  const previewEffect: EffectKind | undefined = power && power !== "traps" ? power : undefined;
  const rigScale =
    previewEffect === "rc" ? RC_VISUAL_SCALE : previewEffect === "kaiju" ? KAIJU_VISUAL_SCALE : 1;
  rig.root.scale.setScalar(rigScale);
  if (tableau.passenger) rig.swingDoor();
  rig.seat(tableau.rider ? [tableau.rider] : []);
  rig.update(0.35, {
    ...PARKED,
    heading: cab.heading,
    z: cab.z,
    braking: shot === "pickup",
    airborne: tableau.lift !== undefined,
    ground: wheelGround(
      (x, y) => ground.height(x, y, cab.z),
      cab.x,
      cab.y,
      cab.z,
      cab.heading,
      rig.axles,
    ),
  });

  rig.root.updateMatrixWorld(true);
  const actors = new WorldView(
    world,
    ground,
    roads,
    0,
    quality.fullCabBuilds,
    quality.trafficWheelRange,
    vehicleAtlas,
    packVehicleAtlas,
    kit,
    events,
    streetLife.grid,
    areas,
    streetLife.items,
  );
  const cos = Math.cos(cab.heading);
  const sin = Math.sin(cab.heading);
  const previewSpeed =
    previewEffect === "midas" ||
    previewEffect === "overdrive" ||
    previewEffect === "rc" ||
    previewEffect === "oily" ||
    previewEffect === "superBumper"
      ? 18
      : previewEffect === "driftStorm"
        ? 16
        : 0;
  const previewSide = previewEffect === "driftStorm" ? 7 : 0;
  const previewEffects: EffectKind[] = previewEffect ? [previewEffect] : [];
  const previewTraps: TrapView[] =
    power === "traps"
      ? [
          {
            id: 1,
            kind: "oilSlick",
            x: cab.x + cos * 3.8 + sin * 3.6,
            y: cab.y + sin * 3.8 - cos * 3.6,
          },
          {
            id: 2,
            kind: "rocketSpring",
            x: cab.x - cos * 3.6 + sin * 2.4,
            y: cab.y - sin * 3.6 - cos * 2.4,
          },
        ]
      : [];
  const settledMorph =
    previewEffect === "rc" || previewEffect === "kaiju"
      ? {
          form: "cab" as const,
          cabVisible: true,
          busVisible: false,
          scaleXZ: rigScale,
          scaleY: rigScale,
          lift: previewEffect === "kaiju" ? 0.72 : 0,
          arrowLift: 0,
          tagLift: 0,
          swapped: false,
        }
      : undefined;
  const frame: WorldViewFrame = {
    eye,
    time: CAPTURE_TIME,
    dt: 0,
    own: {
      ...cab,
      net: 0,
      vx: cos * previewSpeed - sin * previewSide,
      vy: sin * previewSpeed + cos * previewSide,
      car,
      persona: encodePersona(persona),
      tier: "plain",
      effects: previewEffects,
      look: DEFAULT_LOOK,
      braking: shot === "pickup",
      frame: rig.body.matrixWorld,
      morph: settledMorph,
    },
    remotes: tableau.rival
      ? [
          {
            ...placed(world, tableau.rival),
            net: 1,
            vx: 0,
            vy: 0,
            car: "cabbie",
            persona: encodePersona(defaultPersona("female")),
            tier: "plain",
            effects: previewEffects,
            look: { ...DEFAULT_LOOK, paint: "#395D8B" },
            passengers: tableau.rivalRider ? [tableau.rivalRider] : [],
          },
        ]
      : [],
    traffic: new Map(
      tableau.traffic.map(([id, placement]) => [id, placedTraffic(placement, shot === "traffic")]),
    ),
    customers: tableau.customers ?? [],
    hiddenCustomers: new Set(),
    carrying: false,
    jumpers: passenger
      ? [
          {
            ...riderArc(passenger.kerb, door, 0.58, 0.9, "board"),
            id: passenger.id,
            tint: passenger.tint,
            yaw: Math.atan2(door[1] - passenger.kerb[1], door[0] - passenger.kerb[0]),
            mood: "leap",
            progress: 0.58,
          },
        ]
      : [],
    parcels: [],
    traps: previewTraps,
  };
  if (previewEffect === "midas") {
    const dt = 1 / 30;
    for (let i = 12; i >= 1; i--) {
      actors.update({ ...frame, time: CAPTURE_TIME - i * dt, dt });
      actors.particles.update(dt, eye);
    }
  }
  actors.update(frame);
  const root = new Group().add(rig.root, actors.root);
  return {
    root,
    cab: rig.root,
    pose: cab,
    rival: tableau.rival && placed(world, tableau.rival),
    focus: new Vector3(cab.x, cab.z, -cab.y),
    faceCamera: () => actors.update(frame),
    setMood: (visual: Pick<MoodVisual, "lampScale" | "underglowScale">) => {
      actors.setMood(visual);
      actors.update(frame);
    },
    cheer: (onCheer: NonNullable<WorldView["onCheer"]>) => {
      actors.cheer(CAPTURE_TIME);
      actors.onCheer = onCheer;
      actors.update(frame);
      actors.onCheer = undefined;
    },
    shield: () => {
      if (frame.own) frame.own.immune = true;
      for (const remote of frame.remotes) remote.immune = true;
      actors.update(frame);
    },
  };
}

export interface CrowdScene {
  roads: readonly Road[];
  areas: readonly Area[];
  events: readonly CityEvent[];
  streetLife: Pick<StreetLife, "grid" | "items">;
}

export function parkedCab(
  world: CollisionWorld,
  ground: DrawnGround,
  { x, y, heading }: { x: number; y: number; heading: number },
  kit: PersonaKit,
  { roads, areas, events, streetLife }: CrowdScene,
) {
  const pose = placed(world, [x, y, heading]);
  const rig = buildCar("cabbie", { persona: defaultPersona("male"), kit });
  rig.root.position.set(pose.x, pose.z, -pose.y);
  rig.root.rotation.y = pose.heading;
  rig.update(0.35, {
    ...PARKED,
    heading: pose.heading,
    z: pose.z,
    ground: wheelGround(
      (gx, gy) => ground.height(gx, gy, pose.z),
      pose.x,
      pose.y,
      pose.z,
      pose.heading,
      rig.axles,
    ),
  });
  const crowd = new WorldView(
    world,
    ground,
    roads,
    0,
    0,
    0,
    new Texture(),
    new Texture(),
    kit,
    events,
    streetLife.grid,
    areas,
    streetLife.items,
  );
  crowd.update({
    time: CAPTURE_TIME,
    dt: 0,
    own: {
      ...pose,
      net: 0,
      vx: 0,
      vy: 0,
      car: "cabbie",
      persona: encodePersona(defaultPersona("male")),
      tier: "plain",
      effects: [],
      look: DEFAULT_LOOK,
      frame: rig.body.matrixWorld,
    },
    remotes: [],
    traffic: new Map(),
    customers: [],
    hiddenCustomers: new Set(),
    carrying: false,
    jumpers: [],
    parcels: [],
  });
  return {
    root: new Group().add(rig.root, crowd.root),
    pose,
    setMood: (visual: Pick<MoodVisual, "lampScale" | "underglowScale">) => {
      crowd.setMood(visual);
      crowd.update({
        time: CAPTURE_TIME,
        dt: 0,
        own: {
          ...pose,
          net: 0,
          vx: 0,
          vy: 0,
          car: "cabbie",
          persona: encodePersona(defaultPersona("male")),
          tier: "plain",
          effects: [],
          look: DEFAULT_LOOK,
          frame: rig.body.matrixWorld,
        },
        remotes: [],
        traffic: new Map(),
        customers: [],
        hiddenCustomers: new Set(),
        carrying: false,
        jumpers: [],
        parcels: [],
      });
    },
  };
}
