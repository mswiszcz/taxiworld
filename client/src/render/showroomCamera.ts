import { Box3, MathUtils, Ray, Vector3 } from "three";
import { setReach } from "./garageSet.ts";
import type { PreviewShot } from "./showroomShots.ts";
import { PITCH_LIMITS, ZOOM_LIMITS, eyeOf, roomReach, type Orbit } from "./showroomShots.ts";

const GLIDE_SECONDS = 0.5;
export const DRIFT_AFTER = 4;
const DRIFT_RATE = 0.12;
const DRAG_TURN = 0.006;
const CLEARANCE = 0.3;
const FAR_SIDE = 100;
const LIFT_STEP = 0.01;

interface Glide {
  from: Orbit;
  to: Orbit;
  elapsed: number;
  duration: number;
}

function reach(orbit: Orbit): number {
  return Math.min(roomReach(orbit), setReach(orbit));
}

function orbitOf({ eye, target }: PreviewShot): Orbit {
  const offset = eye.clone().sub(target);
  const distance = offset.length();
  return {
    target: target.clone(),
    yaw: Math.atan2(offset.z, offset.x),
    pitch: Math.asin(MathUtils.clamp(offset.y / distance, -1, 1)),
    distance,
  };
}

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

function turnBetween(from: number, to: number): number {
  return MathUtils.euclideanModulo(to - from + Math.PI, Math.PI * 2) - Math.PI;
}

function blend(from: Orbit, to: Orbit, t: number): Orbit {
  return {
    target: from.target.clone().lerp(to.target, t),
    yaw: from.yaw + turnBetween(from.yaw, to.yaw) * t,
    pitch: MathUtils.lerp(from.pitch, to.pitch, t),
    distance: MathUtils.lerp(from.distance, to.distance, t),
  };
}

export class ShowroomCamera {
  private glide: Glide | undefined;
  private rest: Orbit;
  private shotDistance: number;
  private idle = 0;
  private dragged = false;
  private readonly obstacle = new Box3();
  fits: (orbit: Orbit) => boolean = () => true;

  constructor(shot: PreviewShot, cab: Box3) {
    this.rest = orbitOf(shot);
    this.shotDistance = this.rest.distance;
    this.avoid(cab);
    this.rest = this.clamped(this.rest);
  }

  avoid(cab: Box3): void {
    this.obstacle.copy(cab).expandByScalar(CLEARANCE);
  }

  get orbit(): Orbit {
    return this.fitted(this.planned);
  }

  private get planned(): Orbit {
    const glide = this.glide;
    if (!glide) return this.rest;
    return blend(glide.from, glide.to, easeOut(Math.min(1, glide.elapsed / glide.duration)));
  }

  eye(out = new Vector3()): Vector3 {
    return eyeOf(this.orbit, out);
  }

  get moved(): boolean {
    return this.dragged;
  }

  aim(shot: PreviewShot, cut: boolean): void {
    this.idle = 0;
    this.dragged = false;
    this.go(shot, cut);
  }

  reframe(shot: PreviewShot, cut: boolean): void {
    if (!this.dragged) this.go(shot, cut);
  }

  nudge(): void {
    this.idle = 0;
  }

  drag(dx: number, dy: number): void {
    this.settle();
    this.rest = this.clamped({
      ...this.rest,
      yaw: this.rest.yaw + dx * DRAG_TURN,
      pitch: this.rest.pitch + dy * DRAG_TURN,
    });
  }

  zoom(factor: number): void {
    this.settle();
    this.rest = this.clamped({ ...this.rest, distance: this.rest.distance * factor });
  }

  step(dt: number, drift: boolean): void {
    this.idle += dt;
    const glide = this.glide;
    if (glide) {
      glide.elapsed += dt;
      if (glide.elapsed >= glide.duration) this.glide = undefined;
      return;
    }
    if (drift && this.idle >= DRIFT_AFTER) {
      this.rest = this.clamped({ ...this.rest, yaw: this.rest.yaw + DRIFT_RATE * dt });
    }
  }

  private go(shot: PreviewShot, cut: boolean): void {
    const to = orbitOf(shot);
    this.shotDistance = to.distance;
    const clamped = this.clamped(to);
    this.glide = cut
      ? undefined
      : { from: this.planned, to: clamped, elapsed: 0, duration: GLIDE_SECONDS };
    this.rest = clamped;
  }

  private settle(): void {
    this.rest = this.planned;
    this.glide = undefined;
    this.idle = 0;
    this.dragged = true;
  }

  private clamped(orbit: Orbit): Orbit {
    const pitch = MathUtils.clamp(orbit.pitch, PITCH_LIMITS.min, PITCH_LIMITS.max);
    const zoomed = MathUtils.clamp(
      orbit.distance,
      this.shotDistance * ZOOM_LIMITS.min,
      this.shotDistance * ZOOM_LIMITS.max,
    );
    return { ...orbit, pitch, distance: zoomed };
  }

  private fitted(orbit: Orbit): Orbit {
    const at = (pitch: number): Orbit => {
      const lifted = { ...orbit, pitch };
      return { ...lifted, distance: Math.min(this.clear(lifted, orbit.distance), reach(lifted)) };
    };
    let fitted = at(orbit.pitch);
    while (
      fitted.distance < orbit.distance &&
      fitted.pitch < PITCH_LIMITS.max &&
      !this.fits(fitted)
    ) {
      fitted = at(Math.min(PITCH_LIMITS.max, fitted.pitch + LIFT_STEP));
    }
    return fitted;
  }

  private clear(orbit: Orbit, distance: number): number {
    const outward = eyeOf({ ...orbit, target: new Vector3(), distance: 1 });
    const back = new Ray(orbit.target.clone().addScaledVector(outward, FAR_SIDE), outward.negate());
    const exit = back.intersectBox(this.obstacle, new Vector3());
    if (!exit) return distance;
    return Math.max(distance, FAR_SIDE - exit.distanceTo(back.origin));
  }
}
