import type { Ground } from "@taxiworld/shared";
import { canvasTexture } from "./models/parts.ts";
import type { DrawnGround } from "./roadSink.ts";
import {
  AdditiveBlending,
  Box3,
  type BufferAttribute,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Vector3,
  type Material,
  type Object3D,
  type Texture,
} from "three";

export type LampKind = "head" | "tail";

export interface CarLamp {
  kind: LampKind;
  at: Vector3;
}

interface HaloStyle {
  color: Color;
  size: number;
  strength: number;
}

const LAMP_MATERIALS: Record<LampKind, string> = { head: "light_head", tail: "light_brake" };
const FACING: Record<LampKind, 1 | -1> = { head: 1, tail: -1 };
const LAMP_OUTSET = 0.05;
const LAMP_INSET = 0.15;
const STYLES: Record<LampKind, HaloStyle> = {
  head: { color: new Color("#fff1c4"), size: 0.85, strength: 0.38 },
  tail: { color: new Color("#ff2a2a"), size: 0.45, strength: 0.22 },
};
const BRAKING = { strength: 0.6, grow: 1.15 };
const CONES: Record<LampKind, { length: number; width: number; strength: number }> = {
  head: { length: 8, width: 2.4, strength: 0.18 },
  tail: { length: 3, width: 1.2, strength: 0.035 },
};
const BRAKING_CONE = { strength: 0.22, grow: 1.3 };
const REVERSE_CONE = { strength: 0.22, grow: 1.15, color: new Color("#f5f9ff") };
const CONE_LIFT = 0.06;
const CONE_LIFT_START = 0.25;
const CONE_FADE_HEIGHT = 2.5;
const CONE_MAX_DROP = 2.5;
const FADE = { edgeOn: 0.05, full: 0.65, near: 100, far: 120 };
const DISPLAY_SPACE_STRENGTH = 0.35;
const INITIAL_CAPACITY = 64;
const UP = new Vector3(0, 1, 0);

export function carLamps(model: Object3D): CarLamp[] {
  model.updateMatrixWorld(true);
  const toModel = model.matrixWorld.clone().invert();
  const local = new Matrix4();
  return (["head", "tail"] as const).flatMap((kind) => {
    let bounds: Box3 | undefined;
    model.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const materials: Material[] = [object.material].flat();
      if (!materials.some((material) => material.name === LAMP_MATERIALS[kind])) return;
      object.geometry.computeBoundingBox();
      local.multiplyMatrices(toModel, object.matrixWorld);
      const box = object.geometry.boundingBox!.clone().applyMatrix4(local);
      bounds = (bounds ?? new Box3()).union(box);
    });
    if (!bounds) return [];
    const x = kind === "head" ? bounds.max.x + LAMP_OUTSET : bounds.min.x - LAMP_OUTSET;
    const y = (bounds.min.y + bounds.max.y) / 2;
    return [bounds.min.z + LAMP_INSET, bounds.max.z - LAMP_INSET].map((z) => ({
      kind,
      at: new Vector3(x, y, z),
    }));
  });
}

let haloMap: Texture | undefined;

function haloTexture(): Texture {
  haloMap ??= canvasTexture(64, (context) => {
    const glow = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, "rgba(255,255,255,1)");
    glow.addColorStop(0.2, "rgba(255,255,255,0.75)");
    glow.addColorStop(0.5, "rgba(255,255,255,0.18)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, 64, 64);
  });
  return haloMap;
}

function haloMaterial(): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    map: typeof document === "undefined" ? null : haloTexture(),
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    fog: false,
  });
  material.customProgramCacheKey = () => "lamp-halo";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <project_vertex>",
      `vec3 lampCentre = instanceMatrix[ 3 ].xyz;
      vec3 lampAxis = instanceMatrix[ 0 ].xyz;
      float lampSize = length( lampAxis );
      vec3 lampToEye = cameraPosition - ( modelMatrix * vec4( lampCentre, 1.0 ) ).xyz;
      float lampDistance = length( lampToEye );
      float lampFacing = dot( lampAxis / lampSize, lampToEye / lampDistance );
      vColor.rgb *= clamp( ( lampFacing - ${FADE.edgeOn.toFixed(2)} ) / ${(FADE.full - FADE.edgeOn).toFixed(2)}, 0.0, 1.0 )
        * ( 1.0 - smoothstep( ${FADE.near.toFixed(1)}, ${FADE.far.toFixed(1)}, lampDistance ) );
      vec4 mvPosition = modelViewMatrix * vec4( lampCentre, 1.0 );
      mvPosition.xy += position.xy * lampSize;
      gl_Position = projectionMatrix * mvPosition;`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      #ifdef TONE_MAPPING
      diffuseColor.rgb *= ${DISPLAY_SPACE_STRENGTH.toFixed(2)};
      #endif`,
    );
  };
  return material;
}

function coneMaterial(): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  material.customProgramCacheKey = () => "lamp-cone-floor";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
      varying vec2 vConePos;`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
      vConePos = position.xy;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
      varying vec2 vConePos;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
      {
        float coneDist = clamp(vConePos.y + 0.5, 0.0, 1.0);
        float coneHalfWidth = mix(0.05, 0.5, coneDist * (2.0 - coneDist));
        float coneEdgeFade = 1.0 - smoothstep(coneHalfWidth * 0.45, coneHalfWidth, abs(vConePos.x));
        float coneStreak = pow(coneEdgeFade, 1.8) + 0.55 * pow(coneEdgeFade, 5.0);
        float coneAxialFade = (1.0 - smoothstep(0.0, 1.0, coneDist)) * smoothstep(0.0, 0.12, coneDist);
        diffuseColor.rgb *= coneStreak * coneAxialFade * 0.55;
      }
      #ifdef TONE_MAPPING
      diffuseColor.rgb *= ${DISPLAY_SPACE_STRENGTH.toFixed(2)};
      #endif`,
      );
  };
  return material;
}

export class LampHalos {
  private mesh: InstancedMesh;
  private cones: InstancedMesh;
  private count = 0;
  private coneCount = 0;
  private readonly geometry = new PlaneGeometry(1, 1);
  private readonly material = haloMaterial();
  private readonly coneMaterial = coneMaterial();
  private readonly coneDir = new Vector3();
  private readonly coneSide = new Vector3();
  private readonly coneForward = new Vector3();
  private readonly coneNormal = new Vector3();
  private readonly coneCentre = new Vector3();
  private readonly groundScratch: Ground = { height: 0, gx: 0, gy: 0, onDeck: false };
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly axis = new Vector3();
  private readonly side = new Vector3();
  private readonly scale = new Vector3();
  private readonly color = new Color();
  private eye: Vector3 | undefined;
  private moodScale = 1;

  constructor(
    private readonly parent: Object3D,
    private readonly ground?: Pick<DrawnGround, "at">,
  ) {
    this.mesh = this.create(INITIAL_CAPACITY);
    this.mesh.visible = true;
    this.cones = this.createCones(INITIAL_CAPACITY);
  }

  setMoodScale(scale: number): void {
    this.moodScale = Math.max(0.1, scale);
  }

  begin(eye?: Vector3): void {
    this.count = 0;
    this.coneCount = 0;
    this.eye = eye;
  }

  push(body: Matrix4, lamps: readonly CarLamp[], braking = false, reversing = false): void {
    for (const lamp of lamps) {
      const style = STYLES[lamp.kind];
      const braked = braking && lamp.kind === "tail";
      const size = style.size * (braked ? BRAKING.grow : 1);
      const strength = (braked ? BRAKING.strength : style.strength) * this.moodScale;
      this.position.copy(lamp.at).applyMatrix4(body);
      if (this.eye && this.position.distanceToSquared(this.eye) > FADE.far * FADE.far) continue;
      this.axis.set(FACING[lamp.kind], 0, 0).transformDirection(body);
      this.side.crossVectors(this.axis, UP).normalize();
      this.matrix
        .makeBasis(this.axis, UP, this.side)
        .scale(this.scale.setScalar(size))
        .setPosition(this.position);
      if (this.count >= this.mesh.instanceMatrix.count) this.grow();
      this.mesh.setMatrixAt(this.count, this.matrix);
      this.mesh.setColorAt(this.count, this.color.copy(style.color).multiplyScalar(strength));
      this.pushCone(body, lamp.kind, braked, reversing);
      this.count++;
    }
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    this.upload(this.mesh.instanceMatrix, 16, this.count);
    if (this.mesh.instanceColor) this.upload(this.mesh.instanceColor, 3, this.count);
    this.cones.count = this.coneCount;
    this.cones.visible = this.coneCount > 0;
    this.upload(this.cones.instanceMatrix, 16, this.coneCount);
    if (this.cones.instanceColor) this.upload(this.cones.instanceColor, 3, this.coneCount);
  }

  dispose(): void {
    this.parent.remove(this.mesh);
    this.mesh.dispose();
    this.parent.remove(this.cones);
    this.cones.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.coneMaterial.dispose();
  }

  private pushCone(body: Matrix4, kind: LampKind, braked: boolean, reversing: boolean): void {
    const style = CONES[kind];
    const reverseCone = reversing && kind === "tail";
    const extra = Math.max(0, this.moodScale - 1);
    const length =
      style.length *
      (kind === "head" ? 1 + extra * 0.42 : 1 + extra * 0.25) *
      (braked ? BRAKING_CONE.grow : 1) *
      (reverseCone ? REVERSE_CONE.grow : 1);
    const width = style.width * (kind === "head" ? 1 + extra * 0.14 : 1 + extra * 0.1);
    let strength =
      (reverseCone ? REVERSE_CONE.strength : braked ? BRAKING_CONE.strength : style.strength) *
      this.moodScale;
    const coneColor = reverseCone ? REVERSE_CONE.color : STYLES[kind].color;
    this.coneDir.copy(this.axis).setY(0);
    if (this.coneDir.lengthSq() < 1e-6) return;
    this.coneDir.normalize();
    this.coneCentre.set(
      this.position.x + (this.coneDir.x * length) / 2,
      body.elements[13]! + CONE_LIFT,
      this.position.z + (this.coneDir.z * length) / 2,
    );
    if (this.ground) {
      const carY = body.elements[13]!;
      const carGround = this.ground.at(
        body.elements[12]!,
        -body.elements[14]!,
        carY + 0.5,
        this.groundScratch,
      );
      const carGroundHeight = carGround.height;
      const carLift = Math.max(0, carY - carGroundHeight);
      if (carLift >= CONE_FADE_HEIGHT) return;
      const floor = this.ground.at(
        this.coneCentre.x,
        -this.coneCentre.z,
        carY + 0.5,
        this.groundScratch,
      );
      if (carGroundHeight - floor.height > CONE_MAX_DROP) return;
      const t = Math.min(
        1,
        Math.max(0, (carLift - CONE_LIFT_START) / (CONE_FADE_HEIGHT - CONE_LIFT_START)),
      );
      strength *= (1 - t) * (1 - t);
      this.coneCentre.y = floor.height + CONE_LIFT;
      this.coneNormal.set(-floor.gx, 1, floor.gy).normalize();
      this.coneSide.crossVectors(this.coneDir, this.coneNormal).normalize();
      this.coneForward.crossVectors(this.coneNormal, this.coneSide).normalize();
      this.matrix.makeBasis(
        this.coneSide.multiplyScalar(width),
        this.coneForward.multiplyScalar(length),
        this.coneNormal,
      );
    } else {
      this.coneSide.crossVectors(this.coneDir, UP).normalize();
      this.matrix.makeBasis(
        this.coneSide.multiplyScalar(width),
        this.coneDir.multiplyScalar(length),
        UP,
      );
    }
    this.matrix.setPosition(this.coneCentre);
    this.cones.setMatrixAt(this.coneCount, this.matrix);
    this.cones.setColorAt(this.coneCount, this.color.copy(coneColor).multiplyScalar(strength));
    this.coneCount++;
  }

  private upload(attribute: BufferAttribute, itemSize: number, count: number): void {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, count * itemSize);
    attribute.needsUpdate = true;
  }

  private create(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.geometry, this.material, capacity);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.setColorAt(0, this.color.set("#000000"));
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    mesh.count = 0;
    mesh.visible = false;
    this.parent.add(mesh);
    return mesh;
  }

  private createCones(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.geometry, this.coneMaterial, capacity);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.setColorAt(0, this.color.set("#000000"));
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.count = 0;
    mesh.visible = false;
    this.parent.add(mesh);
    return mesh;
  }

  private grow(): void {
    const previous = this.mesh;
    const next = this.create(previous.instanceMatrix.count * 2);
    for (let i = 0; i < this.count; i++) {
      previous.getMatrixAt(i, this.matrix);
      next.setMatrixAt(i, this.matrix);
      previous.getColorAt(i, this.color);
      next.setColorAt(i, this.color);
    }
    this.parent.remove(previous);
    previous.dispose();
    this.mesh = next;
    const previousCones = this.cones;
    const nextCones = this.createCones(previousCones.instanceMatrix.count * 2);
    for (let i = 0; i < this.coneCount; i++) {
      previousCones.getMatrixAt(i, this.matrix);
      nextCones.setMatrixAt(i, this.matrix);
      previousCones.getColorAt(i, this.color);
      nextCones.setColorAt(i, this.color);
    }
    this.parent.remove(previousCones);
    previousCones.dispose();
    this.cones = nextCones;
  }
}
