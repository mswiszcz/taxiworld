import type { Object3D, PerspectiveCamera } from "three";
import { isMounted, type CameraView } from "../game/cameraView.ts";
import { CHASE_FRAMINGS } from "../game/framings.ts";
import type { GroundAt } from "./cameraBoom.ts";
import { findCabMounts, releaseCab, trimCab, type CabMounts, type CabTrim } from "./cabMounts.ts";
import type { CameraObstacles } from "./cameraObstacles.ts";
import { ChaseCamera, type CameraDrive, type ChasePose } from "./chaseCamera.ts";
import { MountedCamera } from "./mountedCamera.ts";

const SNUG = 0.6;

export class CameraDirector {
  private current: CameraView;
  private readonly chase: ChaseCamera;
  private readonly mounted: MountedCamera;
  private readonly chaseNear: number;
  private readonly calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  private cab: Object3D | undefined;
  private mounts: CabMounts | undefined;
  private trimmed: CabTrim | undefined;

  constructor(
    private readonly camera: PerspectiveCamera,
    view: CameraView,
    ground?: GroundAt,
    obstacles?: CameraObstacles,
  ) {
    this.chase = new ChaseCamera(camera, ground, obstacles);
    this.mounted = new MountedCamera(camera, () => this.calm.matches);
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

  kick(fov: number, shake: number): void {
    if (!isMounted(this.current)) this.chase.kick(fov, shake);
  }

  update(cab: Object3D, pose: ChasePose, drive: CameraDrive, dt: number, airborne: boolean): void {
    const view = this.current;
    if (isMounted(view)) {
      const mounts = this.mountsOf(cab);
      if (mounts) {
        this.mounted.update(mounts, view, pose.heading, drive.speed, dt);
        return;
      }
    }
    this.camera.near = this.chaseNear;
    this.chase.update(pose, drive, dt, airborne);
  }

  settle(): void {
    const mounts = this.mounts;
    if (!mounts) return;
    const view = this.current;
    const mounted = isMounted(view) ? view : undefined;
    const seated =
      mounted !== undefined && this.mounted.eye.distanceTo(this.camera.position) < SNUG;
    if (this.trimmed?.view !== mounted || this.trimmed?.seated !== seated) {
      this.trimmed = { view: mounted, seated };
      trimCab(mounts, this.trimmed);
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

  private aim(): void {
    if (!isMounted(this.current)) this.chase.frame(CHASE_FRAMINGS[this.current]);
    this.mounted.reset();
  }

  private mountsOf(cab: Object3D): CabMounts | undefined {
    if (cab !== this.cab) {
      this.dispose();
      this.cab = cab;
      this.mounts = findCabMounts(cab);
    }
    return this.mounts;
  }
}
