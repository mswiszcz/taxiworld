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
  carFraming,
  framedAim,
  glideFrame,
  glidePoint,
  glideVia,
  shotSide,
  type CarFraming,
  type GlideFrame,
  type ShotSide,
} from "../game/carShot.ts";
import { driftStopped } from "../game/shiftEnd.ts";
import { BOOM_RADIUS, CameraBoom, type GroundAt } from "./cameraBoom.ts";
import type { CameraObstacles, Point3 } from "./cameraObstacles.ts";
import { toScene } from "./coords.ts";

const UP = new Vector3(0, 1, 0);
const MAX_GLIDE_SECONDS = 3.5;

export interface ShotCab {
  root: Object3D;
  height: number;
}

export class CarShot {
  private elapsed = 0;
  private inside = false;
  private side: ShotSide | undefined;
  private arrive: (() => void) | undefined;
  private running = false;
  private readonly boom: CameraBoom;
  private readonly centreVec = new Vector3();
  private readonly focusVec = new Vector3();
  private readonly aimVec = new Vector3();
  private readonly ahead = new Vector3();
  private readonly turn = new Quaternion();
  private readonly look = new Matrix4();
  private readonly placed: Point3 = { x: 0, y: 0, z: 0 };
  private readonly centre: Point3 = { x: 0, y: 0, z: 0 };
  private readonly from: Point3 = { x: 0, y: 0, z: 0 };
  private readonly via: Point3 = { x: 0, y: 0, z: 0 };
  private readonly glide: Point3 = { x: 0, y: 0, z: 0 };
  private readonly aim: Point3 = { x: 0, y: 0, z: 0 };
  private readonly framing: CarFraming = {
    position: { x: 0, y: 0, z: 0 },
    focus: { x: 0, y: 0, z: 0 },
    window: { x: 0, y: 0, z: 0 },
  };
  private readonly glideState: GlideFrame = { blend: 0, arrived: false };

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

  update(cab: ShotCab, heading: number, speed: number, dt: number): void {
    const stopped =
      this.calm() || this.elapsed >= MAX_GLIDE_SECONDS || driftStopped({ vx: speed, vy: 0 });
    const frame = glideFrame(this.elapsed, this.calm(), stopped, this.glideState);
    this.elapsed += dt;
    this.frame(cab, heading, dt, frame.blend);
    if (frame.arrived) this.arrived();
  }

  release(): void {
    this.running = false;
    this.arrive = undefined;
  }

  private frame(cab: ShotCab, heading: number, dt: number, blend: number) {
    cab.root.getWorldPosition(this.centreVec);
    const centre = Object.assign(this.centre, {
      x: this.centreVec.x,
      y: -this.centreVec.z,
      z: this.centreVec.y,
    });
    this.side ??= this.clearerSide(centre, heading);
    const { position, focus, window } = carFraming(centre, heading, this.side, this.framing);
    const placed = this.boom.place(focus, position, dt, this.placed);
    const aim = framedAim(placed, focus, this.camera.aspect, this.aim);
    toScene(focus.x, focus.y, focus.z, this.focusVec);
    toScene(aim.x, aim.y, aim.z, this.aimVec);

    const camera = this.camera;
    camera.getWorldDirection(this.ahead);
    this.ahead.multiplyScalar(camera.position.distanceTo(this.focusVec)).add(camera.position);
    this.aimVec.lerpVectors(this.ahead, this.aimVec, blend);
    const from = Object.assign(this.from, {
      x: camera.position.x,
      y: -camera.position.z,
      z: camera.position.y,
    });
    const via = glideVia(from, placed, window, this.inside, heading, this.side, this.via);
    const { x, y, z } = glidePoint(from, via, placed, blend, this.glide);
    toScene(x, y, z, camera.position);
    this.look.lookAt(camera.position, this.aimVec, UP);
    this.turn.setFromRotationMatrix(this.look);
    camera.quaternion.slerp(this.turn, blend);
    camera.fov = MathUtils.lerp(camera.fov, SHOT_FOV, blend);
    camera.updateProjectionMatrix();
  }

  private clearerSide(centre: Point3, heading: number): ShotSide {
    const obstacles = this.obstacles;
    if (!obstacles) return 1;
    const clear = (side: ShotSide) => {
      const { focus, position } = carFraming(centre, heading, side);
      return obstacles.clearFraction(focus, position, BOOM_RADIUS);
    };
    return shotSide(clear(1), clear(-1));
  }

  private arrived(): void {
    const arrive = this.arrive;
    this.arrive = undefined;
    arrive?.();
  }
}
