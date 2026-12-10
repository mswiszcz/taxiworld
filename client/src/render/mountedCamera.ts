import { Euler, MathUtils, Quaternion, Vector3, type PerspectiveCamera } from "three";
import type { MountedView } from "../game/cameraView.ts";
import type { CabMounts } from "./cabMounts.ts";

const FOV: Readonly<Record<MountedView, number>> = { hood: 62, cockpit: 72 };
const SPEED_FOV = 5;
const TOP_SPEED = 45;
const SPEED_RATE = 3;
const TILT_RATE = 9;
const MOUNT_NEAR = 0.1;
const ROLL_FOLLOW = 0.5;
const MAX_ROLL = 0.05;
const DIP: Readonly<Record<MountedView, number>> = { hood: 0, cockpit: 0.08 };

const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(1, 0, 0);
const LOOK_ALONG_X = new Quaternion().setFromAxisAngle(UP, -Math.PI / 2);

export class MountedCamera {
  private speedRatio = 0;
  private settled = false;
  private readonly tilt = new Quaternion();
  private readonly yaw = new Quaternion();
  private readonly target = new Quaternion();
  private readonly unspin = new Quaternion();
  private readonly ahead = new Vector3();
  private readonly pivot = new Vector3();
  private readonly lean = new Euler(0, 0, 0, "ZYX");

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly calm: () => boolean,
  ) {}

  readonly eye = new Vector3();

  update(
    mounts: CabMounts,
    mount: MountedView,
    heading: number,
    speed: number,
    dt: number,
    mountOverride?: Vector3,
  ): void {
    const { chassis } = mounts;
    chassis.updateWorldMatrix(true, false);
    this.ahead.copy(FORWARD).transformDirection(chassis.matrixWorld);
    this.yaw.setFromAxisAngle(UP, heading);
    this.unspin.setFromAxisAngle(UP, heading - Math.atan2(-this.ahead.z, this.ahead.x));
    this.pivot.setFromMatrixPosition(mounts.root.matrixWorld);
    this.eye
      .copy(mountOverride ?? mounts[mount])
      .applyMatrix4(chassis.matrixWorld)
      .sub(this.pivot)
      .applyQuaternion(this.unspin)
      .add(this.pivot);
    const pitch = Math.atan2(this.ahead.y, Math.hypot(this.ahead.x, this.ahead.z));
    const calm = this.calm();
    this.lean.set(
      calm ? 0 : MathUtils.clamp(chassis.rotation.x * ROLL_FOLLOW, -MAX_ROLL, MAX_ROLL),
      0,
      (calm ? 0 : pitch) - DIP[mount],
    );
    this.target.setFromEuler(this.lean);
    if (this.settled) this.tilt.slerp(this.target, 1 - Math.exp(-TILT_RATE * dt));
    else this.tilt.copy(this.target);
    this.settled = true;

    const calmSpeed = calm ? 0 : Math.min(Math.abs(speed) / TOP_SPEED, 1);
    this.speedRatio = MathUtils.lerp(this.speedRatio, calmSpeed, 1 - Math.exp(-SPEED_RATE * dt));

    this.camera.position.copy(this.eye);
    this.camera.quaternion.copy(this.yaw).multiply(this.tilt).multiply(LOOK_ALONG_X);
    this.camera.near = MOUNT_NEAR;
    this.camera.fov = FOV[mount] + SPEED_FOV * this.speedRatio;
    this.camera.updateProjectionMatrix();
  }

  reset(): void {
    this.settled = false;
    this.speedRatio = 0;
  }
}
