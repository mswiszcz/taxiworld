import {
  DirectionalLight,
  Group,
  HemisphereLight,
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from "three";
import { encodePersona, type Persona } from "@taxiworld/shared";
import { PersonaFigure } from "./figure.ts";
import type { PersonaKit } from "./kit.ts";

const SPIN_RATE = 0.4;
const DRAG_TURN = 0.01;
const KEY_TURN = Math.PI / 12;
const TURN_KEYS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };

/**
 * A small stage of its own (canvas, renderer, lights) showing one persona standing at full
 * detail. Drag or the arrow keys turn it; it idles round slowly unless reduced motion is asked
 * for. `dispose` gives the WebGL context back.
 */
export class PersonaStage {
  readonly canvas = document.createElement("canvas");
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 0.1, 20);
  private readonly turntable = new Group();
  private readonly calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly resizeObserver: ResizeObserver;
  private figure: PersonaFigure | undefined;
  private shown: string | undefined;
  private drag: { x: number; yaw: number } | undefined;
  private frame = 0;
  private last = performance.now();

  constructor(private readonly kit: PersonaKit) {
    this.canvas.className = "persona-canvas";
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute("aria-label", "Your persona. Drag or use the arrow keys to turn.");
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NeutralToneMapping;
    const key = new DirectionalLight("#ffffff", 2.4);
    key.position.set(3, 4, 2);
    this.scene.add(this.turntable, new HemisphereLight("#fff6e0", "#5a5248", 1.4), key);
    this.camera.position.set(4.2, 1.1, 0);
    this.camera.lookAt(0, 0.9, 0);
    this.canvas.addEventListener("pointerdown", this.grab);
    this.canvas.addEventListener("pointermove", this.turn);
    this.canvas.addEventListener("pointerup", this.release);
    this.canvas.addEventListener("pointercancel", this.release);
    this.canvas.addEventListener("keydown", this.nudge);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    this.frame = requestAnimationFrame(this.tick);
  }

  show(persona: Persona): void {
    const encoded = encodePersona(persona);
    if (encoded === this.shown) return;
    this.shown = encoded;
    this.figure?.dispose();
    this.figure = new PersonaFigure(persona, { pose: "standing", detail: "full" }, this.kit);
    this.turntable.add(this.figure.root);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.figure?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private readonly grab = (event: PointerEvent): void => {
    this.canvas.setPointerCapture(event.pointerId);
    this.drag = { x: event.clientX, yaw: this.turntable.rotation.y };
  };

  private readonly turn = (event: PointerEvent): void => {
    if (this.drag)
      this.turntable.rotation.y = this.drag.yaw + (event.clientX - this.drag.x) * DRAG_TURN;
  };

  private readonly release = (): void => {
    this.drag = undefined;
  };

  private readonly nudge = (event: KeyboardEvent): void => {
    const step = TURN_KEYS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    this.turntable.rotation.y += step * KEY_TURN;
  };

  private resize(): void {
    const { clientWidth, clientHeight } = this.canvas;
    if (clientWidth === 0 || clientHeight === 0) return;
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
  }

  private readonly tick = (now: number): void => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!this.drag && !this.calm.matches) this.turntable.rotation.y += SPIN_RATE * dt;
    this.figure?.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame(this.tick);
  };
}
