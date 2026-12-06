import {
  MathUtils,
  Matrix4,
  Quaternion,
  Vector3,
  type Object3D,
  type PerspectiveCamera,
} from "three";
import {
  SHOT_FOV,
  driverFraming,
  framedAim,
  glideFrame,
  glidePoint,
  glideVia,
  shotSide,
  type DriverFraming,
  type GlideFrame,
  type ShotSide,
} from "../game/driverShot.ts";
import { BOOM_RADIUS, CameraBoom, type GroundAt } from "./cameraBoom.ts";
import type { CabMounts } from "./cabMounts.ts";
import type { CameraObstacles, Point3 } from "./cameraObstacles.ts";
import { toScene } from "./coords.ts";

const UP = new Vector3(0, 1, 0);

export interface ShotDriver {
  look(target: Vector3, amount: number): void;
  lookAhead(): void;
}

export interface ShotCab {
  root: Object3D;
  height: number;
  driver: ShotDriver | undefined;
}

export class DriverShot {
  private elapsed = 0;
  private inside = false;
  private side: ShotSide | undefined;
  private arrive: (() => void) | undefined;
  private running = false;
  private readonly boom: CameraBoom;
  private readonly eye = new Vector3();
  private readonly focus = new Vector3();
  private readonly head = new Vector3();
  private readonly ahead = new Vector3();
  private readonly turn = new Quaternion();
  private readonly look = new Matrix4();
  private readonly placed: Point3 = { x: 0, y: 0, z: 0 };
  private readonly plan: Point3 = { x: 0, y: 0, z: 0 };
  private readonly from: Point3 = { x: 0, y: 0, z: 0 };
  private readonly via: Point3 = { x: 0, y: 0, z: 0 };
  private readonly glide: Point3 = { x: 0, y: 0, z: 0 };
  private readonly aim: Point3 = { x: 0, y: 0, z: 0 };
  private readonly framing: DriverFraming = {
    position: { x: 0, y: 0, z: 0 },
    head: { x: 0, y: 0, z: 0 },
    window: { x: 0, y: 0, z: 0 },
  };
  private readonly glideState: GlideFrame = { blend: 0, turn: 0, arrived: false };

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly calm: () => boolean,
    ground: GroundAt = () => -Infinity,
    private readonly obstacles?: CameraObstacles,
  ) {
    this.boom = new CameraBoom(obstacles, ground);
  }

  get active(): boolean {
    return this.running;
  }

  begin(inside: boolean, onArrive: () => void): void {
    this.running = true;
    this.elapsed = 0;
    this.inside = inside;
    this.side = undefined;
    this.arrive = onArrive;
    this.boom.reset();
  }

  update(
    mounts: CabMounts | undefined,
    driver: ShotDriver | undefined,
    heading: number,
    dt: number,
  ): void {
    const frame = glideFrame(this.elapsed, this.calm(), this.glideState);
    this.elapsed += dt;
    if (mounts) {
      this.frame(mounts, heading, dt, frame.blend);
      driver?.look(this.camera.position, frame.turn);
    }
    if (frame.arrived || !mounts) this.arrived();
  }

  release(driver: ShotDriver | undefined): void {
    this.running = false;
    this.arrive = undefined;
    driver?.lookAhead();
  }

  private frame(mounts: CabMounts, heading: number, dt: number, blend: number) {
    const { chassis } = mounts;
    chassis.updateWorldMatrix(true, false);
    this.eye.copy(mounts.cockpit).applyMatrix4(chassis.matrixWorld);
    const eye = Object.assign(this.plan, { x: this.eye.x, y: -this.eye.z, z: this.eye.y });
    this.side ??= this.clearerSide(eye, heading);
    const { position, head, window } = driverFraming(eye, heading, this.side, this.framing);
    const placed = this.boom.place(head, position, dt, this.placed);
    const aim = framedAim(placed, head, this.camera.aspect, this.aim);
    toScene(head.x, head.y, head.z, this.head);
    toScene(aim.x, aim.y, aim.z, this.focus);

    const camera = this.camera;
    camera.getWorldDirection(this.ahead);
    this.ahead.multiplyScalar(camera.position.distanceTo(this.head)).add(camera.position);
    this.focus.lerpVectors(this.ahead, this.focus, blend);
    const from = Object.assign(this.from, {
      x: camera.position.x,
      y: -camera.position.z,
      z: camera.position.y,
    });
    const via = glideVia(from, placed, window, this.inside, this.via);
    const { x, y, z } = glidePoint(from, via, placed, blend, this.glide);
    toScene(x, y, z, camera.position);
    this.look.lookAt(camera.position, this.focus, UP);
    this.turn.setFromRotationMatrix(this.look);
    camera.quaternion.slerp(this.turn, blend);
    camera.fov = MathUtils.lerp(camera.fov, SHOT_FOV, blend);
    camera.updateProjectionMatrix();
  }

  private clearerSide(eye: Point3, heading: number): ShotSide {
    const obstacles = this.obstacles;
    if (!obstacles) return 1;
    const clear = (side: ShotSide) => {
      const { head, position } = driverFraming(eye, heading, side);
      return obstacles.clearFraction(head, position, BOOM_RADIUS);
    };
    return shotSide(clear(1), clear(-1));
  }

  private arrived(): void {
    const arrive = this.arrive;
    this.arrive = undefined;
    arrive?.();
  }
}
