import {
  Group,
  MathUtils,
  Sprite,
  SpriteMaterial,
  Vector3,
  type PerspectiveCamera,
  type Texture,
} from "three";
import type { PlateText } from "../game/objective.ts";
import { toScene } from "./coords.ts";
import { canvasTexture, DISPLAY_FONT } from "./markers.ts";
import { WARM_HIDDEN } from "./warmHidden.ts";

export type PlateKind = PlateText["kind"];

export interface PlateAnchor {
  x: number;
  y: number;
  z: number;
}

export const PLATE_SECONDS: Record<PlateKind, number> = { pickup: 1.9, dropoff: 2.6 };
export const CAB_CLEARANCE = 3;

export const FORCED_LEAVE = 0.15;
export const FONT_WAIT_MS = 2000;
const WIDE_MIN_ASPECT = 1;
const POP_SECONDS = 0.2;
const LEAVE_SECONDS = 0.22;
const BOB_SPEED = 6;
const BOB_HEIGHT = 0.06;
const POP_OVERSHOOT = 2.2;

const TEXTURE_WIDTH = 512;
const TEXTURE_HEIGHT = 256;
const ASPECT_RATIO = TEXTURE_WIDTH / TEXTURE_HEIGHT;
const TILT = 0.07;
const RENDER_ORDER = 1001;

const SHARE = 0.17;
const MAX_WIDTH_SHARE = 0.68;
const FAR_SHARE_RATIO = 0.55;
const NEAR = 14;
const FAR = 45;
const FRAME_MARGIN = 0.04;
const FRAME_BOTTOM = -0.15;
const FRAME_TOP = 0.9;
const FALLBACK_DISTANCE = 14;
const FALLBACK_HEIGHT = 0.45;
const MIN_AHEAD = 1;

export interface PlateFrame {
  alive: boolean;
  scale: number;
  bob: number;
}

function easeOutBack(t: number): number {
  return 1 + (POP_OVERSHOOT + 1) * (t - 1) ** 3 + POP_OVERSHOOT * (t - 1) ** 2;
}

export function plateFrame(
  age: number,
  seconds: number,
  reducedMotion: boolean,
  leave = LEAVE_SECONDS,
): PlateFrame {
  const alive = age >= 0 && age < seconds;
  if (!alive || reducedMotion) return { alive, scale: alive ? 1 : 0, bob: 0 };
  const leaving = Math.max(0, (age - (seconds - leave)) / leave);
  const scale = age < POP_SECONDS ? easeOutBack(age / POP_SECONDS) : 1 - leaving * leaving;
  return { alive, scale, bob: Math.sin(age * BOB_SPEED) * BOB_HEIGHT };
}

export interface LivePlate {
  id: number;
  text: PlateText;
  anchor: PlateAnchor;
  born: number;
  seconds: number;
  leave: number;
}

export class PlateTrack {
  private live: LivePlate | undefined;
  private next: LivePlate | undefined;
  private raised = 0;

  constructor(private readonly reducedMotion = false) {}

  raise(text: PlateText, anchor: PlateAnchor, time: number): void {
    const plate: LivePlate = {
      id: ++this.raised,
      text,
      anchor,
      born: time,
      seconds: PLATE_SECONDS[text.kind],
      leave: LEAVE_SECONDS,
    };
    const live = this.current(time);
    if (!live || this.reducedMotion) {
      this.live = plate;
      this.next = undefined;
      return;
    }
    const age = time - live.born;
    if (live.seconds - age > FORCED_LEAVE) {
      live.seconds = age + FORCED_LEAVE;
      live.leave = FORCED_LEAVE;
    }
    plate.born = live.born + live.seconds;
    this.next = plate;
  }

  current(time: number): LivePlate | undefined {
    if (this.live && time - this.live.born >= this.live.seconds) {
      this.live = this.next && time >= this.next.born ? this.next : undefined;
      if (this.live) this.next = undefined;
    }
    return this.live;
  }

  clear(): void {
    this.live = undefined;
    this.next = undefined;
  }
}

function plateShare(distance: number, aspect: number): number {
  const base = Math.min(SHARE, (MAX_WIDTH_SHARE * aspect) / ASPECT_RATIO);
  return base * MathUtils.lerp(1, FAR_SHARE_RATIO, MathUtils.smoothstep(distance, NEAR, FAR));
}

export interface PlatePlacement {
  position: Vector3;
  height: number;
}

const marker = new Vector3();
const local = new Vector3();
const framed = new Vector3();

export function platePlacement(
  anchor: PlateAnchor,
  camera: PerspectiveCamera,
  out = new Vector3(),
): PlatePlacement {
  camera.updateMatrixWorld();
  toScene(anchor.x, anchor.y, anchor.z, marker);
  const depth = Math.max(MIN_AHEAD, -local.copy(marker).applyMatrix4(camera.matrixWorldInverse).z);
  const view = 2 * Math.tan(MathUtils.degToRad(camera.fov) / 2);
  const share = plateShare(depth, camera.aspect);
  const height = depth * share * view;
  out.copy(marker);
  out.y += CAB_CLEARANCE + height / 2;
  local.copy(out).applyMatrix4(camera.matrixWorldInverse);
  if (local.z > -MIN_AHEAD) {
    const reach = Math.tan(MathUtils.degToRad(camera.fov) / 2) * FALLBACK_DISTANCE;
    local.set(0, reach * FALLBACK_HEIGHT, -FALLBACK_DISTANCE);
    out.copy(local).applyMatrix4(camera.matrixWorld);
    const fallbackHeight = FALLBACK_DISTANCE * plateShare(FALLBACK_DISTANCE, camera.aspect) * view;
    return { position: out, height: fallbackHeight };
  }
  framed.copy(out).project(camera);
  const reachX = Math.max(0, 1 - (share * ASPECT_RATIO) / camera.aspect - FRAME_MARGIN);
  const reachTop = Math.max(FRAME_BOTTOM, FRAME_TOP - share);
  const x = MathUtils.clamp(framed.x, -reachX, reachX);
  const y = MathUtils.clamp(framed.y, FRAME_BOTTOM, reachTop);
  if (x !== framed.x || y !== framed.y) out.set(x, y, framed.z).unproject(camera);
  return { position: out, height };
}

export interface FittedText {
  text: string;
  size: number;
}

export function fitText(
  measure: (text: string, size: number) => number,
  text: string,
  maxWidth: number,
  size: number,
  floor: number,
): FittedText {
  for (let fitted = size; fitted >= floor; fitted -= STEP_SIZE) {
    if (measure(text, fitted) <= maxWidth) return { text, size: fitted };
  }
  let cut = text;
  while (cut.length > 0 && measure(`${cut}…`, floor) > maxWidth) cut = cut.slice(0, -1).trimEnd();
  return { text: `${cut}…`, size: floor };
}

const INK = "#1b1b1f";
const WHITE = "#ffffff";
const LOOK: Record<PlateKind, { slab: string; light: string; shade: string }> = {
  pickup: { slab: "#ffc21a", light: "#fff1a8", shade: "#d98f00" },
  dropoff: { slab: "#3be37a", light: "#c4ffd9", shade: "#14a64a" },
};
const STEP_SIZE = 2;
const DEPTH = 18;
const SLAB = { x: 6, y: 6, width: 480, height: 220, radius: 36 };

function fitted(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  size: number,
  floor: number,
): FittedText {
  const result = fitText(
    (value, step) => {
      context.font = `${step}px ${DISPLAY_FONT}`;
      return context.measureText(value).width;
    },
    text,
    maxWidth,
    size,
    floor,
  );
  context.font = `${result.size}px ${DISPLAY_FONT}`;
  return result;
}

function drawPlate(context: CanvasRenderingContext2D, text: PlateText, wide: boolean): void {
  const look = LOOK[text.kind];
  context.clearRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
  context.lineJoin = "round";
  context.fillStyle = INK;
  for (let step = DEPTH; step > 0; step--) {
    context.beginPath();
    context.roundRect(
      SLAB.x + step * 0.8,
      SLAB.y + step * 0.8,
      SLAB.width,
      SLAB.height,
      SLAB.radius,
    );
    context.fill();
  }
  context.beginPath();
  context.roundRect(SLAB.x, SLAB.y, SLAB.width, SLAB.height, SLAB.radius);
  context.fillStyle = look.slab;
  context.fill();
  context.save();
  context.clip();
  context.fillStyle = look.light;
  context.fillRect(SLAB.x, SLAB.y, SLAB.width, 26);
  context.fillStyle = look.shade;
  context.fillRect(SLAB.x, SLAB.y + SLAB.height - 40, SLAB.width, 40);
  context.restore();
  context.beginPath();
  context.roundRect(SLAB.x, SLAB.y, SLAB.width, SLAB.height, SLAB.radius);
  context.lineWidth = 8;
  context.strokeStyle = INK;
  context.stroke();

  const cx = SLAB.x + SLAB.width / 2;
  const note = wide ? text.note : undefined;
  const line = wide && text.detail ? `${text.line} ${text.detail}` : text.line;
  context.textAlign = "center";
  context.textBaseline = "middle";
  const title = fitted(context, text.title, 440, 96, 60);
  context.lineWidth = 18;
  context.strokeStyle = INK;
  context.strokeText(title.text, cx, note ? 66 : 82);
  context.fillStyle = WHITE;
  context.fillText(title.text, cx, note ? 66 : 82);

  const pillY = note ? 140 : 170;
  context.beginPath();
  context.roundRect(cx - 224, pillY - 32, 448, 64, 32);
  context.fillStyle = INK;
  context.fill();
  const fare = fitted(context, line, 410, 44, 30);
  context.fillStyle = WHITE;
  context.fillText(fare.text, cx, pillY + 2);

  if (note) {
    const small = fitted(context, note, 430, 32, 24);
    context.fillStyle = INK;
    context.fillText(small.text, cx, 198);
  }
}

const PLACEHOLDER: PlateText = {
  kind: "pickup",
  title: "PICK UP!",
  line: "+£0.00",
  detail: "to somewhere",
  note: undefined,
};

export class Plates {
  readonly root = new Group();
  private readonly track: PlateTrack;
  private readonly sprite: Sprite;
  private readonly texture: Texture;
  private drawn = 0;
  private disposed = false;

  constructor(private readonly reducedMotion: boolean) {
    this.track = new PlateTrack(reducedMotion);
    this.texture = canvasTexture(TEXTURE_WIDTH, TEXTURE_HEIGHT, () => {});
    this.sprite = new Sprite(
      new SpriteMaterial({
        map: this.texture,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        fog: false,
        rotation: -TILT,
      }),
    );
    this.sprite.renderOrder = RENDER_ORDER;
    this.sprite.frustumCulled = false;
    this.sprite.visible = false;
    this.root.userData[WARM_HIDDEN] = true;
    this.root.add(this.sprite);
  }

  async prepare(): Promise<Texture[]> {
    const fontReady = document.fonts.load(`44px ${DISPLAY_FONT}`).then(
      () => true,
      () => false,
    );
    const fontTimedOut = new Promise<false>((resolve) => setTimeout(resolve, FONT_WAIT_MS, false));
    const loaded = await Promise.race([fontReady, fontTimedOut]);
    if (this.disposed) return [];
    this.paint(PLACEHOLDER, true);
    if (!loaded) {
      void fontReady.then((arrived) => {
        if (!arrived || this.disposed) return;
        this.paint(PLACEHOLDER, true);
      });
    }
    return [this.texture];
  }

  show(text: PlateText, anchor: PlateAnchor, time: number): void {
    this.track.raise(text, anchor, time);
  }

  expire(): void {
    this.track.clear();
    this.sprite.visible = false;
  }

  update(time: number, camera: PerspectiveCamera): void {
    const live = this.track.current(time);
    const frame =
      live && plateFrame(time - live.born, live.seconds, this.reducedMotion, live.leave);
    this.sprite.visible = Boolean(frame?.alive);
    if (!live || !frame?.alive) return;
    if (live.id !== this.drawn) this.redraw(live, camera.aspect >= WIDE_MIN_ASPECT);
    const { position, height } = platePlacement(live.anchor, camera, this.sprite.position);
    position.y += frame.bob * height;
    const scaled = height * frame.scale;
    this.sprite.scale.set(scaled * ASPECT_RATIO, scaled, 1);
  }

  dispose(): void {
    this.disposed = true;
    this.sprite.material.dispose();
    this.texture.dispose();
    this.root.clear();
  }

  private redraw(live: LivePlate, wide: boolean): void {
    this.paint(live.text, wide);
    this.drawn = live.id;
  }

  private paint(text: PlateText, wide: boolean): void {
    const canvas = this.texture.image as HTMLCanvasElement;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D is not available");
    drawPlate(context, text, wide);
    this.texture.needsUpdate = true;
  }
}
