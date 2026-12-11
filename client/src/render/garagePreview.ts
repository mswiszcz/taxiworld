import {
  Color,
  CustomToneMapping,
  Group,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { encodePersona, type CarId, type Persona, type QuickChatId } from "@taxiworld/shared";
import { DEFAULT_LOOK, type CabLook } from "../game/cabLook.ts";
import { isPersonaFocus, type GarageFocus } from "../game/garageFocus.ts";
import type { DevSceneHandle } from "../dev/devBridge.ts";
import { PlayerEmotes, type EmoteTarget } from "../play/playerEmotes.ts";
import { loadGarageSet } from "./garageSet.ts";
import { LampHalos, carLamps, type CarLamp } from "./lampHalos.ts";
import { PARKED, buildCar, type CarRig } from "./models/car.ts";
import { loadModelFile } from "./models/library.ts";
import { loadVinylAtlas, onVinylAtlasLoaded } from "./models/livery.ts";
import { PersonaFigure } from "./persona/figure.ts";
import type { PersonaKit } from "./persona/kit.ts";
import { deviceTraits, selectQuality } from "./quality.ts";
import { ShowroomCamera } from "./showroomCamera.ts";
import { EXPOSURE } from "./toneCurve.ts";
import {
  ENVIRONMENT_STRENGTH,
  ShowroomRoom,
  loadGarage2Pack,
  loadGarageMarkingsPack,
  loadGaragePack,
  loadGaragePosters,
} from "./showroomRoom.ts";
import {
  FIGURE_FACING,
  FULL_VIEW,
  cabBox,
  markCab,
  orbitFits,
  showroomLens,
  showroomFigureSpot,
  showroomShot,
  type CabMarks,
  type Orbit,
  type PreviewShot,
  type SafeArea,
} from "./showroomShots.ts";

const START_FOV = 40;
const WHEEL_ZOOM = 0.0012;
const SHOWROOM_BACKDROP = new Color("#4a463f");
const SETTLE_STEPS = 10;
const SETTLE_STEP = 0.05;
const LENS_RATE = 10;
const LENS_SNAP = 0.001;
const INSETS = ["left", "right", "top", "bottom"] as const;

export class GaragePreview {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(START_FOV, 1, 0.1, 100);
  private readonly podium = new Group();
  private rig: CarRig | undefined;
  private figure: PersonaFigure | undefined;
  private pendingFigure: PersonaFigure | undefined;
  private shownPersona: string | undefined;
  private readonly halos = new LampHalos(this.scene);
  private readonly emotes = new PlayerEmotes();
  readonly emoteLayer = this.emotes.root;
  private readonly emotePos = new Vector3();
  private readonly emoteTargets: EmoteTarget[] = [
    { net: 1, x: 0, y: 0, z: 0, side: "right", sideOffset: 0.34, scale: 0.72 },
  ];
  private lamps: readonly CarLamp[] = [];
  private selection: [CarId, Persona] | undefined;
  private look: CabLook = DEFAULT_LOOK;
  private readonly loadedCars = new Set<CarId>();
  private disposed = false;
  private frame = 0;
  private last = performance.now();
  private readonly resizeObserver: ResizeObserver;
  private readonly calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  private marks: CabMarks | undefined;
  private readonly room: ShowroomRoom;
  private director: ShowroomCamera | undefined;
  private shotFocus: GarageFocus = "whole";
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private safe: SafeArea = FULL_VIEW;
  private lensSafe: SafeArea = FULL_VIEW;
  private built: CarId | undefined;
  private wheelSpin = false;
  private readonly offAtlas: () => void;
  private devUnregister: (() => void) | undefined;
  private devBeforeRender: (() => void) | undefined;
  private devAfterRender: (() => void) | undefined;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly kit: PersonaKit,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = CustomToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE;

    const quality = selectQuality(deviceTraits());
    const shadows = quality.name === "desktop";
    this.renderer.shadowMap.enabled = shadows;
    this.room = new ShowroomRoom(
      this.renderer,
      loadGaragePack(quality),
      loadGarageSet(quality),
      shadows,
      loadGaragePosters(quality),
      loadGarage2Pack(quality),
      loadGarageMarkingsPack(quality),
    );
    this.offAtlas = onVinylAtlasLoaded(() => {
      if (!this.disposed && this.look.decalWrap) this.rebuild();
    });
    loadVinylAtlas();
    this.scene.add(this.room.root, this.podium);
    this.scene.environment = this.room.environment;
    this.scene.environmentIntensity = ENVIRONMENT_STRENGTH;
    this.scene.background = SHOWROOM_BACKDROP;
    this.canvas.style.touchAction = "none";
    this.canvas.addEventListener("pointerdown", this.grab);
    this.canvas.addEventListener("pointermove", this.orbit);
    this.canvas.addEventListener("pointerup", this.release);
    this.canvas.addEventListener("pointercancel", this.release);
    this.canvas.addEventListener("wheel", this.wheel, { passive: false });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
    if (import.meta.env.DEV) {
      void import("../dev/devBridge.ts").then(({ devBridge }) => {
        if (this.disposed) return;
        const handle: DevSceneHandle = {
          kind: "garage",
          canvas: this.canvas,
          renderer: this.renderer,
          scene: this.scene,
          camera: this.camera,
          profile: quality.name,
          renderAtSize: (width, height, onFrame) => this.renderAtSize(width, height, onFrame),
        };
        this.devBeforeRender = () => devBridge.beforeRender(handle);
        this.devAfterRender = () => devBridge.afterRender(handle);
        this.devUnregister = devBridge.register(handle);
      });
    }
    this.frame = requestAnimationFrame(this.tick);
  }

  show(car: CarId, persona: Persona): void {
    this.selection = [car, persona];
    if (this.loadedCars.has(car) && car === this.built && this.rig) {
      this.present(persona);
      this.placeFigure();
      return;
    }
    if (this.loadedCars.has(car)) {
      this.rebuild();
      return;
    }
    void loadModelFile(car).then(() => {
      this.loadedCars.add(car);
      if (!this.disposed && this.selection?.[0] === car) this.rebuild();
    });
  }

  /** Swaps only the garage persona without rebuilding the parked cab. */
  showPersona(persona: Persona): void {
    if (this.selection) this.selection = [this.selection[0], persona];
    if (!this.rig || this.disposed) return;
    this.present(persona);
    this.placeFigure();
  }

  /** Shows a live quick-chat emote bubble and celebrate animation on the showroom driver. */
  showEmote(emote: QuickChatId): void {
    if (this.disposed) return;
    this.emotes.show(1, emote, performance.now() / 1000);
    this.figure?.celebrate();
  }

  /** Clears any active quick-chat emote preview bubble from the showroom. */
  clearEmote(): void {
    this.emotes.clear();
  }

  setLook(look: CabLook): void {
    this.look = look;
    this.rebuild();
  }

  setWheelSpin(on: boolean): void {
    this.wheelSpin = on;
  }

  resetCamera(): void {
    this.director?.nudge();
    this.frameShot(this.calm.matches);
  }

  focus(focus: GarageFocus): void {
    if (focus === this.shotFocus) return this.director?.nudge();
    this.shotFocus = focus;
    this.placeFigure();
    this.frameShot(this.calm.matches);
  }

  safeArea(insets: SafeArea): void {
    this.safe = { ...insets };
    const director = this.director;
    if (!director || director.moved) return;
    if (this.calm.matches) this.snapLens();
    const shot = this.shot();
    if (shot) director.reframe(shot, this.calm.matches);
  }

  dispose(): void {
    this.disposed = true;
    this.devUnregister?.();
    this.devUnregister = undefined;
    this.devBeforeRender = undefined;
    this.devAfterRender = undefined;
    this.offAtlas();
    this.canvas.style.touchAction = "";
    this.canvas.removeEventListener("pointerdown", this.grab);
    this.canvas.removeEventListener("pointermove", this.orbit);
    this.canvas.removeEventListener("pointerup", this.release);
    this.canvas.removeEventListener("pointercancel", this.release);
    this.canvas.removeEventListener("wheel", this.wheel);
    this.room.dispose();
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.rig?.dispose();
    this.figure?.dispose();
    this.pendingFigure?.dispose();
    this.emotes.clear();
    this.emotes.root.remove();
    this.halos.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private rebuild(): void {
    if (!this.selection || this.disposed) return;
    const [car, persona] = this.selection;
    if (!this.loadedCars.has(car)) return;
    if (this.rig) {
      this.podium.remove(this.rig.root);
      this.rig.dispose();
    }
    this.rig = buildCar(car, undefined, "plain", this.look);
    this.marks = markCab(this.rig.root, this.rig);
    this.lamps = carLamps(this.rig.root);
    this.podium.add(this.rig.root);
    this.podium.updateMatrixWorld();
    for (let step = 0; step < SETTLE_STEPS; step++) this.rig.update(SETTLE_STEP, PARKED);
    this.present(persona);
    this.placeFigure();
    const swapped = car !== this.built;
    this.built = car;
    if (!this.director) return this.frameShot(true);
    this.director.avoid(cabBox(this.rig));
    if (swapped) this.frameShot(this.calm.matches);
  }

  private placeFigure(): void {
    if (!this.figure || !this.rig || !this.marks) return;
    this.figure.root.position.copy(showroomFigureSpot(this.marks));
    this.figure.root.rotation.y = FIGURE_FACING;
    this.figure.root.visible = this.figureShown();
  }

  private figureShown(): boolean {
    return this.shotFocus === "whole" || isPersonaFocus(this.shotFocus);
  }

  private lens(): void {
    showroomLens(this.camera, this.camera.aspect, this.lensSafe);
  }

  private snapLens(): void {
    this.lensSafe = { ...this.safe };
    this.lens();
  }

  private easeLens(dt: number): void {
    const director = this.director;
    if (!director || director.moved) return;
    const pull = 1 - Math.exp(-LENS_RATE * dt);
    let moving = false;
    for (const side of INSETS) {
      const gap = this.safe[side] - this.lensSafe[side];
      if (gap === 0) continue;
      moving = true;
      this.lensSafe[side] =
        Math.abs(gap) < LENS_SNAP ? this.safe[side] : this.lensSafe[side] + gap * pull;
    }
    if (moving) this.lens();
  }

  private shot(): PreviewShot | undefined {
    if (!this.marks) return undefined;
    return showroomShot(this.shotFocus, this.marks, this.camera.aspect, this.safe);
  }

  private wholeFits(orbit: Orbit): boolean {
    if (this.shotFocus !== "whole" || !this.rig) return true;
    return orbitFits(orbit, cabBox(this.rig), this.camera.aspect, this.lensSafe);
  }

  private frameShot(cut: boolean): void {
    const shot = this.shot();
    if (!shot || !this.rig) return;
    if (cut) this.snapLens();
    if (this.director) this.director.aim(shot, cut);
    else {
      this.director = new ShowroomCamera(shot, cabBox(this.rig));
      this.director.fits = (orbit) => this.wholeFits(orbit);
    }
    this.place();
  }

  private place(): void {
    const director = this.director;
    if (!director) return;
    director.eye(this.camera.position);
    this.camera.lookAt(director.orbit.target);
    this.room.follow(this.camera.position);
  }

  private readonly grab = (event: PointerEvent): void => {
    this.canvas.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  private readonly orbit = (event: PointerEvent): void => {
    const last = this.pointers.get(event.pointerId);
    if (!this.director || !last) return;
    const pointers = [...this.pointers.values()];
    if (pointers.length === 1) {
      this.director.drag(event.clientX - last.x, event.clientY - last.y);
    } else {
      const other = pointers.find((pointer) => pointer !== last)!;
      const before = Math.hypot(last.x - other.x, last.y - other.y);
      const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      if (before > 0 && after > 0) this.director.zoom(before / after);
    }
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  private readonly release = (event: PointerEvent): void => {
    this.pointers.delete(event.pointerId);
  };

  private readonly wheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.director?.zoom(Math.exp(event.deltaY * WHEEL_ZOOM));
  };

  private present(persona: Persona): void {
    const encoded = encodePersona(persona);
    if (encoded === this.shownPersona) return;
    this.shownPersona = encoded;
    this.pendingFigure?.dispose();
    this.pendingFigure = undefined;
    const next = new PersonaFigure(
      persona,
      { pose: "idle", detail: "full", idleTime: this.figure?.idleElapsed },
      this.kit,
    );
    if (!this.figure) {
      this.figure = next;
      this.podium.add(next.root);
      return;
    }
    this.pendingFigure = next;
    void next.ready.then(() => {
      if (this.disposed || this.pendingFigure !== next) return;
      this.pendingFigure = undefined;
      const elapsed = this.figure?.idleElapsed ?? 0;
      const lag = elapsed - next.idleElapsed;
      if (lag > 0) next.update(lag);
      this.figure?.dispose();
      this.figure = next;
      this.podium.add(next.root);
      this.placeFigure();
    });
  }

  private renderAtSize(
    width: number,
    height: number,
    onFrame: (canvas: HTMLCanvasElement) => void,
  ): void {
    const maxSize = Math.max(1, this.renderer.capabilities.maxTextureSize || 4096);
    const targetW = Math.max(1, Math.min(Math.round(width), maxSize));
    const targetH = Math.max(1, Math.min(Math.round(height), maxSize));
    const prevWidth = this.canvas.clientWidth || this.canvas.width || 1;
    const prevHeight = this.canvas.clientHeight || this.canvas.height || 1;
    const prevDpr = this.renderer.getPixelRatio();
    const prevAspect = this.camera.aspect;
    try {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(targetW, targetH, false);
      this.camera.aspect = targetW / targetH;
      this.camera.updateProjectionMatrix();
      this.devBeforeRender?.();
      this.renderer.render(this.scene, this.camera);
      onFrame(this.canvas);
    } finally {
      this.renderer.setPixelRatio(prevDpr);
      this.renderer.setSize(prevWidth, prevHeight, false);
      this.camera.aspect = prevAspect;
      this.camera.updateProjectionMatrix();
      this.renderer.render(this.scene, this.camera);
    }
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.canvas;
    if (clientWidth === 0 || clientHeight === 0) return;
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.frameShot(true);
  }

  private readonly tick = (now: number): void => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.director) {
      this.director.step(dt, this.shotFocus === "whole" && !this.calm.matches);
      this.easeLens(dt);
      this.place();
      if (this.figure) this.figure.root.visible = this.figureShown();
    }
    if (this.rig) {
      this.rig.update(dt, this.wheelSpin ? { ...PARKED, forward: 9 } : PARKED);
      this.figure?.update(dt);
      this.halos.begin();
      this.halos.push(this.rig.root.matrixWorld, this.lamps);
      this.halos.end();
    }
    this.devBeforeRender?.();
    this.renderer.render(this.scene, this.camera);
    const width = this.canvas.clientWidth || this.canvas.width;
    const height = this.canvas.clientHeight || this.canvas.height;
    if (width > 0 && height > 0 && this.figure && this.figure.root.visible) {
      this.figure.root.getWorldPosition(this.emotePos);
      const target = this.emoteTargets[0]!;
      target.x = this.emotePos.x;
      target.y = -this.emotePos.z;
      target.z = this.emotePos.y + 1.68;
      this.emotes.update(now / 1000, { camera: this.camera, width, height }, this.emoteTargets);
    } else {
      this.emotes.clear();
    }
    this.devAfterRender?.();
    this.frame = requestAnimationFrame(this.tick);
  };
}
