import { Matrix4, Quaternion, Vector3, type PerspectiveCamera } from "three";
import { punchEnvelope, swoopPose } from "../game/ceremony.ts";
import { toScene } from "./coords.ts";

const PUNCH_FOV = 0.1;
const PUNCH_DOLLY = 0.12;
const LOOK_HEIGHT = 1;
const UP = new Vector3(0, 1, 0);

export interface MomentPose {
  x: number;
  y: number;
  z: number;
  heading: number;
}

export class CameraMoments {
  private punchStarted = -Infinity;
  private readonly calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly focus = new Vector3();
  private readonly from = new Vector3();
  private readonly chase = new Vector3();
  private readonly chaseTurn = new Quaternion();
  private readonly turn = new Quaternion();
  private readonly look = new Matrix4();

  get reducedMotion(): boolean {
    return this.calm.matches;
  }

  punch(time: number): void {
    if (!this.calm.matches) this.punchStarted = time;
  }

  calmDown(): void {
    this.punchStarted = -Infinity;
  }

  apply(camera: PerspectiveCamera, pose: MomentPose, swoop: number | undefined, time: number) {
    toScene(pose.x, pose.y, pose.z + LOOK_HEIGHT, this.focus);
    if (swoop !== undefined && !this.calm.matches) this.swoop(camera, pose, swoop);
    const punch = punchEnvelope(time - this.punchStarted);
    if (punch <= 0) return;
    camera.position.lerp(this.focus, PUNCH_DOLLY * punch);
    camera.fov *= 1 - PUNCH_FOV * punch;
    camera.updateProjectionMatrix();
  }

  private swoop(camera: PerspectiveCamera, pose: MomentPose, progress: number): void {
    const { angle, height, distance, blend } = swoopPose(progress);
    const direction = pose.heading + angle;
    toScene(
      pose.x + Math.cos(direction) * distance,
      pose.y + Math.sin(direction) * distance,
      pose.z + height,
      this.from,
    );
    this.look.lookAt(this.from, this.focus, UP);
    this.turn.setFromRotationMatrix(this.look);
    this.chase.copy(camera.position);
    this.chaseTurn.copy(camera.quaternion);
    camera.position.lerpVectors(this.from, this.chase, blend);
    camera.quaternion.slerpQuaternions(this.turn, this.chaseTurn, blend);
  }
}
