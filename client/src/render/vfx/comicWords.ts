import {
  CanvasTexture,
  Group,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  type PerspectiveCamera,
  type Texture,
} from "three";
import { carContact, type BodyShape } from "@taxiworld/shared";
import type { TrafficContact } from "../../net/prediction.ts";
import type { Momentum } from "./cabEffects.ts";
import { toScene } from "../coords.ts";

export type HitKind =
  | "smash"
  | "soft"
  | "bump"
  | "poach"
  | "bash"
  | "clash"
  | "wall"
  | "landing"
  | "stunt"
  | "stuntDouble"
  | "superBumper"
  | "ankleBite"
  | "vault"
  | "vaultSlam"
  | "pinball"
  | "midas"
  | "tubeExpress"
  | "royalEscort"
  | "oilSlick"
  | "rocketSpring"
  | "driftStorm"
  | "slingshot"
  | "cone"
  | "barrier"
  | "sign";

export interface ComicWord {
  text: string;
  fill: string;
  burst: string;
}

const INK = "#1B1B1F";
const TAXI = "#FFC21A";
const ORANGE = "#FF8A00";
const PURPLE = "#5B2BC2";
const GO = "#3BE37A";
const STOP = "#FF4D5E";
const WHITE = "#FFFFFF";

const WORDS: Record<HitKind, { texts: readonly string[]; fill: string; burst: string }> = {
  smash: { texts: ["BAM!", "CRASH!", "SMASH!", "KRAK!"], fill: TAXI, burst: STOP },
  soft: { texts: ["POOF!", "FWUMP!"], fill: WHITE, burst: GO },
  bump: { texts: ["BONK!", "WHAM!", "THUD!"], fill: TAXI, burst: PURPLE },
  poach: { texts: ["POW!"], fill: WHITE, burst: STOP },
  bash: { texts: ["WHAM!", "SMASH!"], fill: TAXI, burst: STOP },
  clash: { texts: ["CLASH!", "CLANG!"], fill: WHITE, burst: "#2fd0ff" },
  wall: { texts: ["CLANG!"], fill: WHITE, burst: PURPLE },
  landing: { texts: ["THUMP!"], fill: TAXI, burst: ORANGE },
  stunt: { texts: ["STUNT!", "CLEAN!", "WAVE-DASH!", "SICK!"], fill: TAXI, burst: "#38f2ff" },
  stuntDouble: {
    texts: ["DOUBLE STUNT!", "MEGA FLIP!", "INSANE!"],
    fill: WHITE,
    burst: "#ffd83d",
  },
  superBumper: { texts: ["BOING!", "YEET!", "BUMPED!"], fill: WHITE, burst: "#ff2d95" },
  ankleBite: { texts: ["BITE!", "TRIPPED!"], fill: TAXI, burst: GO },
  vault: { texts: ["VAULT!", "BOING!"], fill: WHITE, burst: "#a855f7" },
  vaultSlam: { texts: ["SLAM!"], fill: TAXI, burst: "#a855f7" },
  pinball: { texts: ["BOING!", "PING!", "ZING!"], fill: WHITE, burst: "#ec4899" },
  midas: { texts: ["MIDAS!", "JACKPOT!"], fill: TAXI, burst: "#eab308" },
  tubeExpress: { texts: ["MIND THE GAP!", "EXPRESS!"], fill: WHITE, burst: "#6366f1" },
  royalEscort: { texts: ["ESCORT!", "MAKE WAY!"], fill: WHITE, burst: "#2563eb" },
  oilSlick: { texts: ["SLIP!", "WHOOPS!"], fill: WHITE, burst: "#c026d3" },
  rocketSpring: { texts: ["YEET!", "BOING!"], fill: TAXI, burst: "#f97316" },
  driftStorm: { texts: ["ZAP!", "STORM!"], fill: TAXI, burst: "#a3e635" },
  slingshot: { texts: ["SLINGSHOT!", "WHOOSH!"], fill: WHITE, burst: "#0EA5E9" },
  cone: { texts: ["CONE!"], fill: WHITE, burst: ORANGE },
  barrier: { texts: ["BARRIER!"], fill: TAXI, burst: STOP },
  sign: { texts: ["SIGN!"], fill: WHITE, burst: STOP },
};

const PROP_HITS: Readonly<Record<string, HitKind>> = {
  planter: "soft",
  flower_planter: "soft",
  tree_small: "soft",
  bush: "soft",
  hedge: "soft",
  stall: "soft",
  cone: "cone",
  barrier: "barrier",
  bump_sign: "sign",
  road_end_sign: "sign",
};

export function propHitKind(kind: string): HitKind {
  return PROP_HITS[kind] ?? "smash";
}

function hash(seed: number): number {
  let h = Math.imul(Math.floor(seed) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function comicWord(kind: HitKind, seed: number): ComicWord {
  const { texts, fill, burst } = WORDS[kind];
  return { text: texts[hash(seed) % texts.length]!, fill, burst };
}

export function everyWord(): ComicWord[] {
  return Object.values(WORDS).flatMap(({ texts, fill, burst }) =>
    texts.map((text) => ({ text, fill, burst })),
  );
}

function wordKey(word: ComicWord): string {
  return `${word.text}|${word.fill}|${word.burst}`;
}

export const WORD_LIMITS = {
  alive: 4,
  perSourceSeconds: 0.25,
  range: 40,
};

const LIFE = 0.8;
const QUICK_LIFE = 0.5;
const POP_SECONDS = 0.14;
const FADE_FROM = 0.55;
const RISE = 1.6;
const WOBBLE = 0.14;
const PRIORITY: Partial<Record<HitKind, number>> = { poach: 1, clash: 1, slingshot: 1 };

export interface WordFrame {
  alive: boolean;
  scale: number;
  lift: number;
  opacity: number;
  rotation: number;
}

function easeOutBack(t: number): number {
  const c = 2.2;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
}

export function wordFrame(age: number, reducedMotion: boolean, out: WordFrame): WordFrame {
  const life = reducedMotion ? QUICK_LIFE : LIFE;
  const t = age / life;
  out.alive = age >= 0 && t < 1;
  if (!out.alive) {
    out.opacity = 0;
    return out;
  }
  out.scale = reducedMotion ? 1 : easeOutBack(Math.min(1, age / POP_SECONDS));
  out.lift = t * RISE;
  out.rotation = reducedMotion ? 0 : Math.sin(age * 26) * WOBBLE * (1 - t);
  out.opacity = t < FADE_FROM ? 1 : (1 - t) / (1 - FADE_FROM);
  return out;
}

export interface HitRequest {
  kind: HitKind;
  seed: number;
  source: number;
  own: boolean;
  x: number;
  y: number;
  z: number;
}

export interface WordSlot {
  active: boolean;
  born: number;
  source: number;
  kind: HitKind;
  word: ComicWord;
  x: number;
  y: number;
  z: number;
}

export class WordPool {
  readonly slots: WordSlot[];
  private readonly last = new Map<number, { time: number; slot: number }>();

  constructor(private readonly reducedMotion: boolean) {
    this.slots = Array.from({ length: WORD_LIMITS.alive }, () => ({
      active: false,
      born: 0,
      source: 0,
      kind: "smash" as HitKind,
      word: comicWord("smash", 0),
      x: 0,
      y: 0,
      z: 0,
    }));
  }

  spawn(hit: HitRequest, time: number, distance: number): number | undefined {
    if (!hit.own && distance > WORD_LIMITS.range) return undefined;
    const previous = this.last.get(hit.source);
    let index: number;
    if (previous && time - previous.time < WORD_LIMITS.perSourceSeconds) {
      const slot = this.slots[previous.slot]!;
      const upgrade =
        slot.active &&
        slot.source === hit.source &&
        (PRIORITY[hit.kind] ?? 0) > (PRIORITY[slot.kind] ?? 0);
      if (!upgrade) return undefined;
      index = previous.slot;
    } else {
      index = this.freeSlot();
    }
    const slot = this.slots[index]!;
    slot.active = true;
    slot.born = time;
    slot.source = hit.source;
    slot.kind = hit.kind;
    slot.word = comicWord(hit.kind, hit.seed);
    slot.x = hit.x;
    slot.y = hit.y;
    slot.z = hit.z;
    this.last.set(hit.source, { time, slot: index });
    if (this.last.size > 64) this.forget(time);
    return index;
  }

  frame(index: number, time: number, out: WordFrame): WordFrame {
    const slot = this.slots[index]!;
    if (!slot.active) {
      out.alive = false;
      out.opacity = 0;
      return out;
    }
    wordFrame(time - slot.born, this.reducedMotion, out);
    if (!out.alive) slot.active = false;
    return out;
  }

  expire(): void {
    for (const slot of this.slots) slot.active = false;
    this.last.clear();
  }

  private freeSlot(): number {
    let oldest = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]!;
      if (!slot.active) return i;
      if (slot.born < this.slots[oldest]!.born) oldest = i;
    }
    return oldest;
  }

  private forget(time: number): void {
    for (const [source, entry] of this.last) {
      if (time - entry.time >= WORD_LIMITS.perSourceSeconds) this.last.delete(source);
    }
  }
}

export interface BumpBody {
  source: number;
  own: boolean;
  traffic: boolean;
  knocked?: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  heading: number;
  body: BodyShape;
}

export interface Bump {
  source: number;
  own: boolean;
  seed: number;
  x: number;
  y: number;
  z: number;
  closing: number;
  vx: number;
  vy: number;
}

const BUMP_SLACK = 0.25;
const BUMP_HEIGHT = 1.2;
const BUMP_CLOSING = 3;

export class BumpWatch {
  private touching = new Set<string>();
  private next = new Set<string>();

  update(bodies: readonly BumpBody[], out: Bump[]): Bump[] {
    out.length = 0;
    this.next.clear();
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i]!;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j]!;
        if (a.traffic && b.traffic && !a.knocked && !b.knocked) continue;
        if ((a.own && b.traffic) || (b.own && a.traffic)) continue;
        if (Math.abs(a.z - b.z) > BUMP_HEIGHT) continue;
        const contact = carContact(a, a.body, b, b.body, BUMP_SLACK);
        if (!contact) continue;
        const key = a.source < b.source ? `${a.source}:${b.source}` : `${b.source}:${a.source}`;
        this.next.add(key);
        if (this.touching.has(key)) continue;
        const closing = (a.vx - b.vx) * contact.nx + (a.vy - b.vy) * contact.ny;
        if (closing < BUMP_CLOSING) continue;
        const lead = b.own || (b.traffic === false && a.traffic) ? b : a;
        out.push({
          source: lead.source,
          own: a.own || b.own,
          seed: Math.min(a.source, b.source) * 7919 + Math.max(a.source, b.source),
          x: contact.x,
          y: contact.y,
          z: Math.max(a.z, b.z),
          closing,
          vx: (a.vx + b.vx) / 2,
          vy: (a.vy + b.vy) / 2,
        });
      }
    }
    [this.touching, this.next] = [this.next, this.touching];
    return out;
  }
}

type ContactHit = Pick<TrafficContact, "id" | "x" | "y" | "z" | "closing" | "after">;

export function trafficBump(contact: ContactHit, source: number, cab: Momentum): Bump | undefined {
  if (contact.closing < BUMP_CLOSING) return undefined;
  return {
    source,
    own: true,
    seed: source * 7919 + contact.id,
    x: contact.x,
    y: contact.y,
    z: contact.z,
    closing: contact.closing,
    vx: (cab.vx + contact.after.vx) / 2,
    vy: (cab.vy + contact.after.vy) / 2,
  };
}

export class TrafficHits {
  private touching = new Set<number>();

  update(contacts: readonly ContactHit[], source: number, cab: Momentum, out: Bump[]): Bump[] {
    out.length = 0;
    for (const contact of contacts) {
      if (this.touching.has(contact.id)) continue;
      const bump = trafficBump(contact, source, cab);
      if (bump) out.push(bump);
    }
    this.touching = new Set(contacts.map((contact) => contact.id));
    return out;
  }

  clear(): void {
    this.touching.clear();
  }
}

const CLANG_SPEED = 7;

export class WallWatch {
  private touching = false;

  update(hitWall: boolean, speedBefore: number): boolean {
    const clang = hitWall && !this.touching && speedBefore >= CLANG_SPEED;
    this.touching = hitWall;
    return clang;
  }
}

const TEXTURE_WIDTH = 256;
const TEXTURE_HEIGHT = 128;
const SPIKES = 13;
const FONT_SIZE = 56;
const FONT = "'Lilita One', 'Arial Black', system-ui, sans-serif";
const FONT_WAIT_MS = 2000;

function drawWord(word: ComicWord): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_WIDTH;
  canvas.height = TEXTURE_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is not available");
  const cx = TEXTURE_WIDTH / 2;
  const cy = TEXTURE_HEIGHT / 2;
  const jitter = hash(word.text.length * 131 + word.text.charCodeAt(0));
  context.beginPath();
  for (let i = 0; i < SPIKES * 2; i++) {
    const angle = (i / (SPIKES * 2)) * Math.PI * 2;
    const wobble = ((jitter >>> (i % 24)) & 7) / 7;
    const reach = i % 2 === 0 ? 0.92 + wobble * 0.08 : 0.62 + wobble * 0.08;
    context.lineTo(cx + Math.cos(angle) * reach * 124, cy + Math.sin(angle) * reach * 60);
  }
  context.closePath();
  context.lineJoin = "round";
  context.lineWidth = 6;
  context.strokeStyle = INK;
  context.fillStyle = word.burst;
  context.fill();
  context.stroke();
  context.translate(cx, cy + 2);
  context.rotate(-0.08);
  let size = FONT_SIZE;
  context.font = `${size}px ${FONT}`;
  const width = context.measureText(word.text).width;
  if (width > 190) {
    size = Math.floor((size * 190) / width);
    context.font = `${size}px ${FONT}`;
  }
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineWidth = Math.max(8, size * 0.22);
  context.strokeStyle = INK;
  context.fillStyle = INK;
  context.fillText(word.text, 3, 5);
  context.strokeText(word.text, 0, 0);
  context.fillStyle = word.fill;
  context.fillText(word.text, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const LIFT_BASE = 2.4;
const SCREEN_SHARE = 0.15;
const FAR_SHARE = 0.08;
const NEAR = 12;

export function wordShare(distance: number): number {
  const far = Math.min(1, Math.max(0, (distance - NEAR) / (WORD_LIMITS.range + NEAR)));
  return SCREEN_SHARE + (FAR_SHARE - SCREEN_SHARE) * far;
}

export class ComicWords {
  readonly root = new Group();
  private readonly pool: WordPool;
  private readonly sprites: Sprite[];
  private readonly textures = new Map<string, CanvasTexture>();
  private readonly frame: WordFrame = { alive: false, scale: 1, lift: 0, opacity: 0, rotation: 0 };
  private focusX = 0;
  private focusY = 0;
  private disposed = false;

  constructor(reducedMotion: boolean) {
    this.pool = new WordPool(reducedMotion);
    const map = this.texture(this.pool.slots[0]!.word);
    this.sprites = this.pool.slots.map(() => {
      const sprite = new Sprite(
        new SpriteMaterial({
          map,
          depthTest: false,
          depthWrite: false,
          transparent: true,
          fog: false,
        }),
      );
      sprite.renderOrder = 1000;
      sprite.frustumCulled = false;
      sprite.visible = false;
      this.root.add(sprite);
      return sprite;
    });
  }

  async prepare(): Promise<Texture[]> {
    const fontReady = document.fonts.load(`${FONT_SIZE}px ${FONT}`).then(
      () => true,
      () => false,
    );
    const fontTimedOut = new Promise<false>((resolve) => setTimeout(resolve, FONT_WAIT_MS, false));
    const loaded = await Promise.race([fontReady, fontTimedOut]);
    if (this.disposed) return [];
    this.redrawWords();
    if (!loaded) {
      void fontReady.then((arrived) => {
        if (arrived && !this.disposed) this.redrawWords();
      });
    }
    return [...this.textures.values()];
  }

  focus(x: number, y: number): void {
    this.focusX = x;
    this.focusY = y;
  }

  hit(request: HitRequest, time: number): void {
    const distance = Math.hypot(request.x - this.focusX, request.y - this.focusY);
    const index = this.pool.spawn(request, time, distance);
    if (index === undefined) return;
    this.sprites[index]!.material.map = this.texture(this.pool.slots[index]!.word);
  }

  expire(): void {
    this.pool.expire();
  }

  update(time: number, camera: PerspectiveCamera): void {
    const frame = this.frame;
    const view = 2 * Math.tan((camera.fov * Math.PI) / 360);
    for (let i = 0; i < this.sprites.length; i++) {
      const sprite = this.sprites[i]!;
      this.pool.frame(i, time, frame);
      sprite.visible = frame.alive;
      if (!frame.alive) continue;
      const slot = this.pool.slots[i]!;
      toScene(slot.x, slot.y, slot.z + LIFT_BASE + frame.lift, sprite.position);
      const distance = sprite.position.distanceTo(camera.position);
      const height = distance * wordShare(distance) * view;
      sprite.scale.set(height * 2 * frame.scale, height * frame.scale, 1);
      sprite.material.opacity = frame.opacity;
      sprite.material.rotation = frame.rotation;
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const sprite of this.sprites) sprite.material.dispose();
    for (const texture of this.textures.values()) texture.dispose();
    this.textures.clear();
    this.root.clear();
  }

  private redrawWords(): void {
    for (const word of everyWord()) {
      const key = wordKey(word);
      this.textures.get(key)?.dispose();
      this.textures.set(key, drawWord(word));
    }
    this.sprites.forEach((sprite, i) => {
      sprite.material.map = this.texture(this.pool.slots[i]!.word);
    });
  }

  private texture(word: ComicWord): CanvasTexture {
    const key = wordKey(word);
    let texture = this.textures.get(key);
    if (!texture) {
      texture = drawWord(word);
      this.textures.set(key, texture);
    }
    return texture;
  }
}
