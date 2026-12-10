import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DoubleSide,
  GreaterDepth,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NearestFilter,
  OctahedronGeometry,
  PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  type Camera,
  type Material,
  type Texture,
} from "three";
import { DROPOFF_RADIUS } from "@taxiworld/shared";
import { approachAngle } from "../game/angles.ts";
import type { DropoffLabel } from "../game/objective.ts";
import { toScene } from "./coords.ts";
import { GROUND_LAYERS } from "./groundOcclusion.ts";
import {
  breathingMaterial,
  glowStrength,
  columnMaterial,
  swayingMaterial,
  type Clock,
} from "./markerMaterials.ts";
import {
  ATLAS_SIZE,
  beaconColumnGeometry,
  columnFade,
  beaconGlowGeometry,
  beaconSolidGeometry,
  FENCE_CELLS,
  fencePanelCount,
  motionTime,
  FLAG_CELLS,
  pickupGlow,
  pickupGlowCount,
  PLAIN_CELL,
  poseGlow,
  type PickupGlowLayout,
} from "./markerGeometry.ts";

const COMPASS_LIFT = 0.25;
const BUS_RADIUS_OFFSET = 2.4;
const MOUNT_AHEAD = 6.5;
const MOUNT_DROP = 0.9;
const MOUNT_SCALE = 0.42;
const MOUNT_TILT = 0.42;
const ARROW_CLEAR = 2;
const ARROW_FULL = 4;
const TURN_RATE = 9;
const PICKUP_RADIUS = 2.4;
const FROZEN_TIME = 0.37;
export const DISPLAY_FONT = '"Lilita One", "Arial Black", system-ui, sans-serif';

export function canvasTexture(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void,
): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is not available");
  draw(context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function markerAtlas(): Texture {
  const [cols, rows] = ATLAS_SIZE;
  const texture = canvasTexture(cols, rows, (context) => {
    const fill = (col: number, row: number, color: string) => {
      context.fillStyle = color;
      context.fillRect(col, row, 1, 1);
    };
    for (let x = 0; x < FLAG_CELLS.cols; x++) {
      for (let y = 0; y < FLAG_CELLS.rows; y++)
        fill(x, y, (x + y) % 2 === 0 ? "#1b1b1f" : "#ffffff");
    }
    for (let x = 0; x < FENCE_CELLS.cols; x++) {
      for (let y = 0; y < FENCE_CELLS.rows; y++) {
        fill(FENCE_CELLS.col + x, FENCE_CELLS.row + y, (x + y) % 2 === 0 ? "#1b1b1f" : "#ffc21a");
      }
    }
    for (let x = 0; x < FENCE_CELLS.cols; x++) fill(PLAIN_CELL.col + x, PLAIN_CELL.row, "#f4f1ea");
  });
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  return texture;
}

export interface MarkerEffects {
  vfx: number;
  reducedMotion: boolean;
  bloom: boolean;
}

const FULL_EFFECTS: MarkerEffects = { vfx: 1, reducedMotion: false, bloom: true };

const LABEL_WIDTH = 512;
const LABEL_HEIGHT = 160;
const LABEL_TOP_ELEVATION = MathUtils.degToRad(4.5);
const LABEL_MIN_LIFT = 3;
const LABEL_SCREEN_SHARE = 0.065;
const LABEL_MIN_PIXELS = 46;
const LABEL_REACH = 0.8;

type Point3 = [number, number, number];

export interface LabelView {
  viewportHeight: number;
  fov: number;
  far: number;
}

interface LabelPlacement {
  offset: Point3;
  scale: [number, number];
}

function copyPoint(target: Point3, source: Vector3): Point3 {
  target[0] = source.x;
  target[1] = source.y;
  target[2] = source.z;
  return target;
}

export function labelPlacement(eye: Point3, anchor: Point3, view: LabelView): LabelPlacement {
  const share = Math.max(LABEL_SCREEN_SHARE, LABEL_MIN_PIXELS / Math.max(1, view.viewportHeight));
  const halfView = Math.tan(MathUtils.degToRad(view.fov) / 2);
  const elevation = LABEL_TOP_ELEVATION - Math.atan(share * halfView);
  const distance = Math.hypot(eye[0] - anchor[0], eye[2] - anchor[2]);
  const lift = Math.max(LABEL_MIN_LIFT, eye[1] - anchor[1] + distance * Math.tan(elevation));
  const ray: Point3 = [anchor[0] - eye[0], anchor[1] + lift - eye[1], anchor[2] - eye[2]];
  const pull = Math.min(1, (view.far * LABEL_REACH) / Math.hypot(ray[0], ray[1], ray[2]));
  const height = 2 * share * halfView;
  return {
    offset: [
      eye[0] + ray[0] * pull - anchor[0],
      eye[1] + ray[1] * pull - anchor[1],
      eye[2] + ray[2] * pull - anchor[2],
    ],
    scale: [(height * LABEL_WIDTH) / LABEL_HEIGHT, height],
  };
}

function drawArcadeLabel(
  context: CanvasRenderingContext2D,
  kicker: string,
  title: string,
  accent = "#ffc21a",
): void {
  context.translate(256, 80);
  context.transform(1, 0, -0.18, 1, 0, 0);
  context.fillStyle = "rgba(27,18,64,0.92)";
  context.strokeStyle = accent;
  context.lineWidth = 8;
  context.beginPath();
  context.roundRect(-236, -58, 472, 116, 22);
  context.fill();
  context.stroke();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = `40px ${DISPLAY_FONT}`;
  context.fillStyle = accent;
  context.fillText(kicker, 256, 50, 420);
  context.font = `48px ${DISPLAY_FONT}`;
  context.lineWidth = 10;
  context.strokeStyle = "#1b1b1f";
  context.strokeText(title, 256, 102, 440);
  context.fillStyle = "#ffc21a";
  context.fillText(title, 256, 102, 440);
}

export interface GuideArrowOptions {
  busLift?: number;
  groundAt?: (x: number, y: number, fromZ: number) => number;
}

const GUIDE_VERTEX = /* glsl */ `
  uniform float rOffset;
  varying vec2 vLocal;
  void main() {
    vec3 pos = position;
    pos.x += rOffset;
    vLocal = pos.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const GUIDE_SDF = /* glsl */ `
  float r = length(vLocal) - rOffset;
  float rRef = 3.0 + rOffset;
  float s = abs(atan(vLocal.y, vLocal.x)) * rRef;
  float halfArc = 1.48;
  float u = s / halfArc;

  float rOuter = mix(4.35, 3.05, u);
  float rInner = mix(3.15, 2.55, u);
  float dLead = (r - rOuter) * 0.75;
  float dTrail = (rInner - r) * 0.92;
  float dSide = (u - 1.0) * halfArc;
  float sdf = max(max(dLead, dTrail), dSide);

  float aa = max(fwidth(sdf), 0.008);
  float rimWidth = 0.085;
  float outerMask = 1.0 - smoothstep(-aa, aa, sdf);
  float innerMask = 1.0 - smoothstep(-rimWidth - aa, -rimWidth + aa, sdf);

  float radialT = clamp((r - rInner) / max(rOuter - rInner, 0.01), 0.0, 1.0);
  float scanPhase = fract((r - 2.5) * 2.8 - time * 2.6 * motion);
  float holoBar = smoothstep(0.0, 0.25, scanPhase) * (1.0 - smoothstep(0.55, 0.85, scanPhase));
`;

const GUIDE_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform vec3 outline;
  uniform float time;
  uniform float motion;
  uniform float opacity;
  uniform float rOffset;
  varying vec2 vLocal;

  void main() {
    ${GUIDE_SDF}
    float tipLift = smoothstep(0.4, 1.0, radialT) * 0.28 + holoBar * 0.14;
    vec3 core = mix(color, vec3(1.0, 0.98, 0.86), tipLift) * 1.24;

    float halo = exp(-max(sdf, 0.0) * 6.5) * 0.36 * (1.0 - smoothstep(0.28, 0.45, sdf));

    vec3 rgb = mix(mix(color, outline, outerMask), core, innerMask);
    float alpha = max(outerMask * 0.96, halo) * opacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(rgb, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const GUIDE_XRAY_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float time;
  uniform float motion;
  uniform float opacity;
  uniform float rOffset;
  varying vec2 vLocal;

  void main() {
    ${GUIDE_SDF}
    float rim = outerMask * (1.0 - innerMask);
    float fill = innerMask * (0.24 + holoBar * 0.14);
    float alpha = max(rim * 0.46, fill) * opacity;
    if (alpha < 0.01) discard;
    vec3 rgb = mix(color, vec3(1.0, 0.98, 0.86), rim * 0.55 + holoBar * 0.2) * 1.15;
    gl_FragColor = vec4(rgb, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class GuideArrow {
  readonly root = new Group();
  shown: boolean;
  private readonly orbit = new Group();
  private readonly geometry: PlaneGeometry;
  private readonly material: ShaderMaterial;
  private readonly xrayMaterial: ShaderMaterial;
  private readonly xrayMesh: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly chevronCenter = new Vector3();
  private yaw: number | undefined;

  constructor(shown = false, reducedMotion = false) {
    this.shown = shown;
    this.geometry = new PlaneGeometry(3.8, 4.4);
    this.geometry.rotateX(-Math.PI / 2);
    this.geometry.translate(3.65, 0, 0);
    const motion = reducedMotion ? 0 : 1;
    this.material = new ShaderMaterial({
      uniforms: {
        color: { value: new Color("#ffc21a") },
        outline: { value: new Color("#1b1b1f") },
        time: { value: 0 },
        motion: { value: motion },
        opacity: { value: 1 },
        rOffset: { value: 0 },
      },
      vertexShader: GUIDE_VERTEX,
      fragmentShader: GUIDE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.xrayMaterial = new ShaderMaterial({
      uniforms: {
        color: { value: new Color("#ffc21a") },
        time: { value: 0 },
        motion: { value: motion },
        opacity: { value: 1 },
        rOffset: { value: 0 },
      },
      vertexShader: GUIDE_VERTEX,
      fragmentShader: GUIDE_XRAY_FRAGMENT,
      transparent: true,
      depthTest: true,
      depthFunc: GreaterDepth,
      depthWrite: false,
      side: DoubleSide,
    });
    const mesh = new Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    mesh.renderOrder = GROUND_LAYERS.route + 1;
    this.xrayMesh = new Mesh(this.geometry, this.xrayMaterial);
    this.xrayMesh.frustumCulled = false;
    this.xrayMesh.renderOrder = GROUND_LAYERS.route + 2;
    this.orbit.add(mesh, this.xrayMesh);
    this.root.add(this.orbit);
    this.root.visible = false;
  }

  setReducedMotion(reducedMotion: boolean): void {
    const motion = reducedMotion ? 0 : 1;
    this.material.uniforms.motion!.value = motion;
    this.xrayMaterial.uniforms.motion!.value = motion;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.xrayMaterial.dispose();
  }

  update(
    x: number,
    y: number,
    z: number,
    target: number | undefined,
    time: number,
    dt: number,
    viewer: Vector3,
    mountHeading?: number,
    forceShow = false,
    options?: GuideArrowOptions,
  ): void {
    if ((!this.shown && !forceShow) || target === undefined) {
      this.root.visible = false;
      this.yaw = undefined;
      return;
    }
    const yaw = (this.yaw =
      this.yaw === undefined ? target : approachAngle(this.yaw, target, TURN_RATE, dt));

    let fadeDistance: number;
    if (mountHeading === undefined) {
      const rOffset = MathUtils.clamp(options?.busLift ?? 0, 0, 1.35) * BUS_RADIUS_OFFSET;
      this.material.uniforms.rOffset!.value = rOffset;
      this.xrayMaterial.uniforms.rOffset!.value = rOffset;
      this.xrayMesh.visible = true;
      let baseZ = z + COMPASS_LIFT;
      let pitch = 0;
      const groundAt = options?.groundAt;
      if (groundAt) {
        const rIn = 2.9 + rOffset;
        const rOut = 4.2 + rOffset;
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        const probeZ = z + 1.5;
        const hIn = Math.max(z, groundAt(x + cos * rIn, y + sin * rIn, probeZ));
        const hOut = Math.max(z, groundAt(x + cos * rOut, y + sin * rOut, probeZ));
        pitch = MathUtils.clamp(Math.atan2(hOut - hIn, rOut - rIn), -0.35, 0.35);
        baseZ = Math.max(z, (hIn + hOut) * 0.5) + COMPASS_LIFT - Math.sin(pitch) * (3.55 + rOffset);
      }
      toScene(x, y, baseZ, this.root.position);
      this.root.scale.setScalar(1);
      this.root.rotation.set(0, yaw, pitch, "YXZ");
      this.orbit.rotation.set(0, 0, 0);
      const rMid = 3.5 + rOffset;
      this.chevronCenter.set(
        this.root.position.x + Math.cos(yaw) * rMid,
        this.root.position.y + Math.sin(pitch) * rMid,
        this.root.position.z - Math.sin(yaw) * rMid,
      );
      fadeDistance = viewer.distanceTo(this.chevronCenter);
    } else {
      this.material.uniforms.rOffset!.value = 0;
      this.xrayMaterial.uniforms.rOffset!.value = 0;
      this.xrayMesh.visible = false;
      this.root.position.set(
        viewer.x + Math.cos(mountHeading) * MOUNT_AHEAD,
        viewer.y - MOUNT_DROP,
        viewer.z - Math.sin(mountHeading) * MOUNT_AHEAD,
      );
      this.root.scale.setScalar(MOUNT_SCALE);
      this.root.rotation.set(0, mountHeading, MOUNT_TILT, "YXZ");
      this.orbit.rotation.set(0, yaw - mountHeading, 0);
      fadeDistance = viewer.distanceTo(this.root.position);
    }

    const fade = MathUtils.smoothstep(fadeDistance, ARROW_CLEAR, ARROW_FULL);
    this.material.uniforms.time!.value = time;
    this.material.uniforms.opacity!.value = fade;
    this.xrayMaterial.uniforms.time!.value = time;
    this.xrayMaterial.uniforms.opacity!.value = fade;
    this.root.visible = fade > 0;
  }
}

const COLUMN_RENDER_ORDER = GROUND_LAYERS.route + 1;

export type BeaconTheme = "dropoff" | "surge";

export class DestinationBeacon {
  readonly root = new Group();
  private label: Sprite | undefined;
  private drawnLabel: DropoffLabel | undefined;
  private readonly column: Mesh;
  private readonly columnMaterial: MeshBasicMaterial;
  private readonly glowClock: Clock;
  private readonly swayClock: Clock;
  private readonly owned: (Material | Texture | { dispose: () => void })[] = [];
  private readonly viewport = new Vector2();
  private readonly eye = new Vector3();
  private readonly anchor = new Vector3();
  private readonly eyePoint: Point3 = [0, 0, 0];
  private readonly anchorPoint: Point3 = [0, 0, 0];

  constructor(
    private readonly radius = DROPOFF_RADIUS,
    private readonly effects: MarkerEffects = FULL_EFFECTS,
    theme: BeaconTheme = "dropoff",
  ) {
    const glowing = breathingMaterial(glowStrength(effects.bloom));
    const glowGeometry = beaconGlowGeometry(radius);
    this.glowClock = glowing.clock;
    const glow = new Mesh(glowGeometry, glowing.material);

    const columnMat = columnMaterial();
    const columnGeometry = beaconColumnGeometry(radius);
    const column = new Mesh(columnGeometry, columnMat);
    column.renderOrder = COLUMN_RENDER_ORDER;
    this.column = column;
    this.columnMaterial = columnMat;

    const atlas = markerAtlas();
    const swaying = swayingMaterial(atlas);
    this.swayClock = swaying.clock;
    const solidGeometry = beaconSolidGeometry(radius, fencePanelCount(radius, effects.vfx));
    const solid = new Mesh(solidGeometry, swaying.material);
    this.owned.push(
      glowing.material,
      glowGeometry,
      columnMat,
      columnGeometry,
      atlas,
      swaying.material,
      solidGeometry,
    );

    if (theme === "surge") {
      this.root.add(column, glow);
    } else {
      this.root.add(column, glow, solid);
    }
    this.root.visible = false;
  }

  show(x: number, y: number, z: number, label: DropoffLabel): void {
    this.root.visible = true;
    toScene(x, y, z, this.root.position);
    if (!this.label) this.createLabel(label);
    else if (this.drawnLabel?.kicker !== label.kicker || this.drawnLabel.title !== label.title) {
      this.redrawLabel(label);
    }
  }

  hide(): void {
    this.root.visible = false;
  }

  animate(time: number, eye: Vector3): void {
    const fade = columnFade(
      Math.hypot(eye.x - this.root.position.x, eye.z - this.root.position.z),
      this.radius,
    );
    this.columnMaterial.opacity = fade;
    this.column.visible = fade > 0;
    const moving = motionTime(time, this.effects.reducedMotion);
    this.glowClock.value = moving;
    this.swayClock.value = moving;
  }

  dispose(): void {
    this.label?.material.map?.dispose();
    this.label?.material.dispose();
    for (const resource of this.owned) resource.dispose();
  }

  private createLabel(label: DropoffLabel): void {
    const accent = "#ffc21a";
    this.label = new Sprite(
      new SpriteMaterial({
        map: canvasTexture(LABEL_WIDTH, LABEL_HEIGHT, (context) =>
          drawArcadeLabel(context, label.kicker, label.title, accent),
        ),
        depthTest: false,
        depthWrite: false,
        fog: false,
      }),
    );
    this.label.renderOrder = 10;
    this.label.material.sizeAttenuation = false;
    this.label.frustumCulled = false;
    this.label.onBeforeRender = (renderer, _scene, camera) => this.placeLabel(renderer, camera);
    this.root.add(this.label);
    this.drawnLabel = label;
  }

  private placeLabel(renderer: { getSize: (target: Vector2) => Vector2 }, camera: Camera): void {
    const label = this.label;
    if (!label || !(camera instanceof PerspectiveCamera)) return;
    const anchor = this.root.getWorldPosition(this.anchor);
    const eye = camera.getWorldPosition(this.eye);
    const { offset, scale } = labelPlacement(
      copyPoint(this.eyePoint, eye),
      copyPoint(this.anchorPoint, anchor),
      { viewportHeight: renderer.getSize(this.viewport).y, fov: camera.fov, far: camera.far },
    );
    label.position.fromArray(offset);
    label.scale.set(scale[0], scale[1], 1);
    label.updateMatrixWorld();
  }

  private redrawLabel(label: DropoffLabel): void {
    const texture = this.label?.material.map;
    if (!texture) return;
    const canvas = texture.image as HTMLCanvasElement;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D is not available");
    context.clearRect(0, 0, LABEL_WIDTH, LABEL_HEIGHT);
    drawArcadeLabel(context, label.kicker, label.title, "#ffc21a");
    texture.needsUpdate = true;
    this.drawnLabel = label;
  }
}

export class ChaosOrbBeacon {
  readonly root = new Group();
  private label: Sprite | undefined;
  private drawnKicker = "";
  private drawnTitle = "";
  private drawnAccent = "";
  private readonly column: Mesh;
  private readonly columnMaterial: MeshBasicMaterial;
  private readonly orb: Mesh;
  private readonly orbMaterial: MeshStandardMaterial;
  private readonly glowClock: Clock;
  private readonly owned: (Material | Texture | { dispose: () => void })[] = [];
  private readonly viewport = new Vector2();
  private readonly eye = new Vector3();
  private readonly anchor = new Vector3();
  private readonly eyePoint: Point3 = [0, 0, 0];
  private readonly anchorPoint: Point3 = [0, 0, 0];

  constructor(
    private readonly radius = 7,
    private readonly effects: MarkerEffects = FULL_EFFECTS,
  ) {
    const glowing = breathingMaterial(glowStrength(effects.bloom));
    const glowGeometry = beaconGlowGeometry(radius);
    this.glowClock = glowing.clock;
    const glow = new Mesh(glowGeometry, glowing.material);

    const columnMat = columnMaterial();
    const columnGeometry = beaconColumnGeometry(radius);
    const column = new Mesh(columnGeometry, columnMat);
    column.renderOrder = COLUMN_RENDER_ORDER;
    this.column = column;
    this.columnMaterial = columnMat;

    const orbGeometry = new OctahedronGeometry(1.5, 1);
    const orbMaterial = new MeshStandardMaterial({
      color: "#ec4899",
      emissive: "#ec4899",
      emissiveIntensity: 1.1,
      roughness: 0.2,
      metalness: 0.1,
      transparent: true,
      opacity: 0.95,
    });
    const orb = new Mesh(orbGeometry, orbMaterial);
    orb.position.y = 3.2;
    this.orb = orb;
    this.orbMaterial = orbMaterial;

    this.owned.push(
      glowing.material,
      glowGeometry,
      columnMat,
      columnGeometry,
      orbGeometry,
      orbMaterial,
    );
    this.root.add(column, glow, orb);
    this.root.visible = false;
  }

  show(x: number, y: number, z: number, color: string, live: boolean, label: DropoffLabel): void {
    this.root.visible = true;
    toScene(x, y, z, this.root.position);
    this.columnMaterial.color.set(color);
    this.orbMaterial.color.set(color);
    this.orbMaterial.emissive.set(color);
    this.orbMaterial.opacity = live ? 0.96 : 0.45;
    this.orb.scale.setScalar(live ? 1.1 : 0.72);
    if (!this.label) {
      this.createLabel(label, color);
    } else if (
      this.drawnKicker !== label.kicker ||
      this.drawnTitle !== label.title ||
      this.drawnAccent !== color
    ) {
      this.redrawLabel(label, color);
    }
  }

  hide(): void {
    this.root.visible = false;
  }

  animate(time: number, eye: Vector3): void {
    const fade = columnFade(
      Math.hypot(eye.x - this.root.position.x, eye.z - this.root.position.z),
      this.radius,
    );
    this.columnMaterial.opacity = fade;
    this.column.visible = fade > 0;
    const moving = motionTime(time, this.effects.reducedMotion);
    this.glowClock.value = moving;
    if (!this.effects.reducedMotion) {
      this.orb.position.y = 3.2 + Math.sin(time * 3.2) * 0.45;
      this.orb.rotation.y = time * 1.8;
    }
  }

  dispose(): void {
    this.label?.material.map?.dispose();
    this.label?.material.dispose();
    for (const resource of this.owned) resource.dispose();
  }

  private createLabel(label: DropoffLabel, accent: string): void {
    this.label = new Sprite(
      new SpriteMaterial({
        map: canvasTexture(LABEL_WIDTH, LABEL_HEIGHT, (context) =>
          drawArcadeLabel(context, label.kicker, label.title, accent),
        ),
        depthTest: false,
        depthWrite: false,
        fog: false,
      }),
    );
    this.label.renderOrder = 10;
    this.label.material.sizeAttenuation = false;
    this.label.frustumCulled = false;
    this.label.onBeforeRender = (renderer, _scene, camera) => this.placeLabel(renderer, camera);
    this.root.add(this.label);
    this.drawnKicker = label.kicker;
    this.drawnTitle = label.title;
    this.drawnAccent = accent;
  }

  private placeLabel(renderer: { getSize: (target: Vector2) => Vector2 }, camera: Camera): void {
    const label = this.label;
    if (!label || !(camera instanceof PerspectiveCamera)) return;
    const anchor = this.root.getWorldPosition(this.anchor);
    const eye = camera.getWorldPosition(this.eye);
    const { offset, scale } = labelPlacement(
      copyPoint(this.eyePoint, eye),
      copyPoint(this.anchorPoint, anchor),
      { viewportHeight: renderer.getSize(this.viewport).y, fov: camera.fov, far: camera.far },
    );
    label.position.fromArray(offset);
    label.scale.set(scale[0], scale[1], 1);
    label.updateMatrixWorld();
  }

  private redrawLabel(label: DropoffLabel, accent: string): void {
    const texture = this.label?.material.map;
    if (!texture) return;
    const canvas = texture.image as HTMLCanvasElement;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D is not available");
    context.clearRect(0, 0, LABEL_WIDTH, LABEL_HEIGHT);
    drawArcadeLabel(context, label.kicker, label.title, accent);
    texture.needsUpdate = true;
    this.drawnKicker = label.kicker;
    this.drawnTitle = label.title;
    this.drawnAccent = accent;
  }
}

export class PickupRing {
  readonly root = new Group();
  private readonly glow: Mesh;
  private readonly positions: Float32Array;
  private readonly layout: PickupGlowLayout;
  private readonly resources: { dispose: () => void }[];

  constructor(
    private readonly radius = PICKUP_RADIUS,
    private readonly effects: MarkerEffects = FULL_EFFECTS,
  ) {
    const material = new MeshBasicMaterial({
      color: new Color().setScalar(glowStrength(effects.bloom)),
      vertexColors: true,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    });
    material.forceSinglePass = true;
    const { geometry, layout } = pickupGlow(radius, pickupGlowCount(effects.vfx));
    this.layout = layout;
    this.positions = geometry.getAttribute("position").array as Float32Array;
    this.glow = new Mesh(geometry, material);
    this.glow.frustumCulled = false;
    this.resources = [material, geometry];
    this.root.add(this.glow);
    this.root.visible = false;
  }

  show(x: number, y: number, z: number, time: number): void {
    this.root.visible = true;
    toScene(x, y, z, this.root.position);
    const still = this.effects.reducedMotion;
    const pulse = still ? 1 : 1 + Math.sin(time * 5) * 0.08;
    this.glow.scale.set(pulse, 1, pulse);
    poseGlow(this.positions, this.layout, this.radius, still ? FROZEN_TIME : time);
    this.glow.geometry.getAttribute("position").needsUpdate = true;
  }

  hide(): void {
    this.root.visible = false;
  }

  dispose(): void {
    for (const resource of this.resources) resource.dispose();
  }
}
