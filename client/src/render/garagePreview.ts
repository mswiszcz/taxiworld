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
} from "three";
import { encodePersona, type CarId, type Persona } from "@taxiworld/shared";
import { applySkyEnvironment, outdoorSky } from "./environment.ts";
import { DEFAULT_LOOK, type CabLook } from "../game/cabLook.ts";
import { LampHalos, carLamps, type CarLamp } from "./lampHalos.ts";
import { PARKED, buildCar, type CarRig } from "./models/car.ts";
import { loadLibrary } from "./models/library.ts";
import { PersonaFigure } from "./persona/figure.ts";
import type { PersonaKit } from "./persona/kit.ts";
import { PREVIEW_FOV, STOCK_SHOT, figureSpot, previewShot } from "./previewStage.ts";
import { deviceTraits, selectQuality } from "./quality.ts";

const SPIN_RATE = 0.5;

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
    this.scene.add(new HemisphereLight("#fff6e0", "#5a5248", 1.2));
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
    this.turntable.rotation.y = -0.6;
    this.scene.add(floor, this.turntable);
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

  dispose(): void {
    this.disposed = true;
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
    this.lamps = carLamps(this.rig.root);
    this.turntable.add(this.rig.root);
    this.stand(persona);
    this.figure?.root.position.copy(figureSpot(this.rig));
    this.aim();
  }

  private aim(): void {
    const { eye, target } = this.rig ? previewShot(this.rig, this.camera.aspect) : STOCK_SHOT;
    this.camera.position.copy(eye);
    this.camera.lookAt(target);
  }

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
    this.aim();
  }

  private readonly tick = (now: number): void => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.rig) {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!reduceMotion) {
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
