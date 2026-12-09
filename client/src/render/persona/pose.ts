import { Bone, Matrix4, Quaternion, Vector3, type Object3D, type Skeleton } from "three";
import { headYaw } from "../../game/driverShot.ts";
import { RIG_BONES, rigJoints, type PlacedFrame, type RigPose } from "../models/crowdRig.ts";

export type PersonaPose = "seated" | "idle";

export type PersonaIdleClip = "idle_a" | "floor_idle" | "floor_pose";

/** The garage figure's clips and how often each one is picked: Breathing Idle half the time, then the two floor sits. */
export const IDLE_WEIGHTS: readonly (readonly [PersonaIdleClip, number])[] = [
  ["idle_a", 0.5],
  ["floor_idle", 0.25],
  ["floor_pose", 0.25],
];

export function pickIdleClip(random: () => number = Math.random): PersonaIdleClip {
  let roll = random();
  for (const [name, weight] of IDLE_WEIGHTS) {
    roll -= weight;
    if (roll < 0) return name;
  }
  return IDLE_WEIGHTS[IDLE_WEIGHTS.length - 1]![0];
}

/** The pose of a looping or one-shot clip at `time` seconds, interpolated between its keys, written into `out`. */
export function sampledFrame(
  frames: readonly RigPose[],
  seconds: number,
  loop: boolean,
  time: number,
  out: RigPose,
): RigPose {
  const last = frames.length - 1;
  if (last < 0) return out;
  const phase = seconds > 0 ? time / seconds : 0;
  const at = loop
    ? (((phase % 1) + 1) % 1) * frames.length
    : Math.min(1, Math.max(0, phase)) * last;
  const first = Math.floor(at) % frames.length;
  const second = loop ? (first + 1) % frames.length : Math.min(first + 1, last);
  const mix = at - Math.floor(at);
  const a = frames[first]!;
  const b = frames[second]!;
  out.turns.forEach((turn, index) => turn.copy(a.turns[index]!).slerp(b.turns[index]!, mix));
  out.pelvis.lerpVectors(a.pelvis, b.pelvis, mix);
  return out;
}

type Side = "l" | "r";

const SIDES: readonly [Side, number][] = [
  ["l", -1],
  ["r", 1],
];
const BONE_AXIS = new Vector3(0, 1, 0);
const SINK = new Vector3(0, 0.06, 0);
const WHEEL = new Vector3(0.4, 0.38, 0);
const GRIP = new Vector3(-0.05, 0.04, 0.15);
const ELBOW_POLE = new Vector3(0, -1, 0.6);
const RAISED = new Vector3(0.15, 1, 0.45).normalize();
const UP = new Vector3(0, 1, 0);
const NECK_SHARE = 0.4;
const ONE = new Vector3(1, 1, 1);

/**
 * Poses the kit's 18-bone rig. The seated pose is solved in code: directions are in the rig's frame
 * (+X forward, +Y up, the figure's left at −Z) and say where a bone's head-to-tail axis points, and
 * the hands reach the steering wheel through a two-bone solve, so both body fits grip the same rim.
 * The idle pose plays one of the crowd clips (`pickIdleClip`) through `applyFrame`: the clip's world
 * turns and pelvis place, fitted to this figure by `crowdRig`. `seat` is the point placed on the car's `driver_seat`:
 * the hips sink below it so the tallest hair and hats stay under the roof. A head turn is a yaw
 * about the frame's up axis shared between neck and head, so every piece skinned to them follows;
 * it outlives `pose` until `turn(0)`.
 */
export class Rig {
  readonly seat = new Vector3();
  private readonly bones = new Map<string, Bone>();
  private readonly rest: Quaternion[];
  private readonly restWorld = new Map<string, Quaternion>();
  private readonly posedWorld = new Map<string, Quaternion>();
  private readonly hipsRest = new Vector3();
  private readonly toFrame = new Matrix4();
  private readonly scratch = new Matrix4();
  private readonly scale = new Vector3();
  private readonly swing = new Quaternion();
  private yaw = 0;

  constructor(
    private readonly skeleton: Skeleton,
    private readonly frame: Object3D,
  ) {
    for (const bone of skeleton.bones) {
      this.bones.set(bone.name, bone);
      this.posedWorld.set(bone.name, new Quaternion());
    }
    this.rest = skeleton.bones.map((bone) => bone.quaternion.clone());
    this.refresh();
    for (const bone of skeleton.bones)
      this.restWorld.set(bone.name, this.orientation(bone, new Quaternion()));
    const hips = this.bones.get("hips");
    if (hips) {
      this.position(hips, this.seat).add(SINK);
      this.hipsRest.copy(hips.position);
    }
  }

  /** Where the rest joints sit, in `RIG_BONES` order; undefined when a bone is missing. */
  restJoints(): Vector3[] | undefined {
    return rigJoints(this.frame);
  }

  pose(pose: PersonaPose, raise = 0, placed?: PlacedFrame): void {
    this.skeleton.bones.forEach((bone, index) => bone.quaternion.copy(this.rest[index]!));
    this.bones.get("hips")?.position.copy(this.hipsRest);
    this.refresh();
    if (pose === "seated") this.sit();
    else if (placed) this.applyFrame(placed);
    if (raise !== 0) this.raise(raise);
    this.turnHead();
  }

  yawTo(target: Vector3): number {
    const head = this.bones.get("head");
    if (!head) return 0;
    this.frame.updateWorldMatrix(true, false);
    this.refresh();
    const at = this.position(head, new Vector3());
    const local = this.frame.worldToLocal(target.clone());
    return headYaw(local.x - at.x, local.z - at.z);
  }

  turn(yaw: number): void {
    this.yaw = yaw;
    this.skeleton.bones.forEach((bone, index) => {
      if (bone.name === "neck" || bone.name === "head") bone.quaternion.copy(this.rest[index]!);
    });
    this.refresh();
    this.turnHead();
  }

  private turnHead(): void {
    if (this.yaw === 0) return;
    this.twist("neck", this.yaw * NECK_SHARE);
    this.twist("head", this.yaw * (1 - NECK_SHARE));
  }

  private twist(name: string, angle: number): void {
    const bone = this.bones.get(name);
    if (!bone?.parent) return;
    const parent = this.orientation(bone.parent, new Quaternion());
    const current = this.orientation(bone, new Quaternion());
    const spin = new Quaternion().setFromAxisAngle(UP, angle);
    bone.quaternion.copy(parent.invert().multiply(spin.multiply(current)));
    bone.updateMatrixWorld(true);
  }

  private sit(): void {
    for (const [side, sign] of SIDES) {
      this.aim(`thigh_${side}`, new Vector3(1, 0.05, sign * 0.1));
      this.aim(`shin_${side}`, new Vector3(0.35, -1, 0));
      this.aim(`foot_${side}`, new Vector3(1, -0.25, sign * 0.1));
      const grip = WHEEL.clone()
        .add(this.seat)
        .add(GRIP.clone().setZ(GRIP.z * sign));
      this.reach(side, sign, grip);
    }
  }

  /**
   * One crowd-clip key on this rig: each bone's world turn is the clip's turn over its rest turn, and
   * the hips take the place the clip's pelvis puts them, so sitting clips rest on the floor.
   */
  private applyFrame(frame: PlacedFrame): void {
    RIG_BONES.forEach((name, index) => {
      const bone = this.bones.get(name);
      const rest = this.restWorld.get(name);
      if (!bone || !rest) return;
      const posed = this.posedWorld.get(name)!;
      posed.multiplyQuaternions(frame.turns[index]!, rest);
      const parent =
        bone.parent instanceof Bone ? this.posedWorld.get(bone.parent.name) : undefined;
      if (parent) bone.quaternion.copy(this.swing.copy(parent).invert().multiply(posed));
      else bone.quaternion.copy(posed);
    });
    const hips = this.bones.get("hips");
    const hipsAt = RIG_BONES.indexOf("hips");
    const parentAt = hips?.parent ? RIG_BONES.indexOf(hips.parent.name) : -1;
    const parentWorld =
      hips?.parent instanceof Bone ? this.posedWorld.get(hips.parent.name) : undefined;
    if (hips && parentAt >= 0 && parentWorld) {
      const parentMatrix = new Matrix4().compose(frame.placed[parentAt]!, parentWorld, ONE);
      hips.position.copy(frame.placed[hipsAt]!).applyMatrix4(parentMatrix.invert());
    }
    hips?.updateMatrixWorld(true);
    this.frame.updateMatrixWorld(true);
    this.refresh();
  }

  private raise(angle: number): void {
    const arm = this.bones.get("upper_arm_r");
    if (!arm) return;
    const current = BONE_AXIS.clone().applyQuaternion(this.orientation(arm, new Quaternion()));
    const axis = current.clone().cross(RAISED);
    if (axis.lengthSq() < 1e-8) return;
    this.aim("upper_arm_r", current.applyAxisAngle(axis.normalize(), angle));
  }

  private reach(side: Side, sign: number, target: Vector3): void {
    const upper = this.bones.get(`upper_arm_${side}`);
    const fore = this.bones.get(`forearm_${side}`);
    const hand = this.bones.get(`hand_${side}`);
    if (!upper || !fore || !hand) return;
    const shoulder = this.position(upper, new Vector3());
    const elbow = this.position(fore, new Vector3());
    const wrist = this.position(hand, new Vector3());
    const a = shoulder.distanceTo(elbow);
    const b = elbow.distanceTo(wrist);
    const toTarget = target.clone().sub(shoulder);
    const d = Math.min(Math.max(toTarget.length(), Math.abs(a - b) + 1e-3), a + b - 1e-3);
    const along = toTarget.normalize();
    const x = (a * a - b * b + d * d) / (2 * d);
    const pole = ELBOW_POLE.clone().setZ(ELBOW_POLE.z * sign);
    const bend = pole.sub(along.clone().multiplyScalar(pole.dot(along))).normalize();
    const bent = along
      .multiplyScalar(x)
      .add(bend.multiplyScalar(Math.sqrt(Math.max(0, a * a - x * x))));
    this.aim(`upper_arm_${side}`, bent);
    this.aim(`forearm_${side}`, target.clone().sub(this.position(fore, elbow)));
  }

  private aim(name: string, direction: Vector3): void {
    const bone = this.bones.get(name);
    if (!bone?.parent) return;
    const parent = this.orientation(bone.parent, new Quaternion());
    const current = this.orientation(bone, new Quaternion());
    const axis = BONE_AXIS.clone().applyQuaternion(current);
    const swing = new Quaternion().setFromUnitVectors(axis, direction.clone().normalize());
    bone.quaternion.copy(parent.invert().multiply(swing.multiply(current)));
    bone.updateMatrixWorld(true);
  }

  private refresh(): void {
    this.frame.updateMatrixWorld(true);
    this.toFrame.copy(this.frame.matrixWorld).invert();
  }

  private relative(object: Object3D): Matrix4 {
    return this.scratch.multiplyMatrices(this.toFrame, object.matrixWorld);
  }

  private orientation(object: Object3D, target: Quaternion): Quaternion {
    this.relative(object).decompose(new Vector3(), target, this.scale);
    return target;
  }

  private position(object: Object3D, target: Vector3): Vector3 {
    return target.setFromMatrixPosition(this.relative(object));
  }
}
