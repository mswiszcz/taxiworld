import { QUICK_CHAT_DURATION_SECONDS, type QuickChatId } from "@taxiworld/shared";
import { Vector3 } from "three";
import { toScene } from "../render/coords.ts";
import { SpeechBubbles, type BubbleState } from "../ui/speechBubbles.ts";
import type { Viewport } from "./chatter.ts";

const EMOTE_MAX_DISTANCE = 110;

interface ActiveEmote {
  emote: QuickChatId;
  shownAt: number;
  until: number;
  seq: number;
}

export interface EmoteTarget {
  net: number;
  x: number;
  y: number;
  z: number;
  side?: "left" | "right";
  sideOffset?: number;
  scale?: number;
}

export class PlayerEmotes {
  private readonly bubbles = new SpeechBubbles();
  readonly root = this.bubbles.root;
  private readonly active = new Map<number, ActiveEmote>();
  private readonly projected = new Vector3();
  private seq = 0;

  show(net: number, emote: QuickChatId, time: number): void {
    this.active.set(net, {
      emote,
      shownAt: time,
      until: time + QUICK_CHAT_DURATION_SECONDS,
      seq: ++this.seq,
    });
  }

  hasRecent(net: number, emote: QuickChatId, time: number, windowSeconds = 0.5): boolean {
    const current = this.active.get(net);
    if (!current || current.emote !== emote) return false;
    return time >= current.shownAt && time - current.shownAt <= windowSeconds;
  }

  clear(): void {
    this.active.clear();
    this.bubbles.update([]);
  }

  update(time: number, view: Viewport, targets: readonly EmoteTarget[]): void {
    for (const [net, entry] of this.active) {
      if (time >= entry.until) this.active.delete(net);
    }
    if (this.active.size === 0) {
      this.bubbles.update([]);
      return;
    }

    const e = view.camera.matrixWorld.elements;
    const rightX = e[0] ?? 1;
    const rightY = e[1] ?? 0;
    const rightZ = e[2] ?? 0;

    const out: BubbleState[] = [];
    for (const target of targets) {
      const entry = this.active.get(target.net);
      if (!entry) continue;
      const side = target.side ?? "right";
      toScene(target.x, target.y, target.z, this.projected);
      if (target.sideOffset) {
        const shift = (side === "left" ? -1 : 1) * target.sideOffset;
        this.projected.x += rightX * shift;
        this.projected.y += rightY * shift;
        this.projected.z += rightZ * shift;
      }
      const distance = this.projected.distanceTo(view.camera.position);
      if (distance > EMOTE_MAX_DISTANCE) continue;
      this.projected.project(view.camera);
      if (
        this.projected.z > 1 ||
        Math.abs(this.projected.x) > 1.05 ||
        Math.abs(this.projected.y) > 1.05
      ) {
        continue;
      }
      out.push({
        key: `emote:${target.net}:${entry.seq}`,
        text: "",
        emote: entry.emote,
        side,
        tone: "emote",
        x: ((this.projected.x + 1) / 2) * view.width,
        y: ((1 - this.projected.y) / 2) * view.height,
        scale:
          Math.min(1.15, Math.max(0.75, 1.25 - distance / EMOTE_MAX_DISTANCE)) *
          (target.scale ?? 1),
      });
    }
    this.bubbles.update(out);
  }
}
