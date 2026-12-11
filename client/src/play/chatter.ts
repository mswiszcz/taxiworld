import type { ChaosOrbKind, ItemId, Vec2 } from "@taxiworld/shared";
import { Vector3, type PerspectiveCamera } from "three";
import {
  SpeechPicker,
  hailShown,
  type DrivingReactionKind,
  type SpeechMoment,
  type SpeechSpeaker,
} from "../game/speech.ts";
import { cabLabels, type CabSize } from "../render/cabSize.ts";
import { FIGURE_SCALE } from "../render/crowd.ts";
import type { MomentPose } from "../render/cameraMoments.ts";
import { toScene } from "../render/coords.ts";
import { SpeechBubbles, type BubbleState } from "../ui/speechBubbles.ts";

const RIDER_SECONDS = 3.2;
const REACTION_SECONDS = 2.8;
const REACTION_COOLDOWN_SECONDS = 5.5;
const HAIL_RANGE = 90;
const BUBBLE_HEIGHT = 1.8 * FIGURE_SCALE;

interface CabLine {
  id: number;
  tone: SpeechSpeaker;
  text: string;
  from: number;
  until: number;
}

export interface ChatterCab extends MomentPose {
  size: CabSize;
}

export interface HailTarget {
  id: number;
  x: number;
  y: number;
  z: number;
}

export function hailTarget(
  customer: { id: number; x: number; y: number } | undefined,
  kerbPoint: (customer: { id: number; x: number; y: number }) => Vec2,
  groundHeight: (x: number, y: number) => number,
): HailTarget | undefined {
  if (!customer) return undefined;
  const [x, y] = kerbPoint(customer);
  return { id: customer.id, x, y, z: groundHeight(x, y) };
}

export interface Viewport {
  camera: PerspectiveCamera;
  width: number;
  height: number;
}

export class Chatter {
  private readonly bubbles = new SpeechBubbles();
  readonly root = this.bubbles.root;
  private readonly speech = new SpeechPicker();
  private readonly hails = new Map<number, string>();
  private readonly projected = new Vector3();
  private active: CabLine | undefined;
  private nextLineId = 1;
  private powerTurn = 0;
  private lastReactionAt = -Infinity;

  say(moment: SpeechMoment, speaker: number, from: number, landmarkId?: string): void {
    const line = this.speech.line(moment, speaker, landmarkId);
    this.show("rider", line, from, RIDER_SECONDS);
  }

  sayPower(item: ItemId, hasPassenger: boolean, from: number, seed?: number): void {
    const role: SpeechSpeaker = hasPassenger && this.powerTurn++ % 2 === 0 ? "rider" : "driver";
    const line = this.speech.powerLine(item, role, seed ?? this.nextLineId);
    this.show(role, line, from, REACTION_SECONDS);
  }

  sayChaosClaimed(
    claimedBySelf: boolean,
    hasPassenger: boolean,
    from: number,
    seed?: number,
  ): void {
    const role: SpeechSpeaker = claimedBySelf ? "driver" : hasPassenger ? "rider" : "driver";
    const line = this.speech.chaosClaimLine(role, claimedBySelf, seed ?? this.nextLineId);
    this.show(role, line, from, REACTION_SECONDS);
  }

  sayChaosStarted(orb: ChaosOrbKind, hasPassenger: boolean, from: number, seed?: number): void {
    const role: SpeechSpeaker = hasPassenger ? "rider" : "driver";
    const line = this.speech.chaosOrbLine(orb, role, seed ?? this.nextLineId);
    this.show(role, line, from, RIDER_SECONDS);
  }

  react(kind: DrivingReactionKind, hasPassenger: boolean, from: number, seed?: number): void {
    if (this.active && from < this.active.until) return;
    if (from - this.lastReactionAt < REACTION_COOLDOWN_SECONDS) return;
    const role: SpeechSpeaker = hasPassenger ? "rider" : "driver";
    const line = this.speech.reactionLine(kind, role, seed ?? this.nextLineId);
    if (!line) return;
    this.lastReactionAt = from;
    this.show(role, line, from, REACTION_SECONDS);
  }

  hush(): void {
    this.active = undefined;
    this.lastReactionAt = -Infinity;
  }

  update(time: number, view: Viewport, cab: ChatterCab | undefined, hail: HailTarget | undefined) {
    const bubbles: BubbleState[] = [];
    if (cab && this.active && time >= this.active.from && time < this.active.until) {
      const { bubbleSide, bubbleHeight } = cabLabels(cab.size);
      const x = cab.x + Math.sin(cab.heading) * bubbleSide;
      const y = cab.y - Math.cos(cab.heading) * bubbleSide;
      this.bubble(
        bubbles,
        this.active.tone,
        this.active.text,
        x,
        y,
        cab.z + bubbleHeight,
        view,
        this.active.id,
      );
    }
    if (hail && cab && Math.hypot(hail.x - cab.x, hail.y - cab.y) < HAIL_RANGE) {
      if (hailShown(time, hail.id)) {
        const text = this.hailLine(hail.id);
        this.bubble(bubbles, "hail", text, hail.x, hail.y, hail.z + BUBBLE_HEIGHT, view, hail.id);
      }
    }
    this.bubbles.update(bubbles);
  }

  private show(tone: SpeechSpeaker, text: string, from: number, duration: number): void {
    this.active = {
      id: this.nextLineId++,
      tone,
      text,
      from,
      until: from + duration,
    };
  }

  private hailLine(id: number): string {
    let line = this.hails.get(id);
    if (!line) {
      line = this.speech.line("hail", id);
      this.hails.clear();
      this.hails.set(id, line);
    }
    return line;
  }

  private bubble(
    out: BubbleState[],
    tone: BubbleState["tone"],
    text: string,
    x: number,
    y: number,
    z: number,
    view: Viewport,
    id = 0,
  ): void {
    toScene(x, y, z, this.projected);
    const distance = this.projected.distanceTo(view.camera.position);
    this.projected.project(view.camera);
    if (this.projected.z > 1 || Math.abs(this.projected.x) > 1 || Math.abs(this.projected.y) > 1) {
      return;
    }
    out.push({
      key: `${tone}:${id}`,
      text,
      tone,
      x: ((this.projected.x + 1) / 2) * view.width,
      y: ((1 - this.projected.y) / 2) * view.height,
      scale: Math.min(1.1, Math.max(0.8, 1.3 - distance / 90)),
    });
  }
}
