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

const POP_SECONDS = 0.2;
const LEAVE_SECONDS = 0.22;
const BOB_SPEED = 6;
const BOB_HEIGHT = 0.06;
const POP_OVERSHOOT = 2.2;

const TEXTURE_WIDTH = 512;
const TEXTURE_HEIGHT = 256;
const ASPECT_RATIO = TEXTURE_WIDTH / TEXTURE_HEIGHT;
const TILT = 0.05;
const RENDER_ORDER = 1001;

const SHARE = 0.17;
const MAX_WIDTH_SHARE = 0.62;
const FAR_SHARE_RATIO = 0.55;
const NEAR = 14;
const FAR = 45;
const FRAME_X = 0.6;
const FRAME_BOTTOM = -0.15;
const FRAME_TOP = 0.7;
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

export function plateFrame(age: number, seconds: number, reducedMotion: boolean): PlateFrame {
  const alive = age >= 0 && age < seconds;
  if (!alive || reducedMotion) return { alive, scale: alive ? 1 : 0, bob: 0 };
  const leaving = Math.max(0, (age - (seconds - LEAVE_SECONDS)) / LEAVE_SECONDS);
  const scale = age < POP_SECONDS ? easeOutBack(age / POP_SECONDS) : 1 - leaving * leaving;
  return { alive, scale, bob: Math.sin(age * BOB_SPEED) * BOB_HEIGHT };
}

export interface LivePlate {
  id: number;
  text: PlateText;
  anchor: PlateAnchor;
  born: number;
}

export class PlateTrack {
  private live: LivePlate | undefined;
  private raised = 0;

  raise(text: PlateText, anchor: PlateAnchor, time: number): void {
    this.live = { id: ++this.raised, text, anchor, born: time };
  }

  current(time: number): LivePlate | undefined {
    if (this.live && time - this.live.born >= PLATE_SECONDS[this.live.text.kind]) {
      this.live = undefined;
    }
    return this.live;
  }

  clear(): void {
    this.live = undefined;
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
const eye = new Vector3();
const local = new Vector3();
const framed = new Vector3();

export function platePlacement(
  anchor: PlateAnchor,
  camera: PerspectiveCamera,
  out = new Vector3(),
): PlatePlacement {
  camera.updateMatrixWorld();
  toScene(anchor.x, anchor.y, anchor.z, marker);
  camera.getWorldPosition(eye);
  const distance = eye.distanceTo(marker);
  const view = 2 * Math.tan(MathUtils.degToRad(camera.fov) / 2);
  const height = distance * plateShare(distance, camera.aspect) * view;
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
  const x = MathUtils.clamp(framed.x, -FRAME_X, FRAME_X);
  const y = MathUtils.clamp(framed.y, FRAME_BOTTOM, FRAME_TOP);
  if (x !== framed.x || y !== framed.y) out.set(x, y, framed.z).unproject(camera);
  return { position: out, height };
}

const INK = "#1b1b1f";
const WHITE = "#ffffff";
const LOOK: Record<PlateKind, { slab: string; light: string; shade: string }> = {
  pickup: { slab: "#ffc21a", light: "#fff1a8", shade: "#d98f00" },
  dropoff: { slab: "#3be37a", light: "#c4ffd9", shade: "#14a64a" },
};
const DEPTH = 10;
const SLAB = { x: 6, y: 6, width: 488, height: 226, radius: 36 };

function drawPlate(context: CanvasRenderingContext2D, text: PlateText): void {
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
  context.fillRect(SLAB.x, SLAB.y, SLAB.width, 18);
  context.fillStyle = look.shade;
  context.fillRect(SLAB.x, SLAB.y + SLAB.height - 30, SLAB.width, 30);
  context.restore();
  context.beginPath();
  context.roundRect(SLAB.x, SLAB.y, SLAB.width, SLAB.height, SLAB.radius);
  context.lineWidth = 8;
  context.strokeStyle = INK;
  context.stroke();

  const cx = SLAB.x + SLAB.width / 2;
  const { note } = text;
  const noted = note !== undefined;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = `96px ${DISPLAY_FONT}`;
  context.lineWidth = 18;
  context.strokeStyle = INK;
  context.strokeText(text.title, cx, noted ? 66 : 82, 440);
  context.fillStyle = WHITE;
  context.fillText(text.title, cx, noted ? 66 : 82, 440);

  const pillY = noted ? 140 : 170;
  context.beginPath();
  context.roundRect(cx - 224, pillY - 32, 448, 64, 32);
  context.fillStyle = INK;
  context.fill();
  context.font = `44px ${DISPLAY_FONT}`;
  context.fillStyle = WHITE;
  context.fillText(text.line, cx, pillY + 2, 410);

  if (note) {
    context.font = `32px ${DISPLAY_FONT}`;
    context.fillStyle = INK;
    context.fillText(note, cx, 198, 430);
  }
}

export class Plates {
  readonly root = new Group();
  private readonly track = new PlateTrack();
  private readonly sprite: Sprite;
  private readonly texture: Texture;
  private drawn = 0;
  private disposed = false;

  constructor(private readonly reducedMotion: boolean) {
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
    await document.fonts.load(`44px ${DISPLAY_FONT}`).catch(() => undefined);
    return this.disposed ? [] : [this.texture];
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
      live && plateFrame(time - live.born, PLATE_SECONDS[live.text.kind], this.reducedMotion);
    this.sprite.visible = Boolean(frame?.alive);
    if (!live || !frame?.alive) return;
    if (live.id !== this.drawn) this.redraw(live);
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

  private redraw(live: LivePlate): void {
    const canvas = this.texture.image as HTMLCanvasElement;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D is not available");
    drawPlate(context, live.text);
    this.texture.needsUpdate = true;
    this.drawn = live.id;
  }
}
