import { Matrix4, Quaternion, Vector3, type Bone, type Object3D, type Skeleton } from "three";
import { headYaw } from "../../game/driverShot.ts";

export type PersonaPose = "seated" | "standing";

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
const STANDING: readonly (readonly [string, readonly [number, number, number]])[] = [
  ["hips", [-0.263, 0.954, -0.14]],
  ["spine", [-0.109, 0.991, -0.076]],
  ["chest", [-0.037, 0.999, -0.036]],
  ["neck", [0.047, 0.996, -0.078]],
  ["head", [-0.117, 0.989, -0.091]],
  ["thigh_l", [0.551, -0.832, 0.057]],
  ["shin_l", [0.182, -0.919, 0.349]],
  ["foot_l", [0.959, -0.194, 0.206]],
  ["upper_arm_l", [-0.031, -0.976, -0.214]],
  ["forearm_l", [0.134, -0.99, 0.052]],
  ["hand_l", [0.964, -0.187, -0.19]],
  ["thigh_r", [0.452, -0.889, -0.076]],
  ["shin_r", [-0.125, -0.985, -0.118]],
  ["foot_r", [0.934, -0.351, 0.063]],
  ["upper_arm_r", [0.081, -0.946, 0.315]],
  ["forearm_r", [0.193, -0.98, 0.039]],
  ["hand_r", [0.226, -0.939, 0.259]],
];

/**
 * Poses the kit's 18-bone rig in code. Directions are in the rig's frame (+X forward, +Y up, the
 * figure's left at −Z) and say where a bone's head-to-tail axis points; bones not named keep their
 * rest rotation relative to their parent. Standing is Mixamo's `Male Standing Pose`, leaning back
 * with the ankles crossed: `STANDING` is printed by `tools/art/crowd_anims.py`, and the hips are
 * lowered until the lower sole is back on the ground. Seated hands reach the steering wheel through
 * a two-bone solve, so both body fits grip the same rim. `seat` is the point placed on the car's `driver_seat`:
 * the hips sink below it so the tallest hair and hats stay under the roof. A head turn is a yaw
 * about the frame's up axis shared between neck and head, so every piece skinned to them follows;
 * it outlives `pose` until `turn(0)`.
 */
export class Rig {
  readonly seat = new Vector3();
  private readonly bones = new Map<string, Bone>();
  private readonly rest: Quaternion[];
  private readonly hipsRest = new Vector3();
  private readonly soles: { foot: Bone; points: Vector3[] }[] = [];
  private readonly toFrame = new Matrix4();
  private readonly scratch = new Matrix4();
  private readonly scale = new Vector3();
  private yaw = 0;

  constructor(
    private readonly skeleton: Skeleton,
    private readonly frame: Object3D,
  ) {
    for (const bone of skeleton.bones) this.bones.set(bone.name, bone);
    this.rest = skeleton.bones.map((bone) => bone.quaternion.clone());
    this.refresh();
    const hips = this.bones.get("hips");
    if (hips) {
      this.position(hips, this.seat).add(SINK);
      this.hipsRest.copy(hips.position);
    }
    for (const [side] of SIDES) {
      const foot = this.bones.get(`foot_${side}`);
      if (!foot) continue;
      const ankle = this.position(foot, new Vector3());
      const turned = this.orientation(foot, new Quaternion());
      const toe = BONE_AXIS.clone().applyQuaternion(turned);
      const points = [new Vector3(0, -ankle.y, 0)];
      if (toe.y < -1e-3) points.push(toe.multiplyScalar(ankle.y / -toe.y));
      turned.invert();
      this.soles.push({ foot, points: points.map((point) => point.applyQuaternion(turned)) });
    }
  }

  pose(pose: PersonaPose, raise = 0): void {
    this.skeleton.bones.forEach((bone, index) => bone.quaternion.copy(this.rest[index]!));
    this.bones.get("hips")?.position.copy(this.hipsRest);
    this.refresh();
    if (pose === "seated") this.sit();
    else this.stand();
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

  private stand(): void {
    const direction = new Vector3();
    for (const [name, aim] of STANDING) this.aim(name, direction.fromArray(aim));
    const hips = this.bones.get("hips");
    if (!hips?.parent) return;
    const turned = new Quaternion();
    const point = new Vector3();
    let lowest = Infinity;
    for (const { foot, points } of this.soles) {
      this.orientation(foot, turned);
      const ankle = this.position(foot, new Vector3());
      for (const sole of points) {
        lowest = Math.min(lowest, ankle.y + point.copy(sole).applyQuaternion(turned).y);
      }
    }
    if (!Number.isFinite(lowest)) return;
    this.orientation(hips.parent, turned).invert();
    hips.position.add(point.set(0, -lowest, 0).applyQuaternion(turned).divide(this.scale));
    hips.updateMatrixWorld(true);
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
