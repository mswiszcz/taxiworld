import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DoubleSide,
  ExtrudeGeometry,
  FrontSide,
  GreaterDepth,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NearestFilter,
  OctahedronGeometry,
  PerspectiveCamera,
  Quaternion,
  Shape,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  type Camera,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import {
  CHAOS_ORBS,
  DROPOFF_RADIUS,
  PICKUP_VISUAL_RADIUS,
  type ChaosOrbKind,
} from "@taxiworld/shared";
import { REFLECTION, reflectSky } from "./models/parts.ts";
import { withHeroRim, withStylizedWrap } from "./stylizedLighting.ts";
import { bakedAo, withVertexAo } from "./vertexAo.ts";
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
  COLUMN_RGB,
  GOLD_COLUMN_RGB,
  GOLD_RING_TINT,
  PICKUP_CYAN,
  PICKUP_GREEN,
  RING_TINT,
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

const COMPASS_LIFT = 0.34;
const ORBIT_RADIUS = 3.55;
const ARROW_SCALE_XZ = 0.55;
const ARROW_SCALE_Y = 0.42;
const BUS_RADIUS_OFFSET = 2.4;
const MOUNT_AHEAD = 6.5;
const MOUNT_DROP = 0.9;
const MOUNT_SCALE = 0.42;
const MOUNT_TILT = 0.42;
const ARROW_CLEAR = 2;
const ARROW_FULL = 4;
const TURN_RATE = 9;
const GUIDE_GREEN = { color: "#3be37a", emissive: "#13a64a" } as const;
const GUIDE_YELLOW = { color: "#ffc21a", emissive: "#e39a00" } as const;
const BEACON_GREEN_ACCENT = "#3be37a";
const BEACON_YELLOW_ACCENT = "#ffc21a";
const PICKUP_RING_RADIUS = PICKUP_VISUAL_RADIUS;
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

const XRAY_OPACITY = 0.38;

function drawArcadeLabel(
  context: CanvasRenderingContext2D,
  kicker: string,
  title: string,
  accent = BEACON_GREEN_ACCENT,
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

export class GuideArrow {
  readonly root = new Group();
  shown: boolean;
  private readonly orbit = new Group();
  private readonly arrowGroup = new Group();
  private readonly body: ExtrudeGeometry;
  private readonly material = new MeshStandardMaterial({
    color: GUIDE_GREEN.color,
    emissive: GUIDE_GREEN.emissive,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.05,
    transparent: true,
    fog: false,
  });
  private readonly rim = new MeshStandardMaterial({
    color: "#1b1b1f",
    roughness: 0.6,
    transparent: true,
    fog: false,
  });
  private readonly xrayMaterial = new MeshBasicMaterial({
    color: GUIDE_GREEN.color,
    transparent: true,
    opacity: XRAY_OPACITY,
    depthTest: true,
    depthFunc: GreaterDepth,
    depthWrite: false,
    side: FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    fog: false,
  });
  private readonly xrayMesh: Mesh<ExtrudeGeometry, MeshBasicMaterial>;
  private readonly chevronCenter = new Vector3();
  private reducedMotion: boolean;
  private yaw: number | undefined;

  constructor(shown = false, reducedMotion = false, colorblind = false) {
    this.shown = shown;
    this.reducedMotion = reducedMotion;
    this.applyPalette(colorblind);
    const outline = new Shape();
    outline.moveTo(1.6, 0);
    outline.lineTo(0, 1.15);
    outline.lineTo(0, 0.48);
    outline.lineTo(-1.35, 0.48);
    outline.lineTo(-1.35, -0.48);
    outline.lineTo(0, -0.48);
    outline.lineTo(0, -1.15);
    outline.closePath();
    this.body = new ExtrudeGeometry(outline, {
      depth: 0.3,
      bevelEnabled: true,
      bevelSize: 0.12,
      bevelThickness: 0.12,
      bevelSegments: 2,
    });
    this.body.translate(0, 0, -0.15);
    this.body.rotateX(-Math.PI / 2);

    const back = new Mesh(this.body, this.rim);
    back.scale.set(1.08, 0.6, 1.1);
    back.position.set(-0.04, -0.1, 0);
    back.renderOrder = GROUND_LAYERS.route + 1;

    const arrow = new Mesh(this.body, this.material);
    arrow.renderOrder = GROUND_LAYERS.route + 1;

    this.xrayMesh = new Mesh(this.body, this.xrayMaterial);
    this.xrayMesh.renderOrder = GROUND_LAYERS.route + 2;

    this.arrowGroup.add(back, arrow, this.xrayMesh);
    this.arrowGroup.scale.set(ARROW_SCALE_XZ, ARROW_SCALE_Y, ARROW_SCALE_XZ);
    this.arrowGroup.position.set(ORBIT_RADIUS, 0, 0);
    this.orbit.add(this.arrowGroup);
    this.root.add(this.orbit);
    this.root.visible = false;
  }

  setReducedMotion(reducedMotion: boolean): void {
    this.reducedMotion = reducedMotion;
  }

  setColorblind(colorblind: boolean): void {
    this.applyPalette(colorblind);
  }

  private applyPalette(colorblind: boolean): void {
    const palette = colorblind ? GUIDE_YELLOW : GUIDE_GREEN;
    this.material.color.set(palette.color);
    this.material.emissive.set(palette.emissive);
    this.xrayMaterial.color.set(palette.color);
  }

  dispose(): void {
    this.body.dispose();
    this.material.dispose();
    this.rim.dispose();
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
    const pulse = this.reducedMotion ? 1 : 1 + Math.sin(time * 5) * 0.035;
    this.arrowGroup.scale.set(ARROW_SCALE_XZ * pulse, ARROW_SCALE_Y, ARROW_SCALE_XZ * pulse);

    let fadeDistance: number;
    if (mountHeading === undefined) {
      const rOffset = MathUtils.clamp(options?.busLift ?? 0, 0, 1.35) * BUS_RADIUS_OFFSET;
      const orbitRadius = ORBIT_RADIUS + rOffset;
      this.arrowGroup.position.x = orbitRadius;
      this.xrayMesh.visible = true;
      let baseZ = z + COMPASS_LIFT;
      let pitch = 0;
      const groundAt = options?.groundAt;
      if (groundAt) {
        const rIn = orbitRadius - 0.75;
        const rOut = orbitRadius + 0.85;
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        const probeZ = z + 1.5;
        const hIn = Math.max(z, groundAt(x + cos * rIn, y + sin * rIn, probeZ));
        const hOut = Math.max(z, groundAt(x + cos * rOut, y + sin * rOut, probeZ));
        pitch = MathUtils.clamp(Math.atan2(hOut - hIn, rOut - rIn), -0.35, 0.35);
        baseZ = Math.max(z, (hIn + hOut) * 0.5) + COMPASS_LIFT - Math.sin(pitch) * orbitRadius;
      }
      toScene(x, y, baseZ, this.root.position);
      this.root.scale.setScalar(1);
      this.root.rotation.set(0, yaw, pitch, "YXZ");
      this.orbit.rotation.set(0, 0, 0);
      this.chevronCenter.set(
        this.root.position.x + Math.cos(yaw) * orbitRadius,
        this.root.position.y + Math.sin(pitch) * orbitRadius,
        this.root.position.z - Math.sin(yaw) * orbitRadius,
      );
      fadeDistance = viewer.distanceTo(this.chevronCenter);
    } else {
      this.arrowGroup.position.x = ORBIT_RADIUS;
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
    this.material.opacity = fade;
    this.rim.opacity = fade;
    this.xrayMaterial.opacity = fade * XRAY_OPACITY;
    this.root.visible = fade > 0;
  }
}

const COLUMN_RENDER_ORDER = GROUND_LAYERS.route + 1;

export type BeaconTheme = "dropoff" | "event";

export class DestinationBeacon {
  readonly root = new Group();
  private label: Sprite | undefined;
  private drawnLabel: DropoffLabel | undefined;
  private readonly glow: Mesh;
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
    private readonly theme: BeaconTheme = "dropoff",
    private colorblind = false,
  ) {
    const glowing = breathingMaterial(glowStrength(effects.bloom));
    const glowGeometry = beaconGlowGeometry(radius, this.usesGold() ? GOLD_RING_TINT : RING_TINT);
    this.glowClock = glowing.clock;
    const glow = (this.glow = new Mesh(glowGeometry, glowing.material));

    const columnMat = columnMaterial();
    const columnGeometry = beaconColumnGeometry(
      radius,
      this.usesGold() ? GOLD_COLUMN_RGB : COLUMN_RGB,
    );
    const column = new Mesh(columnGeometry, columnMat);
    column.renderOrder = COLUMN_RENDER_ORDER;
    this.column = column;
    this.columnMaterial = columnMat;

    const atlas = markerAtlas();
    const swaying = swayingMaterial(atlas);
    this.swayClock = swaying.clock;
    const solidGeometry = beaconSolidGeometry(radius, fencePanelCount(radius, effects.vfx));
    const solid = new Mesh(solidGeometry, swaying.material);
    this.owned.push(glowing.material, columnMat, atlas, swaying.material, solidGeometry);

    if (theme === "event") {
      this.root.add(column, glow);
    } else {
      this.root.add(column, glow, solid);
    }
    this.root.visible = false;
  }

  private usesGold(): boolean {
    return this.theme === "event" || this.colorblind;
  }

  setColorblind(colorblind: boolean): void {
    if (this.colorblind === colorblind) return;
    this.colorblind = colorblind;
    if (this.theme === "event") return;
    this.column.geometry.dispose();
    this.column.geometry = beaconColumnGeometry(
      this.radius,
      this.usesGold() ? GOLD_COLUMN_RGB : COLUMN_RGB,
    );
    this.glow.geometry.dispose();
    this.glow.geometry = beaconGlowGeometry(
      this.radius,
      this.usesGold() ? GOLD_RING_TINT : RING_TINT,
    );
    if (this.drawnLabel) this.redrawLabel(this.drawnLabel);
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
    this.glow.geometry.dispose();
    this.column.geometry.dispose();
    for (const resource of this.owned) resource.dispose();
  }

  private labelAccent(): string {
    return this.usesGold() ? BEACON_YELLOW_ACCENT : BEACON_GREEN_ACCENT;
  }

  private createLabel(label: DropoffLabel): void {
    const accent = this.labelAccent();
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
    drawArcadeLabel(context, label.kicker, label.title, this.labelAccent());
    texture.needsUpdate = true;
    this.drawnLabel = label;
  }
}

const ORB_BASE_HEIGHT = 3.2;
const AIRBORNE_GLOW_LIFT = 1.2;
const HALO_SPIN_AXIS = new Vector3(0, 1, 0);
const HALO_SPIN_QUAT = new Quaternion();

interface MountedOrbMaterial {
  material: MeshBasicMaterial | MeshStandardMaterial;
  glow: boolean;
}

interface MountedOrbHalo {
  object: Object3D;
  baseQuaternion: Quaternion;
}

interface MountedOrbModel {
  root: Object3D;
  materials: MountedOrbMaterial[];
  halos: MountedOrbHalo[];
}

export interface ChaosOrbShowOptions {
  kind?: ChaosOrbKind;
  airborne?: boolean;
}

function hydrateOrbModel(source: Object3D, owned: { dispose: () => void }[]): MountedOrbModel {
  const root = source.clone(true);
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.set(1, 1, 1);

  const materials: MountedOrbMaterial[] = [];
  const halos: MountedOrbHalo[] = [];
  const clonedMaterials = new Map<Material, MeshBasicMaterial | MeshStandardMaterial>();

  const convertMaterial = (raw: Material): MeshBasicMaterial | MeshStandardMaterial => {
    const existing = clonedMaterials.get(raw);
    if (existing) return existing;

    let converted: MeshBasicMaterial | MeshStandardMaterial;
    const isGlow = raw.name.startsWith("glow_") && raw instanceof MeshStandardMaterial;
    if (isGlow) {
      converted = new MeshBasicMaterial({
        color: raw.color.clone().multiplyScalar(1.55),
        transparent: true,
        opacity: 1,
      });
    } else if (raw instanceof MeshStandardMaterial) {
      const next = raw.clone();
      withVertexAo(withHeroRim(withStylizedWrap(next)));
      reflectSky(next, next.metalness > 0.5 ? REFLECTION.chrome : REFLECTION.baked);
      converted = next;
    } else {
      converted = new MeshStandardMaterial({ color: "#ec4899", roughness: 0.45 });
    }

    clonedMaterials.set(raw, converted);
    owned.push(converted);
    materials.push({ material: converted, glow: isGlow });
    return converted;
  };

  root.traverse((child) => {
    if (child !== root && child.name.startsWith("halo")) {
      halos.push({ object: child, baseQuaternion: child.quaternion.clone() });
    }
    if (!(child instanceof Mesh)) return;
    const geometry = child.geometry.clone();
    geometry.setAttribute("ao", bakedAo(geometry));
    child.geometry = geometry;
    owned.push(geometry);

    if (Array.isArray(child.material)) {
      child.material = child.material.map(convertMaterial);
    } else if (child.material) {
      child.material = convertMaterial(child.material);
    }
  });

  return { root, materials, halos };
}

export class ChaosOrbBeacon {
  readonly root = new Group();
  private label: Sprite | undefined;
  private drawnKicker = "";
  private drawnTitle = "";
  private drawnAccent = "";
  private readonly column: Mesh;
  private readonly columnMaterial: MeshBasicMaterial;
  private readonly glow: Mesh;
  private readonly orbHolder = new Group();
  private readonly orb: Mesh;
  private readonly orbMaterial: MeshStandardMaterial;
  private readonly glowClock: Clock;
  private readonly owned: (Material | Texture | { dispose: () => void })[] = [];
  private readonly modelOwned: { dispose: () => void }[] = [];
  private readonly orbModels = new Map<ChaosOrbKind, MountedOrbModel>();
  private activeModel: MountedOrbModel | undefined;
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
    this.glow = glow;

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
    this.orb = orb;
    this.orbMaterial = orbMaterial;
    this.orbHolder.position.y = ORB_BASE_HEIGHT;
    this.orbHolder.add(orb);

    this.owned.push(
      glowing.material,
      glowGeometry,
      columnMat,
      columnGeometry,
      orbGeometry,
      orbMaterial,
    );
    this.root.add(column, glow, this.orbHolder);
    this.root.visible = false;
  }

  setModels(scene: Object3D): void {
    this.clearModels();
    for (const kind of Object.keys(CHAOS_ORBS) as ChaosOrbKind[]) {
      const source = scene.getObjectByName(`orb_${kind}`);
      if (!source) continue;
      const mounted = hydrateOrbModel(source, this.modelOwned);
      mounted.root.visible = false;
      this.orbHolder.add(mounted.root);
      this.orbModels.set(kind, mounted);
    }
  }

  private clearModels(): void {
    for (const mounted of this.orbModels.values()) {
      this.orbHolder.remove(mounted.root);
    }
    this.orbModels.clear();
    this.activeModel = undefined;
    for (const resource of this.modelOwned) resource.dispose();
    this.modelOwned.length = 0;
  }

  show(
    x: number,
    y: number,
    z: number,
    color: string,
    live: boolean,
    label: DropoffLabel,
    options?: ChaosOrbShowOptions,
  ): void {
    this.root.visible = true;
    toScene(x, y, z, this.root.position);
    this.glow.position.y = options?.airborne ? AIRBORNE_GLOW_LIFT : 0;
    this.columnMaterial.color.set(color);

    const mounted = options?.kind ? this.orbModels.get(options.kind) : undefined;
    for (const entry of this.orbModels.values()) {
      entry.root.visible = entry === mounted;
    }

    if (mounted) {
      this.activeModel = mounted;
      this.orb.visible = false;
      mounted.root.scale.setScalar(live ? 1.15 : 0.8);
      for (const item of mounted.materials) {
        if (item.glow) {
          item.material.opacity = live ? 1 : 0.42;
        } else {
          const wantTransparent = !live;
          if (item.material.transparent !== wantTransparent) {
            item.material.transparent = wantTransparent;
            item.material.needsUpdate = true;
          }
          item.material.opacity = live ? 1 : 0.48;
        }
      }
    } else {
      this.activeModel = undefined;
      this.orb.visible = true;
      this.orbMaterial.color.set(color);
      this.orbMaterial.emissive.set(color);
      this.orbMaterial.opacity = live ? 0.96 : 0.45;
      this.orb.scale.setScalar(live ? 1.1 : 0.72);
    }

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
      this.orbHolder.position.y = ORB_BASE_HEIGHT + Math.sin(time * 3.2) * 0.45;
      this.orbHolder.rotation.y = this.activeModel ? time * 1.15 : time * 1.8;
      if (this.activeModel) {
        HALO_SPIN_QUAT.setFromAxisAngle(HALO_SPIN_AXIS, time * 1.6);
        for (const halo of this.activeModel.halos) {
          halo.object.quaternion.copy(halo.baseQuaternion).multiply(HALO_SPIN_QUAT);
        }
      }
    }
  }

  dispose(): void {
    this.label?.material.map?.dispose();
    this.label?.material.dispose();
    this.clearModels();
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
  private readonly material: MeshBasicMaterial;
  private positions: Float32Array;
  private layout: PickupGlowLayout;

  constructor(
    private readonly radius = PICKUP_RING_RADIUS,
    private readonly effects: MarkerEffects = FULL_EFFECTS,
    private colorblind = false,
  ) {
    const material = (this.material = new MeshBasicMaterial({
      color: new Color().setScalar(glowStrength(effects.bloom)),
      vertexColors: true,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    }));
    material.forceSinglePass = true;
    const { geometry, layout } = pickupGlow(
      radius,
      pickupGlowCount(effects.vfx),
      colorblind ? PICKUP_CYAN : PICKUP_GREEN,
    );
    this.layout = layout;
    this.positions = geometry.getAttribute("position").array as Float32Array;
    this.glow = new Mesh(geometry, material);
    this.glow.frustumCulled = false;
    this.root.add(this.glow);
    this.root.visible = false;
  }

  setColorblind(colorblind: boolean): void {
    if (this.colorblind === colorblind) return;
    this.colorblind = colorblind;
    this.glow.geometry.dispose();
    const { geometry, layout } = pickupGlow(
      this.radius,
      pickupGlowCount(this.effects.vfx),
      colorblind ? PICKUP_CYAN : PICKUP_GREEN,
    );
    this.layout = layout;
    this.positions = geometry.getAttribute("position").array as Float32Array;
    this.glow.geometry = geometry;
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
    this.material.dispose();
    this.glow.geometry.dispose();
  }
}
