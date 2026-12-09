import {
  Box3,
  Color,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from "three";
import { GROUND_LAYERS } from "./groundOcclusion.ts";
import { InstanceLayer } from "./instanceLayer.ts";
import type { DrawnGround } from "./roadSink.ts";

const LIFT = 0.06;
const SPREAD = 1.4;
const STRENGTH = 0.6;
const CORE = 0.6;
const FADE_HEIGHT = 6;
const SHRINK_AIRBORNE = 0.6;
const RANGE = { full: 60, cull: 80 };
const UP = new Vector3(0, 1, 0);

export interface Blob {
  shrink: number;
  strength: number;
}

export function blobFade(height: number, distance: number): Blob | undefined {
  if (height > FADE_HEIGHT || distance > RANGE.cull) return undefined;
  const lift = Math.max(0, height) / FADE_HEIGHT;
  const range = Math.min(1, Math.max(0, (distance - RANGE.full) / (RANGE.cull - RANGE.full)));
  return {
    shrink: 1 - lift * SHRINK_AIRBORNE,
    strength: (1 - lift) * (1 - range * range * (3 - 2 * range)),
  };
}

function blobMaterial(): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    color: "#000000",
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -12,
  });
  material.customProgramCacheKey = () => "contact-shadow";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 blobUv;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nblobUv = position.xz * 2.0;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 blobUv;")
      .replace(
        "#include <color_fragment>",
        `float blobFalloff = 1.0 - smoothstep( ${CORE.toFixed(2)}, 1.0, length( blobUv ) );
        diffuseColor.a *= ${STRENGTH.toFixed(2)} * vColor.r * blobFalloff;`,
      );
  };
  return material;
}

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
  private readonly material = blobMaterial();
  private readonly layer: InstanceLayer;
  private readonly ground = { height: 0, gx: 0, gy: 0, onDeck: false };
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly normal = new Vector3();
  private readonly tilt = new Quaternion();
  private readonly yaw = new Quaternion();
  private readonly scale = new Vector3();
  private readonly tint = new Color();
  private eye: Vector3 | undefined;

  constructor(
    parent: Object3D,
    private readonly world: Pick<DrawnGround, "at">,
  ) {
    this.layer = new InstanceLayer(parent, this.geometry, this.material, {
      colored: true,
      initialCapacity: 64,
      renderOrder: GROUND_LAYERS.contact,
    });
  }

  begin(eye?: Vector3): void {
    this.layer.begin();
    this.eye = eye;
  }

  push(x: number, y: number, z: number, heading: number, footprint: Footprint, strength = 1): void {
    const ground = this.world.at(x, y, z + 0.5, this.ground);
    const blob = blobFade(z - ground.height, this.distanceTo(x, y, z));
    if (!blob) return;
    this.normal.set(-ground.gx, 1, ground.gy).normalize();
    this.tilt.setFromUnitVectors(UP, this.normal);
    this.yaw.setFromAxisAngle(UP, heading);
    this.position.set(x, ground.height + LIFT, -y);
    this.scale.set(
      footprint.length * SPREAD * blob.shrink,
      1,
      footprint.width * SPREAD * blob.shrink,
    );
    this.matrix.compose(this.position, this.tilt.multiply(this.yaw), this.scale);
    this.layer.pushMatrix(
      this.matrix,
      this.tint.setScalar(Math.min(1.5, Math.max(0, blob.strength * strength))),
    );
  }

  end(): void {
    this.layer.end();
  }

  private distanceTo(x: number, y: number, z: number): number {
    return this.eye ? Math.hypot(x - this.eye.x, z - this.eye.y, y + this.eye.z) : 0;
  }

  dispose(): void {
    this.layer.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
