import {
  CircleGeometry,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Object3D,
  type Texture,
} from "three";
import { encodePersona, type CarId, type Persona } from "@taxiworld/shared";
import { applySkyEnvironment, outdoorSky } from "./environment.ts";
import { DEFAULT_LOOK, type CabLook } from "../game/cabLook.ts";
import type { GarageFocus } from "../game/garageFocus.ts";
import { LampHalos, carLamps, type CarLamp } from "./lampHalos.ts";
import { PARKED, buildCar, type CarRig } from "./models/car.ts";
import { loadLibrary } from "./models/library.ts";
import { PersonaFigure } from "./persona/figure.ts";
import type { PersonaKit } from "./persona/kit.ts";
import {
  PREVIEW_FOV,
  STOCK_SHOT,
  figureSpot,
  previewShot,
  type PreviewShot,
} from "./previewStage.ts";
import { deviceTraits, selectQuality } from "./quality.ts";
import { ShowroomCamera } from "./showroomCamera.ts";
import { ShowroomRoom } from "./showroomRoom.ts";
import {
  FULL_VIEW,
  cabBox,
  markCab,
  showroomLens,
  showroomFigureSpot,
  showroomShot,
  type CabMarks,
  type SafeArea,
} from "./showroomShots.ts";

const SPIN_RATE = 0.5;
const LANDING_HEADING = -0.6;
const WHEEL_ZOOM = 0.0012;
const SHOWROOM_BACKDROP = new Color("#120c1c");
const SETTLE_STEPS = 10;
const SETTLE_STEP = 0.05;
const LENS_RATE = 10;
const LENS_SNAP = 0.001;
const INSETS = ["left", "right", "top", "bottom"] as const;

interface Showroom {
  camera: ShowroomCamera | undefined;
  focus: GarageFocus;
  pointers: Map<number, { x: number; y: number }>;
}

export class GaragePreview {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(PREVIEW_FOV, 1, 0.1, 100);
  private readonly turntable = new Group();
  private rig: CarRig | undefined;
  private figure: PersonaFigure | undefined;
  private shownPersona: string | undefined;
  private readonly figureAt = new Vector3();
  private readonly halos = new LampHalos(this.scene);
  private lamps: readonly CarLamp[] = [];
  private selection: [CarId, Persona] | undefined;
  private look: CabLook = DEFAULT_LOOK;
  private ready = false;
  private disposed = false;
  private frame = 0;
  private last = performance.now();
  private readonly resizeObserver: ResizeObserver;
  private readonly calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly landing: Object3D[];
  private readonly landingEnvironment: Texture | null;
  private marks: CabMarks | undefined;
  private room: ShowroomRoom | undefined;
  private stage: Showroom | undefined;
  private safe: SafeArea = FULL_VIEW;
  private lensSafe: SafeArea = FULL_VIEW;
  private built: CarId | undefined;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly kit: PersonaKit,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;

    applySkyEnvironment(this.renderer, this.scene, outdoorSky(), 0.6);
    this.landingEnvironment = this.scene.environment;
    const sky = new HemisphereLight("#fff6e0", "#5a5248", 1.2);
    this.scene.add(sky);
    const key = new DirectionalLight("#ffffff", 2.2);
    key.position.set(5, 8, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const rim = new DirectionalLight("#9cc7ff", 2.6);
    rim.position.set(-6, 4, -7);
    this.scene.add(key, rim);
    const floor = new Mesh(
      new CircleGeometry(4.2, 48),
      new MeshStandardMaterial({ color: new Color("#2a2c31"), roughness: 0.9 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.turntable.rotation.y = LANDING_HEADING;
    this.scene.add(floor, this.turntable);
    this.landing = [sky, key, rim, floor];
    this.aim();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
    this.frame = requestAnimationFrame(this.tick);
    void loadLibrary(selectQuality(deviceTraits()).propAtlas).then(() => {
      this.ready = true;
      this.rebuild();
    });
  }

  show(car: CarId, persona: Persona): void {
    this.selection = [car, persona];
    this.rebuild();
  }

  setLook(look: CabLook): void {
    this.look = look;
    this.rebuild();
  }

  showroom(on: boolean): void {
    if (on === (this.stage !== undefined) || this.disposed) return;
    if (on) this.open();
    else this.close();
  }

  focus(focus: GarageFocus): void {
    const stage = this.stage;
    if (!stage) return;
    if (focus === stage.focus) return stage.camera?.nudge();
    stage.focus = focus;
    this.placeFigure();
    this.frameShot(this.calm.matches);
  }

  safeArea(insets: SafeArea): void {
    this.safe = { ...insets };
    const camera = this.stage?.camera;
    if (!camera || camera.moved) return;
    if (this.calm.matches) this.snapLens();
    const shot = this.shot();
    if (shot) camera.reframe(shot, this.calm.matches);
  }

  dispose(): void {
    this.disposed = true;
    this.detachPointers();
    this.room?.dispose();
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.rig?.dispose();
    this.figure?.dispose();
    this.halos.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private rebuild(): void {
    if (!this.selection || !this.ready || this.disposed) return;
    const [car, persona] = this.selection;
    if (this.rig) {
      this.turntable.remove(this.rig.root);
      this.rig.dispose();
    }
    this.rig = buildCar(car, undefined, "plain", this.look);
    this.marks = markCab(this.rig.root, this.rig);
    this.lamps = carLamps(this.rig.root);
    this.turntable.add(this.rig.root);
    this.stand(persona);
    this.placeFigure();
    this.room?.reflect(this.stage && this.rig.root);
    const swapped = car !== this.built;
    this.built = car;
    const camera = this.stage?.camera;
    if (!camera) {
      this.aim();
      return;
    }
    camera.avoid(cabBox(this.rig));
    if (swapped) this.frameShot(this.calm.matches);
  }

  private aim(): void {
    if (this.stage) {
      this.frameShot(true);
      return;
    }
    const { eye, target } = this.rig ? previewShot(this.rig, this.camera.aspect) : STOCK_SHOT;
    this.camera.position.copy(eye);
    this.camera.lookAt(target);
  }

  private placeFigure(): void {
    if (!this.figure || !this.rig) return;
    const stage = this.stage;
    this.figure.root.position.copy(stage ? showroomFigureSpot(this.rig) : figureSpot(this.rig));
    this.figure.root.visible = this.figureShown();
  }

  private figureShown(): boolean {
    const stage = this.stage;
    return !stage || (stage.focus === "whole" && !stage.camera?.moved);
  }

  private open(): void {
    this.room ??= new ShowroomRoom(this.renderer);
    this.scene.add(this.room.root);
    for (const object of this.landing) object.visible = false;
    this.scene.environment = this.room.environment;
    this.scene.background = SHOWROOM_BACKDROP;
    this.turntable.rotation.y = 0;
    this.turntable.updateMatrixWorld();
    for (let step = 0; step < SETTLE_STEPS; step++) this.rig?.update(SETTLE_STEP, PARKED);
    this.stage = { camera: undefined, focus: "whole", pointers: new Map() };
    this.placeFigure();
    this.room.reflect(this.rig?.root);
    this.canvas.style.touchAction = "none";
    this.canvas.addEventListener("pointerdown", this.grab);
    this.canvas.addEventListener("pointermove", this.orbit);
    this.canvas.addEventListener("pointerup", this.release);
    this.canvas.addEventListener("pointercancel", this.release);
    this.canvas.addEventListener("wheel", this.wheel, { passive: false });
    this.snapLens();
    this.frameShot(true);
  }

  private close(): void {
    this.detachPointers();
    this.stage = undefined;
    this.room?.reflect(undefined);
    this.room?.root.removeFromParent();
    for (const object of this.landing) object.visible = true;
    this.scene.environment = this.landingEnvironment;
    this.scene.background = null;
    this.placeFigure();
    this.turntable.rotation.y = LANDING_HEADING;
    this.camera.fov = PREVIEW_FOV;
    this.camera.clearViewOffset();
    this.resize();
  }

  private detachPointers(): void {
    this.canvas.style.touchAction = "";
    this.canvas.removeEventListener("pointerdown", this.grab);
    this.canvas.removeEventListener("pointermove", this.orbit);
    this.canvas.removeEventListener("pointerup", this.release);
    this.canvas.removeEventListener("pointercancel", this.release);
    this.canvas.removeEventListener("wheel", this.wheel);
  }

  private lens(): void {
    if (this.stage) showroomLens(this.camera, this.camera.aspect, this.lensSafe);
  }

  private snapLens(): void {
    this.lensSafe = { ...this.safe };
    this.lens();
  }

  private easeLens(dt: number): void {
    const camera = this.stage?.camera;
    if (!camera || camera.moved) return;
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
    const stage = this.stage;
    if (!stage || !this.marks) return undefined;
    return showroomShot(stage.focus, this.marks, this.camera.aspect, this.safe);
  }

  private frameShot(cut: boolean): void {
    const stage = this.stage;
    const shot = this.shot();
    if (!stage || !shot || !this.rig) return;
    if (cut) this.snapLens();
    if (stage.camera) stage.camera.aim(shot, cut);
    else stage.camera = new ShowroomCamera(shot, cabBox(this.rig));
    this.place();
  }

  private place(): void {
    const camera = this.stage?.camera;
    if (!camera) return;
    camera.eye(this.camera.position);
    this.camera.lookAt(camera.orbit.target);
  }

  private readonly grab = (event: PointerEvent): void => {
    this.canvas.setPointerCapture(event.pointerId);
    this.stage?.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  private readonly orbit = (event: PointerEvent): void => {
    const stage = this.stage;
    const last = stage?.pointers.get(event.pointerId);
    if (!stage?.camera || !last) return;
    const pointers = [...stage.pointers.values()];
    if (pointers.length === 1) {
      stage.camera.drag(event.clientX - last.x, event.clientY - last.y);
    } else {
      const other = pointers.find((pointer) => pointer !== last)!;
      const before = Math.hypot(last.x - other.x, last.y - other.y);
      const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      if (before > 0 && after > 0) stage.camera.zoom(before / after);
    }
    stage.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  private readonly release = (event: PointerEvent): void => {
    this.stage?.pointers.delete(event.pointerId);
  };

  private readonly wheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.stage?.camera?.zoom(Math.exp(event.deltaY * WHEEL_ZOOM));
  };

  private stand(persona: Persona): void {
    const encoded = encodePersona(persona);
    if (encoded === this.shownPersona) return;
    this.shownPersona = encoded;
    this.figure?.dispose();
    this.figure = new PersonaFigure(persona, { pose: "standing", detail: "full" }, this.kit);
    this.turntable.add(this.figure.root);
  }

  private faceCamera(): void {
    if (!this.figure) return;
    const at = this.figure.root.getWorldPosition(this.figureAt);
    const yaw = Math.atan2(at.z - this.camera.position.z, this.camera.position.x - at.x);
    this.figure.root.rotation.y = yaw - this.turntable.rotation.y;
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.canvas;
    if (clientWidth === 0 || clientHeight === 0) return;
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.snapLens();
    this.aim();
  }

  private readonly tick = (now: number): void => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const stage = this.stage;
    if (stage?.camera) {
      stage.camera.step(dt, stage.focus === "whole" && !this.calm.matches);
      this.easeLens(dt);
      this.place();
      if (this.figure) this.figure.root.visible = this.figureShown();
    }
    if (this.rig) {
      if (!stage && !this.calm.matches) {
        this.turntable.rotation.y += SPIN_RATE * dt;
        this.rig.update(dt, { ...PARKED, steer: Math.sin(now / 900) * 0.6 });
      }
      this.turntable.updateMatrixWorld();
      this.faceCamera();
      this.figure?.update(dt);
      this.halos.begin();
      this.halos.push(this.rig.root.matrixWorld, this.lamps);
      this.halos.end();
    }
    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame(this.tick);
  };
}
