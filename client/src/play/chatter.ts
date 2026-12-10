import type { Vec2 } from "@taxiworld/shared";
import { Vector3, type PerspectiveCamera } from "three";
import { SpeechPicker, hailShown, type SpeechMoment } from "../game/speech.ts";
import { cabLabels, type CabSize } from "../render/cabSize.ts";
import { FIGURE_SCALE } from "../render/crowd.ts";
import type { MomentPose } from "../render/cameraMoments.ts";
import { toScene } from "../render/coords.ts";
import { SpeechBubbles, type BubbleState } from "../ui/speechBubbles.ts";

const RIDER_SECONDS = 3.2;
const HAIL_RANGE = 90;
const BUBBLE_HEIGHT = 1.8 * FIGURE_SCALE;

interface RiderLine {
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
  private rider: RiderLine | undefined;

  say(
    moment: SpeechMoment,
    speaker: number,
    from: number,
    name?: string,
    landmarkId?: string,
  ): void {
    const line = this.speech.line(moment, speaker, landmarkId);
    this.rider = {
      text: name ? `${name}: ${line}` : line,
      from,
      until: from + RIDER_SECONDS,
    };
  }

  hush(): void {
    this.rider = undefined;
  }

  update(time: number, view: Viewport, cab: ChatterCab | undefined, hail: HailTarget | undefined) {
    const bubbles: BubbleState[] = [];
    if (cab && this.rider && time >= this.rider.from && time < this.rider.until) {
      const { bubbleSide, bubbleHeight } = cabLabels(cab.size);
      const x = cab.x + Math.sin(cab.heading) * bubbleSide;
      const y = cab.y - Math.cos(cab.heading) * bubbleSide;
      this.bubble(bubbles, "rider", this.rider.text, x, y, cab.z + bubbleHeight, view);
    }
    if (hail && cab && Math.hypot(hail.x - cab.x, hail.y - cab.y) < HAIL_RANGE) {
      if (hailShown(time, hail.id)) {
        const text = this.hailLine(hail.id);
        this.bubble(bubbles, "hail", text, hail.x, hail.y, hail.z + BUBBLE_HEIGHT, view, hail.id);
      }
    }
    this.bubbles.update(bubbles);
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
