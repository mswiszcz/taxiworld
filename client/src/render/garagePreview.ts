import {
  CircleGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from "three";
import type { CarId, DriverId } from "@taxiworld/shared";
import { applySkyEnvironment, outdoorSky } from "./environment.ts";
import { DEFAULT_LOOK, type CabLook } from "../game/cabLook.ts";
import { LampHalos, carLamps, type CarLamp } from "./lampHalos.ts";
import { PARKED, buildCar, type CarRig } from "./models/car.ts";
import { loadLibrary } from "./models/library.ts";

const SPIN_RATE = 0.5;

export class GaragePreview {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(35, 1, 0.1, 100);
  private rig: CarRig | undefined;
  private readonly halos = new LampHalos(this.scene);
  private lamps: readonly CarLamp[] = [];
  private selection: [CarId, DriverId] | undefined;
  private look: CabLook = DEFAULT_LOOK;
  private ready = false;
  private disposed = false;
  private frame = 0;
  private last = performance.now();
  private readonly resizeObserver: ResizeObserver;

  constructor(private readonly canvas: HTMLCanvasElement) {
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
    this.scene.add(floor);
    this.camera.position.set(8.5, 3.6, 8.5);
    this.camera.lookAt(0, 0.9, 0);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
    this.frame = requestAnimationFrame(this.tick);
    void loadLibrary().then(() => {
      this.ready = true;
      this.rebuild();
    });
  }

  show(car: CarId, driver: DriverId): void {
    this.selection = [car, driver];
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
    this.halos.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private rebuild(): void {
    if (!this.selection || !this.ready || this.disposed) return;
    const [car, driver] = this.selection;
    const heading = this.rig?.root.rotation.y ?? -0.6;
    if (this.rig) {
      this.scene.remove(this.rig.root);
      this.rig.dispose();
    }
    this.rig = buildCar(car, driver, "plain", this.look);
    this.lamps = carLamps(this.rig.root);
    this.rig.root.rotation.y = heading;
    this.scene.add(this.rig.root);
  }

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
    if (this.rig) {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!reduceMotion) {
        this.rig.root.rotation.y += SPIN_RATE * dt;
        this.rig.update(dt, { ...PARKED, steer: Math.sin(now / 900) * 0.6 });
      }
      this.rig.root.updateMatrixWorld();
      this.halos.begin();
      this.halos.push(this.rig.root.matrixWorld, this.lamps);
      this.halos.end();
    }
    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame(this.tick);
  };
}
