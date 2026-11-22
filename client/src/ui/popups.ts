import { Vector3, type PerspectiveCamera } from "three";
import { toScene } from "../render/coords.ts";
import { el } from "./dom.ts";

export type PopupTone = "coin" | "bonus" | "smash";

export interface PopupView {
  camera: PerspectiveCamera;
  width: number;
  height: number;
}

interface Popup {
  node: HTMLElement;
  x: number;
  y: number;
  z: number;
  born: number;
}

const SECONDS = 0.9;
const RISE = 1.6;
const FADE_FROM = 0.55;
const MAX_LIVE = 14;

export class WorldPopups {
  readonly root = el("div", { class: "world-popups", "aria-hidden": "true" });
  private live: Popup[] = [];
  private readonly projected = new Vector3();

  push(text: string, tone: PopupTone, x: number, y: number, z: number, now: number): void {
    const node = el(
      "div",
      { class: `world-popup tone-${tone}` },
      el("span", { class: "ink" }, text),
    );
    this.root.append(node);
    this.live.push({ node, x, y, z, born: now });
    while (this.live.length > MAX_LIVE) this.live.shift()!.node.remove();
  }

  update(now: number, view: PopupView): void {
    this.live = this.live.filter((popup) => {
      const age = (now - popup.born) / SECONDS;
      if (age >= 1) {
        popup.node.remove();
        return false;
      }
      toScene(popup.x, popup.y, popup.z + age * RISE, this.projected).project(view.camera);
      const offscreen = this.projected.z > 1 || Math.abs(this.projected.x) > 1.1;
      popup.node.hidden = offscreen || Math.abs(this.projected.y) > 1.1;
      const x = ((this.projected.x + 1) / 2) * view.width;
      const y = ((1 - this.projected.y) / 2) * view.height;
      popup.node.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
      popup.node.style.opacity = age < FADE_FROM ? "1" : ((1 - age) / (1 - FADE_FROM)).toFixed(2);
      return true;
    });
  }
}
