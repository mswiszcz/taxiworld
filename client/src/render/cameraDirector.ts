import { Vector3, type Object3D, type PerspectiveCamera } from "three";
import { isMounted, type CameraView, type MountedView } from "../game/cameraView.ts";
import { CHASE_FRAMINGS } from "../game/framings.ts";
import type { GroundAt } from "./cameraBoom.ts";
import { findCabMounts, releaseCab, trimCab, type CabMounts, type CabTrim } from "./cabMounts.ts";
import type { CameraObstacles } from "./cameraObstacles.ts";
import { ChaseCamera, type CameraDrive, type ChasePose } from "./chaseCamera.ts";
import { CarShot, type ShotCab } from "./carShot.ts";
import { MountedCamera } from "./mountedCamera.ts";

const SNUG = 0.6;

export interface VehicleCamera {
  height?: number;
  bus?: boolean;
}

const BUS_MOUNTS: Readonly<Record<MountedView, Vector3>> = {
  hood: new Vector3(4.78, 3.25, 0),
  cockpit: new Vector3(4.72, 3.15, 0.35),
};

export class CameraDirector {
  private current: CameraView;
  private readonly chase: ChaseCamera;
  private readonly mounted: MountedCamera;
  private readonly shot: CarShot;
  private readonly chaseNear: number;
  private readonly calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  private cab: Object3D | undefined;
  private fitted: Object3D | undefined;
  private mounts: CabMounts | undefined;
  private trimmed: CabTrim | undefined;
  private detached = false;

  constructor(
    private readonly camera: PerspectiveCamera,
    view: CameraView,
    ground?: GroundAt,
    obstacles?: CameraObstacles,
  ) {
    this.chase = new ChaseCamera(camera, ground, obstacles);
    this.mounted = new MountedCamera(camera, () => this.calm.matches);
    this.shot = new CarShot(camera, () => this.calm.matches, ground, obstacles);
    this.chaseNear = camera.near;
    this.current = view;
    this.aim();
  }

  get view(): CameraView {
    return this.current;
  }

  get seated(): boolean {
    return this.trimmed?.seated ?? false;
  }

  set view(view: CameraView) {
    this.current = view;
    this.aim();
  }

  get framingCar(): boolean {
    return this.shot.active;
  }

  frameCar(onArrive: () => void): void {
    this.shot.begin(isMounted(this.current), onArrive);
  }

  releaseCar(): void {
    this.shot.release();
  }

  kick(fov: number, shake: number): void {
    if (!isMounted(this.current) && !this.shot.active) this.chase.kick(fov, shake);
  }

  jolt(x: number, y: number): void {
    if (!isMounted(this.current) && !this.shot.active) this.chase.jolt(x, y);
  }

  update(
    cab: ShotCab,
    pose: ChasePose,
    drive: CameraDrive,
    dt: number,
    airborne: boolean,
    vehicle?: VehicleCamera,
  ): void {
    this.follow(cab, pose, drive, dt, airborne, vehicle);
    if (this.shot.active) {
      this.mountsOf(cab);
      this.shot.update(cab, pose.heading, drive.speed, dt);
    }
  }

  settle(): void {
    const mounts = this.mounts;
    if (!mounts) return;
    const view = this.current;
    const mounted = isMounted(view) ? view : undefined;
    const seated =
      mounted !== undefined && this.mounted.eye.distanceTo(this.camera.position) < SNUG;
    const open = this.shot.active;
    const trimmed = this.trimmed;
    if (
      !trimmed ||
      trimmed.view !== mounted ||
      trimmed.seated !== seated ||
      trimmed.open !== open
    ) {
      this.trimmed = { view: mounted, seated, open };
      trimCab(mounts, this.trimmed);
    }
  }

  setDetached(detached: boolean): void {
    if (this.detached === detached) return;
    this.detached = detached;
    if (detached) {
      if (this.mounts) trimCab(this.mounts, { view: undefined, seated: false, open: false });
      this.trimmed = undefined;
      this.camera.near = this.chaseNear;
      this.camera.updateProjectionMatrix();
    } else {
      this.camera.near = this.chaseNear;
      this.camera.updateProjectionMatrix();
      this.aim();
      this.reset();
    }
  }

  reset(): void {
    this.chase.reset();
    this.mounted.reset();
  }

  dispose(): void {
    if (this.mounts) releaseCab(this.mounts);
    this.cab = undefined;
    this.mounts = undefined;
    this.trimmed = undefined;
  }

  private follow(
    cab: ShotCab,
    pose: ChasePose,
    drive: CameraDrive,
    dt: number,
    airborne: boolean,
    vehicle?: VehicleCamera,
  ): void {
    const view = this.current;
    if (isMounted(view)) {
      const mounts = this.mountsOf(cab);
      if (mounts) {
        this.mounted.update(
          mounts,
          view,
          pose.heading,
          drive.speed,
          dt,
          vehicle?.bus ? BUS_MOUNTS[view] : undefined,
        );
        return;
      }
    }
    this.camera.near = this.chaseNear;
    const targetHeight = vehicle?.height ?? cab.height;
    if (cab.root !== this.fitted) {
      this.fitted = cab.root;
      this.chase.fit(targetHeight);
    } else {
      this.chase.fitTo(targetHeight, dt);
    }
    this.chase.update(pose, drive, dt, airborne);
  }

  private aim(): void {
    if (!isMounted(this.current)) this.chase.frame(CHASE_FRAMINGS[this.current]);
    this.mounted.reset();
  }

  private mountsOf(cab: ShotCab): CabMounts | undefined {
    if (cab.root !== this.cab) {
      this.dispose();
      this.cab = cab.root;
      this.mounts = findCabMounts(cab.root);
    }
    return this.mounts;
  }
}
