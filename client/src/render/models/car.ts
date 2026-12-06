import {
  AdditiveBlending,
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CARS, DRIVERS, type CabTier, type CarId, type DriverId } from "@taxiworld/shared";
import { DEFAULT_LOOK, type CabLook } from "../../game/cabLook.ts";
import { armRaise, doorSwing, DOOR_SECONDS, PUMP_SECONDS } from "../carMotion.ts";
import {
  LEVEL_GROUND,
  TiltFollower,
  axlesFrom,
  type Axles,
  type WheelGround,
} from "../groundTilt.ts";
import { passengerFigure, type Passenger } from "../passengers.ts";
import { BodyDynamics } from "../suspension.ts";
import { CAB_INTERIOR, cabinLayout, furnishCabin } from "./cabin.ts";
import { buildDriver } from "./driver.ts";
import { modelNode } from "./library.ts";
import { box, paint, reflectSky } from "./parts.ts";

const MAX_WHEEL_ANGLE = 0.5;
const STEERING_TURN = 1.2;
const STEER_RATE = 10;
const BRAKE_GLOW = 3;
const BRAKE_IDLE = 0.6;
const HEADLIGHT_GLOW = 2.4;
const SIGN_GLOW = 0.6;
const DEFAULT_WHEEL_RADIUS = 0.4;
const BODY_PIVOT = 0.55;
const BLUR_FROM = 16;
const BLUR_FULL = 30;
const BLUR_SWAP = 0.55;
const DISC_OFFSET = 0.19;
const HALO_HEAD = { color: "#fff1c4", size: 0.85, opacity: 0.38 };
const HALO_TAIL = { color: "#ff2a2a", size: 0.7, opacity: 0.22, braking: 0.72, grow: 1.35 };
const REVERSE_LIGHT = new Color("#ffffff").multiplyScalar(3);
const PLATES: Record<CarId, string> = { cabbie: "TXW-01", roadster: "TXW-02", hatch: "TXW-03" };
const WHEELS = [
  ["wheel_fl", "steer_fl"],
  ["wheel_fr", "steer_fr"],
  ["wheel_rl", undefined],
  ["wheel_rr", undefined],
] as const;
const RUNNING_GEAR = /^(wheel|steer)_/;
const RIM_MATERIALS = new Set(["rim", "chrome"]);

const PAINT_ROUGHNESS = 0.37;
const PAINT_METALNESS = 0.12;
const REFLECTION = { paint: 1, chrome: 1.3, glass: 1.4 } as const;
const GOLD_PAINT = reflectSky(paint("#d9a930", 0.25, 0.85), REFLECTION.paint);
const CHROME = reflectSky(paint("#e3e7ec", 0.2, 0.9), REFLECTION.chrome);
const ROYAL_TRIM = new MeshStandardMaterial({
  color: "#9b6bff",
  emissive: "#7a3cff",
  emissiveIntensity: 0.8,
  roughness: 0.3,
  metalness: 0.6,
  flatShading: true,
});
export const CAB_GLASS = reflectSky(
  new MeshStandardMaterial({
    name: "glass",
    color: "#0d1820",
    transparent: true,
    opacity: 0.5,
    roughness: 0.05,
    metalness: 0,
    depthWrite: false,
    side: DoubleSide,
  }),
  REFLECTION.glass,
);
const HEADLIGHT = new MeshStandardMaterial({
  name: "light_head",
  color: "#fff6d8",
  emissive: "#fff0c0",
  emissiveIntensity: HEADLIGHT_GLOW,
  roughness: 0.3,
  flatShading: true,
});

export interface CarFrame {
  forward: number;
  heading: number;
  z: number;
  steer: number;
  braking: boolean;
  reversing: boolean;
  airborne: boolean;
  drifting: boolean;
  ground: WheelGround;
}

export const PARKED: CarFrame = {
  forward: 0,
  heading: 0,
  z: 0,
  steer: 0,
  braking: false,
  reversing: false,
  airborne: false,
  drifting: false,
  ground: LEVEL_GROUND,
};

export interface CarRig {
  root: Group;
  axles: Axles;
  passengerSeat: Matrix4 | undefined;
  update(dt: number, frame: CarFrame): void;
  seat(passenger: Passenger | undefined): void;
  celebrate(): void;
  swingDoor(): void;
  dispose(): void;
}

const plates = new Map<CarId, MeshStandardMaterial>();
const plateUvs = new WeakSet<BufferGeometry>();
const signs = new Map<string, MeshStandardMaterial>();
let haloMap: Texture | undefined;
let blurMap: Texture | undefined;
let hackneyMap: Texture | undefined;

function canvasTexture(size: number, draw: (context: CanvasRenderingContext2D) => void): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) draw(context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function haloTexture(): Texture {
  haloMap ??= canvasTexture(64, (context) => {
    const glow = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, "rgba(255,255,255,1)");
    glow.addColorStop(0.2, "rgba(255,255,255,0.75)");
    glow.addColorStop(0.5, "rgba(255,255,255,0.18)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, 64, 64);
  });
  return haloMap;
}

function blurTexture(): Texture {
  blurMap ??= canvasTexture(128, (context) => {
    const hub = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    hub.addColorStop(0, "rgba(235,238,245,0.95)");
    hub.addColorStop(0.2, "rgba(170,176,188,0.85)");
    hub.addColorStop(0.58, "rgba(120,126,138,0.8)");
    hub.addColorStop(0.62, "rgba(34,34,40,0.95)");
    hub.addColorStop(0.97, "rgba(26,26,30,0.95)");
    hub.addColorStop(1, "rgba(26,26,30,0)");
    context.fillStyle = hub;
    context.fillRect(0, 0, 128, 128);
    context.lineWidth = 2;
    for (const [radius, alpha] of [
      [22, 0.5],
      [30, 0.3],
      [44, 0.25],
      [52, 0.2],
    ] as const) {
      context.strokeStyle = `rgba(255,255,255,${alpha})`;
      context.beginPath();
      context.arc(64, 64, radius, 0, Math.PI * 2);
      context.stroke();
    }
  });
  return blurMap;
}

function plateTexture(text: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#f4f1e6";
    context.fillRect(0, 0, 256, 64);
    context.strokeStyle = "#1b1b1f";
    context.lineWidth = 6;
    context.strokeRect(3, 3, 250, 58);
    context.fillStyle = "#1b1b1f";
    context.font = "bold 44px system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, 128, 34);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function plateMaterial(carId: CarId): MeshStandardMaterial {
  let material = plates.get(carId);
  if (!material) {
    material = new MeshStandardMaterial({
      name: "plate",
      map: plateTexture(PLATES[carId]),
      roughness: 0.5,
      flatShading: true,
    });
    plates.set(carId, material);
  }
  return material;
}

function mapPlate(geometry: BufferGeometry): void {
  if (plateUvs.has(geometry)) return;
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const width = max.z - min.z || 1;
  const height = max.y - min.y || 1;
  const position = geometry.getAttribute("position");
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i);
    uv[i * 2] = position.getX(i) > 0 ? (max.z - z) / width : (z - min.z) / width;
    uv[i * 2 + 1] = (position.getY(i) - min.y) / height;
  }
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  plateUvs.add(geometry);
}

function trimMaterial(tier: CabTier): Material | undefined {
  if (tier === "royal") return ROYAL_TRIM;
  return tier === "plain" ? undefined : CHROME;
}

function bodyPaint(carId: CarId, tier: CabTier, color: string | undefined): MeshStandardMaterial {
  if (tier === "gold" || tier === "royal") return GOLD_PAINT;
  return reflectSky(
    paint(color ?? CARS[carId].color, PAINT_ROUGHNESS, PAINT_METALNESS),
    REFLECTION.paint,
  );
}

function hackneyFinish(): Texture {
  hackneyMap ??= canvasTexture(128, (context) => {
    const tile = context.createImageData(128, 128);
    for (let y = 0; y < tile.height; y++) {
      const height = 1 - (y + 0.5) / tile.height;
      const sill = Math.max(0, 1 - height / 0.43) ** 2;
      for (let x = 0; x < tile.width; x++) {
        const u = (x + 0.5) / tile.width;
        const streak =
          (0.5 + 0.5 * Math.sin(Math.PI * 2 * (u * 9 + Math.sin(height * 18) * 0.3))) ** 5;
        const shade = Math.round(255 * (0.99 - sill * (0.26 + 0.1 * streak) - 0.02 * (1 - height)));
        const i = (y * tile.width + x) * 4;
        tile.data[i] = shade;
        tile.data[i + 1] = shade;
        tile.data[i + 2] = shade;
        tile.data[i + 3] = 255;
      }
    }
    context.putImageData(tile, 0, 0);
  });
  return hackneyMap;
}

function projectHackneyPaint(object: Mesh): void {
  const geometry = object.geometry as BufferGeometry;
  if (geometry.getAttribute("uv")) return;
  const position = geometry.getAttribute("position");
  const uv = new Float32Array(position.count * 2);
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
    uv[i * 2] = ramp(point.x + point.z * 0.28, -2.6, 2.6);
    uv[i * 2 + 1] = ramp(point.y, 0.3, 1.72);
  }
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
}

function signMaterial(color: string): MeshStandardMaterial {
  let material = signs.get(color);
  if (!material) {
    material = new MeshStandardMaterial({
      name: "sign",
      color,
      emissive: color,
      emissiveIntensity: SIGN_GLOW,
      roughness: 0.4,
      flatShading: true,
    });
    signs.set(color, material);
  }
  return material;
}

function standIn(carId: CarId): Object3D {
  const model = new Group();
  model.add(box([4, 1.1, 1.9], bodyPaint(carId, "plain", undefined), [0, 0.85, 0]));
  return model;
}

function wheelRadius(wheel: Object3D | undefined): number {
  if (!wheel) return DEFAULT_WHEEL_RADIUS;
  return new Box3().setFromObject(wheel).getSize(new Vector3()).y / 2 || DEFAULT_WHEEL_RADIUS;
}

function ramp(value: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (value - from) / (to - from)));
}

function onChassis(model: Object3D): Group {
  const chassis = new Group();
  chassis.name = "chassis";
  chassis.position.y = BODY_PIVOT;
  const body = new Group();
  body.position.y = -BODY_PIVOT;
  chassis.add(body);
  for (const child of [...model.children]) {
    if (!RUNNING_GEAR.test(child.name)) body.add(child);
  }
  model.add(chassis);
  return chassis;
}

function lightBounds(model: Object3D, material: Material): Box3 | undefined {
  let bounds: Box3 | undefined;
  model.updateMatrixWorld(true);
  model.traverse((object) => {
    if (object instanceof Mesh && object.material === material) {
      bounds = (bounds ?? new Box3()).union(new Box3().setFromObject(object));
    }
  });
  return bounds;
}

interface Lamp {
  sprite: Sprite;
  material: SpriteMaterial;
  strength: number;
}

function halo(color: string, size: number, opacity: number, at: Vector3, direction: 1 | -1): Lamp {
  const material = new SpriteMaterial({
    map: haloTexture(),
    color,
    opacity,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const sprite = new Sprite(material);
  sprite.position.copy(at);
  sprite.scale.setScalar(size);
  sprite.renderOrder = 4;
  const lamp = { sprite, material, strength: opacity };
  const toEye = new Vector3();
  const front = new Vector3();
  sprite.onBeforeRender = (_renderer, _scene, camera) => {
    toEye.setFromMatrixPosition(camera.matrixWorld);
    front.setFromMatrixPosition(sprite.matrixWorld);
    toEye.sub(front).normalize();
    front.setFromMatrixColumn(sprite.matrixWorld, 0).normalize();
    material.opacity = lamp.strength * ramp(direction * front.dot(toEye), 0.05, 0.65);
  };
  return lamp;
}

function pairAcross(bounds: Box3, x: number, inset: number, lift = 0): Vector3[] {
  const y = (bounds.min.y + bounds.max.y) / 2 + lift;
  return [new Vector3(x, y, bounds.min.z + inset), new Vector3(x, y, bounds.max.z - inset)];
}

export function takeGlass(root: Object3D): BufferGeometry | undefined {
  root.updateMatrixWorld(true);
  const panes: Mesh[] = [];
  root.traverse((object) => {
    if (object instanceof Mesh && object.material === CAB_GLASS) panes.push(object);
  });
  const parts = panes.map((pane) => {
    const source = pane.geometry as BufferGeometry;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", source.getAttribute("position").clone());
    geometry.setIndex(source.getIndex());
    pane.removeFromParent();
    return geometry.applyMatrix4(pane.matrixWorld).toNonIndexed();
  });
  const merged = parts.length > 0 ? mergeGeometries(parts) : null;
  for (const part of parts) part.dispose();
  merged?.computeVertexNormals();
  return merged ?? undefined;
}

export function buildCar(
  carId: CarId,
  driverId: DriverId | undefined,
  tier: CabTier = "plain",
  look: CabLook = DEFAULT_LOOK,
): CarRig {
  const root = new Group();
  root.name = `car:${carId}`;
  const source = modelNode(carId, carId);
  const model = source ? source.clone() : standIn(carId);
  root.add(model);
  root.updateMatrixWorld(true);

  const owned: { dispose(): void }[] = [];
  const brake = new MeshStandardMaterial({
    name: "light_brake",
    color: "#7a0d0d",
    emissive: "#ff2a2a",
    emissiveIntensity: BRAKE_IDLE,
    flatShading: true,
  });
  owned.push(brake);
  const painted = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  const swaps = (material: Material, object: Mesh): Material | undefined => {
    const { name } = material;
    if (name.startsWith("paint")) {
      const color = bodyPaint(carId, tier, look.paint);
      const authored = material instanceof MeshStandardMaterial && material.map;
      const preview = source && carId === "cabbie" && typeof document !== "undefined" && !authored;
      if (!(material instanceof MeshStandardMaterial) || (!authored && !preview)) return color;
      if (preview) projectHackneyPaint(object);
      let finish = painted.get(material);
      if (!finish) {
        finish = reflectSky(material.clone(), REFLECTION.paint);
        if (preview) finish.map = hackneyFinish();
        finish.color.copy(color.color);
        if (!finish.roughnessMap) finish.roughness = color.roughness;
        if (!finish.metalnessMap) finish.metalness = color.metalness;
        painted.set(material, finish);
        owned.push(finish);
      }
      return finish;
    }
    if (name.startsWith("sign_#") && look.roofSign) return signMaterial(look.roofSign);
    if (name === "trim") return trimMaterial(tier);
    if (name === "light_brake") return brake;
    if (name === "light_head") return HEADLIGHT;
    if (name === "glass") return CAB_GLASS;
    if (name === "chrome" && material instanceof MeshStandardMaterial) {
      return reflectSky(material, REFLECTION.chrome);
    }
    if (name === "interior") return CAB_INTERIOR;
    if (name === "plate" && typeof document !== "undefined") return plateMaterial(carId);
    return undefined;
  };
  const rims: Mesh[] = [];
  model.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const material = object.material as Material;
    const { name } = material;
    if (name === "plate") mapPlate(object.geometry as BufferGeometry);
    if (RIM_MATERIALS.has(name)) rims.push(object);
    object.material = swaps(material, object) ?? object.material;
    object.castShadow = name !== "glass";
  });

  const seat = model.getObjectByName("driver_seat");
  if (driverId && seat) seat.add(buildDriver(DRIVERS[driverId], look.outfit));
  const cabin = cabinLayout(model);
  const passengerSeat = cabin && furnishCabin(model, cabin);
  const arm = model.getObjectByName("driver_arm");
  const door = model.getObjectByName("door_l");
  const steering = model.getObjectByName("steering_wheel");
  const wheels = WHEELS.map(([spin, steer]) => ({
    spin: model.getObjectByName(spin),
    steer: steer && model.getObjectByName(steer),
  }));
  root.updateMatrixWorld(true);
  const radius = wheelRadius(wheels[0]?.spin);
  const axles = axlesFrom(
    wheels.flatMap(({ spin }) => (spin ? [spin.getWorldPosition(new Vector3())] : [])),
  );
  const chassis = onChassis(model);
  root.updateMatrixWorld(true);
  const seatMatrix = passengerSeat?.matrixWorld.clone();
  let rider: Passenger | undefined;
  let figure: InstancedMesh | undefined;
  const body = new BodyDynamics();
  const tilt = new TiltFollower();
  const lamps = typeof document === "undefined" ? undefined : buildLamps();
  const discs = typeof document === "undefined" ? [] : buildDiscs();
  let pumpTime = PUMP_SECONDS;
  let doorTime = DOOR_SECONDS;
  let steerShown = 0;

  function buildLamps() {
    const head = lightBounds(chassis, HEADLIGHT);
    const tail = lightBounds(chassis, brake);
    const heads = head
      ? pairAcross(head, head.max.x + 0.05, 0.15).map((at) =>
          halo(HALO_HEAD.color, HALO_HEAD.size, HALO_HEAD.opacity, at, 1),
        )
      : [];
    const tails = tail
      ? pairAcross(tail, tail.min.x - 0.05, 0.15).map((at) =>
          halo(HALO_TAIL.color, HALO_TAIL.size, HALO_TAIL.opacity, at, -1),
        )
      : [];
    const reverseMaterial = new MeshBasicMaterial({ color: REVERSE_LIGHT });
    const reverseGeometry = new BoxGeometry(0.05, 0.1, 0.16);
    owned.push(reverseMaterial, reverseGeometry);
    const reverse = new Group();
    reverse.visible = false;
    if (tail) {
      for (const at of pairAcross(tail, tail.min.x - 0.01, 0.15, -0.17)) {
        const lamp = new Mesh(reverseGeometry, reverseMaterial);
        lamp.position.copy(at);
        reverse.add(lamp);
      }
    }
    const lights = new Group();
    lights.name = "lights";
    for (const lamp of [...heads, ...tails]) {
      lights.add(lamp.sprite);
      owned.push(lamp.material);
    }
    lights.add(reverse);
    const frame = chassis.children[0]!;
    frame.add(lights);
    frame.updateMatrixWorld(true);
    const placed: Object3D[] = [...heads, ...tails].map((lamp) => lamp.sprite);
    for (const light of [...placed, ...reverse.children]) {
      frame.worldToLocal(light.position);
    }
    return { tails, reverse };
  }

  function buildDiscs() {
    const geometry = new CircleGeometry(radius * 0.98, 20);
    owned.push(geometry);
    return wheels.flatMap(({ spin }) => {
      if (!spin) return [];
      const material = new MeshBasicMaterial({
        map: blurTexture(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: DoubleSide,
      });
      owned.push(material);
      const disc = new Mesh(geometry, material);
      const side = Math.sign(spin.getWorldPosition(new Vector3()).z) || 1;
      disc.position.z = side * DISC_OFFSET;
      disc.visible = false;
      spin.add(disc);
      const parts = rims.filter((rim) => rim.parent === spin || rim.parent?.parent === spin);
      return [{ disc, material, parts }];
    });
  }

  return {
    root,
    axles,
    passengerSeat: seatMatrix,
    seat(passenger) {
      if (passenger?.customerId === rider?.customerId && passenger?.tint === rider?.tint) return;
      rider = passenger;
      figure?.removeFromParent();
      figure?.dispose();
      figure = passenger && passengerSeat ? passengerFigure(passenger) : undefined;
      if (figure) passengerSeat?.add(figure);
    },
    update(dt, frame) {
      steerShown += (frame.steer - steerShown) * (1 - Math.exp(-STEER_RATE * dt));
      const spin = frame.forward / radius;
      for (const wheel of wheels) {
        if (wheel.spin) wheel.spin.rotation.z -= spin * dt;
        if (wheel.steer) wheel.steer.rotation.y = steerShown * MAX_WHEEL_ANGLE;
      }
      const blur = ramp(Math.abs(spin), BLUR_FROM, BLUR_FULL);
      for (const { disc, material, parts } of discs) {
        disc.visible = blur > 0;
        material.opacity = blur;
        for (const part of parts) part.visible = blur < BLUR_SWAP;
      }
      if (steering) steering.rotation.x = -steerShown * STEERING_TURN;

      const ground = tilt.step(frame.ground, frame.airborne, dt);
      model.position.y = ground.lift;
      model.rotation.set(ground.roll, 0, ground.pitch);
      const pose = body.update(frame, dt);
      chassis.rotation.set(pose.roll, 0, pose.pitch);
      chassis.position.y = BODY_PIVOT + pose.heave;
      chassis.scale.set(1 + pose.squash * 0.5, 1 - pose.squash, 1 + pose.squash * 0.5);

      brake.emissiveIntensity = frame.braking ? BRAKE_GLOW : BRAKE_IDLE;
      if (lamps) {
        for (const lamp of lamps.tails) {
          lamp.strength = frame.braking ? HALO_TAIL.braking : HALO_TAIL.opacity;
          lamp.sprite.scale.setScalar(HALO_TAIL.size * (frame.braking ? HALO_TAIL.grow : 1));
        }
        lamps.reverse.visible = frame.reversing;
      }

      pumpTime += dt;
      doorTime += dt;
      if (arm) arm.rotation.x = -armRaise(pumpTime);
      if (door) door.rotation.y = -doorSwing(doorTime);
    },
    celebrate() {
      pumpTime = 0;
    },
    swingDoor() {
      doorTime = 0;
    },
    dispose() {
      figure?.dispose();
      for (const resource of owned) resource.dispose();
    },
  };
}
