import {
  Box3,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from "three";
import type { CollisionWorld } from "@taxiworld/shared";
import { InstanceLayer } from "./instanceLayer.ts";
import { radialTexture } from "./textures.ts";

const LIFT = 0.18;
const SPREAD = 1.25;
const FADE_HEIGHT = 6;
const UP = new Vector3(0, 1, 0);

export interface Footprint {
  length: number;
  width: number;
}

export function footprintOf(geometry: BufferGeometry): Footprint {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const size = (geometry.boundingBox ?? new Box3()).getSize(new Vector3());
  return { length: size.x, width: size.z };
}

export class ContactShadows {
  private readonly geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly texture = radialTexture("rgba(0,0,0,0.62)", "rgba(0,0,0,0)");
  private readonly material = new MeshBasicMaterial({
    map: this.texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -12,
  });
  private readonly layer: InstanceLayer;
  private readonly ground = { height: 0, gx: 0, gy: 0, onDeck: false };
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly normal = new Vector3();
  private readonly tilt = new Quaternion();
  private readonly yaw = new Quaternion();
  private readonly scale = new Vector3();

  constructor(
    parent: Object3D,
    private readonly world: CollisionWorld,
  ) {
    this.layer = new InstanceLayer(parent, this.geometry, this.material, { initialCapacity: 64 });
  }

  begin(): void {
    this.layer.begin();
  }

  push(x: number, y: number, z: number, heading: number, footprint: Footprint): void {
    const ground = this.world.groundAt(x, y, z + 0.5, this.ground);
    const height = Math.max(0, z - ground.height);
    if (height > FADE_HEIGHT) return;
    const shrink = 1 - (height / FADE_HEIGHT) * 0.6;
    this.normal.set(-ground.gx, 1, ground.gy).normalize();
    this.tilt.setFromUnitVectors(UP, this.normal);
    this.yaw.setFromAxisAngle(UP, heading);
    this.position.set(x, ground.height + LIFT, -y);
    this.scale.set(footprint.length * SPREAD * shrink, 1, footprint.width * SPREAD * shrink);
    this.matrix.compose(this.position, this.tilt.multiply(this.yaw), this.scale);
    this.layer.pushMatrix(this.matrix);
  }

  end(): void {
    this.layer.end();
  }

  dispose(): void {
    this.layer.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
