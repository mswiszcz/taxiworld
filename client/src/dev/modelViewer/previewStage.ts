import {
  AxesHelper,
  Box3,
  Box3Helper,
  ClampToEdgeWrapping,
  Color,
  CustomToneMapping,
  DataTexture,
  DirectionalLight,
  GridHelper,
  Group,
  HemisphereLight,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  RedFormat,
  Scene,
  SkinnedMesh,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Texture,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  defaultPersona,
  partNode,
  type CarId,
  type PaintFinish,
  type PartSlot,
  type Persona,
} from "@taxiworld/shared";
import { DEFAULT_LOOK, type CabLook } from "../../game/cabLook.ts";
import { loadModel } from "../../render/assets.ts";
import {
  createShopSignEmissiveTexture,
  createShopSignTexture,
} from "../../render/buildings/streetTrimView.ts";
import { closureMaterial } from "../../render/closures.ts";
import { CLIP_LOOPS, type ClipName } from "../../render/crowdMotion.ts";
import {
  cachedFacadeAtlas,
  facadeMaterial,
  loadFacadeMaps,
  loadFacadeTiles,
} from "../../render/facadeAtlas.ts";
import {
  getAnimalClipBank,
  type AnimalClipBank,
  type AnimalClipName,
} from "../../render/fauna/animalClips.ts";
import { animalMaterial, AnimalLayer, bakeAnimal, STILL } from "../../render/fauna/animalLayer.ts";
import { createFountainSpray } from "../../render/fountainSpray.ts";
import { fountainWaterMaterial } from "../../render/fountainWater.ts";
import { loadSurfacePack } from "../../render/groundDetail.ts";
import { InstanceLayer, restRows } from "../../render/instanceLayer.ts";
import { loadLandmarkAtlas } from "../../render/landmarkAtlas.ts";
import { dressLandmark, landmarkSurface } from "../../render/landmarkSurface.ts";
import { bakeModel, bakeSingle } from "../../render/modelBake.ts";
import { PARKED, buildCar, type CarRig } from "../../render/models/car.ts";
import { crowdMaterial } from "../../render/models/crowdMaterial.ts";
import { crowdRig, type CrowdRig } from "../../render/models/crowdRig.ts";
import {
  CROWD_ANIMS,
  CROWD_BODY,
  loadModelFile,
  modelNode,
  type ModelFile,
} from "../../render/models/library.ts";
import { loadVinylAtlas } from "../../render/models/livery.ts";
import { REFLECTION, reflectSky, setSkyReflection } from "../../render/models/parts.ts";
import { dressedPerson, partGeometry } from "../../render/models/people.ts";
import { createTintMaterial } from "../../render/models/tint.ts";
import { trafficFile, trafficGeometry } from "../../render/models/traffic.ts";
import { loadPackAtlas } from "../../render/packAtlas.ts";
import { PersonaFigure } from "../../render/persona/figure.ts";
import { createPersonaKit, meshTint, type PersonaKit } from "../../render/persona/kit.ts";
import { loadPropAtlas } from "../../render/propAtlas.ts";
import { deviceTraits, selectQuality } from "../../render/quality.ts";
import { gatsoFlashIntensity } from "../../render/speedCameraView.ts";
import { withHeroRim, withStylizedWrap } from "../../render/stylizedLighting.ts";
import { EXPOSURE } from "../../render/toneCurve.ts";
import { toonWaterMaterial, waterNoiseTexture } from "../../render/toonWater.ts";
import { loadVehicleAtlas } from "../../render/vehicleAtlas.ts";
import { bakedAo, withTintMask, withVertexAo } from "../../render/vertexAo.ts";
import type { ModelEntry } from "./catalog.ts";

export type LightingPreset = "studio" | "golden" | "night";
export type ViewPreset = "threeQuarter" | "front" | "side" | "rear" | "top" | "low";

export interface ModelMetrics {
  triangles: number;
  vertices: number;
  meshCount: number;
  materialCount: number;
  width: number;
  height: number;
  depth: number;
  minY: number;
  maxY: number;
  nodes: string[];
  materials: string[];
}

export interface ViewerModelState {
  raw: boolean;
  cab: {
    kitPreset: "stock" | "max";
    braking: boolean;
    reversing: boolean;
    paint: string | null;
    finish: PaintFinish;
    showDriver: boolean;
  };
  traffic: {
    color: string;
    braking: boolean;
  };
  animal: {
    clip: AnimalClipName;
    playing: boolean;
    coat: string;
  };
  trim: {
    neonGlow: boolean;
  };
  chaosOrb: {
    live: boolean;
  };
  crowd: {
    mountOnBody: boolean;
    clip: ClipName;
    playing: boolean;
    lookSeed: number;
  };
  persona: {
    mountOnBody: boolean;
    clip: ClipName;
    playing: boolean;
    skin: number;
    hairColor: number;
    topColor: number;
    bottomColor: number;
  };
}

interface MountedModel {
  root: Group;
  update?: (dt: number, elapsed: number) => void;
  dispose: () => void;
  triggerAction?: (action: "swingDoor" | "triggerFlash") => void;
  updateLive?: (state: ViewerModelState) => boolean;
}

const IDENTITY = new Matrix4();
const DEFAULT_CENTER = new Vector3(0, 0.8, 0);

const LIGHTING_PRESETS: Record<
  LightingPreset,
  {
    bg: string;
    hemiSky: string;
    hemiGround: string;
    hemiIntensity: number;
    sunColor: string;
    sunIntensity: number;
    sunPos: [number, number, number];
    fillColor: string;
    fillIntensity: number;
    envIntensity: number;
  }
> = {
  studio: {
    bg: "#1e2430",
    hemiSky: "#d8e6ff",
    hemiGround: "#6c645c",
    hemiIntensity: 1.55,
    sunColor: "#fff2da",
    sunIntensity: 2.5,
    sunPos: [10, 16, 9],
    fillColor: "#b8d0ff",
    fillIntensity: 1.0,
    envIntensity: 0.7,
  },
  golden: {
    bg: "#261f24",
    hemiSky: "#ffd5a8",
    hemiGround: "#59483e",
    hemiIntensity: 1.35,
    sunColor: "#ffaa5c",
    sunIntensity: 2.9,
    sunPos: [18, 6.5, 10],
    fillColor: "#6d8bd4",
    fillIntensity: 0.9,
    envIntensity: 0.6,
  },
  night: {
    bg: "#0b101b",
    hemiSky: "#4c638c",
    hemiGround: "#1c2230",
    hemiIntensity: 0.85,
    sunColor: "#8fb3e8",
    sunIntensity: 1.15,
    sunPos: [-9, 14, 11],
    fillColor: "#334d7a",
    fillIntensity: 0.6,
    envIntensity: 0.35,
  },
};

function hasSkinned(root: Object3D): boolean {
  let found = false;
  root.traverse((obj) => {
    if (obj instanceof SkinnedMesh) found = true;
  });
  return found;
}

function collectGlbInfo(source: Object3D): { nodes: string[]; materials: string[] } {
  const nodes: string[] = [];
  const nodeSeen = new Set<string>();
  const mats: string[] = [];
  const matSeen = new Set<string>();

  source.traverse((obj) => {
    if (obj.name && !nodeSeen.has(obj.name)) {
      nodeSeen.add(obj.name);
      nodes.push(obj.name);
    }
    if (obj instanceof Mesh) {
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of list) {
        if (m && m.name && !matSeen.has(m.name)) {
          matSeen.add(m.name);
          mats.push(m.name);
        }
      }
    }
  });
  return { nodes, materials: mats };
}

function computeObjectBounds(root: Object3D): Box3 {
  root.updateMatrixWorld(true);
  const box = new Box3();
  const childBox = new Box3();
  root.traverse((obj) => {
    if (obj instanceof InstancedMesh) {
      if (obj.count === 0) return;
      obj.computeBoundingBox();
      if (obj.boundingBox && !obj.boundingBox.isEmpty()) {
        childBox.copy(obj.boundingBox).applyMatrix4(obj.matrixWorld);
        box.union(childBox);
      }
      return;
    }
    if (obj instanceof SkinnedMesh) {
      obj.computeBoundingBox();
      if (obj.boundingBox && !obj.boundingBox.isEmpty()) {
        childBox.copy(obj.boundingBox).applyMatrix4(obj.matrixWorld);
        box.union(childBox);
      }
      return;
    }
    if (obj instanceof Mesh) {
      const geo = obj.geometry as BufferGeometry | undefined;
      if (!geo) return;
      if (!geo.boundingBox) geo.computeBoundingBox();
      if (geo.boundingBox && !geo.boundingBox.isEmpty()) {
        childBox.copy(geo.boundingBox).applyMatrix4(obj.matrixWorld);
        box.union(childBox);
      }
    }
  });
  return box;
}

function collectMetrics(root: Object3D, glbSource: Object3D): ModelMetrics {
  let triangles = 0;
  let vertices = 0;
  let meshCount = 0;
  const materialSet = new Set<Material>();

  root.traverse((obj) => {
    if (!(obj instanceof Mesh)) return;
    if (obj instanceof InstancedMesh && obj.count === 0) return;
    const copies = obj instanceof InstancedMesh ? obj.count : 1;
    const geo = obj.geometry as BufferGeometry | undefined;
    const pos = geo?.getAttribute("position");
    if (pos) {
      meshCount++;
      vertices += pos.count * copies;
      const triCount = geo!.index ? geo!.index.count / 3 : pos.count / 3;
      triangles += Math.round(triCount * copies);
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m) materialSet.add(m);
    }
  });

  const box = computeObjectBounds(root);
  const size = box.isEmpty() ? new Vector3(1, 1, 1) : box.getSize(new Vector3());
  const glbInfo = collectGlbInfo(glbSource);

  return {
    triangles,
    vertices,
    meshCount,
    materialCount: materialSet.size,
    width: Number(size.x.toFixed(3)),
    height: Number(size.y.toFixed(3)),
    depth: Number(size.z.toFixed(3)),
    minY: Number((box.isEmpty() ? 0 : box.min.y).toFixed(3)),
    maxY: Number((box.isEmpty() ? 0 : box.max.y).toFixed(3)),
    nodes: glbInfo.nodes,
    materials: glbInfo.materials,
  };
}

function maxPartsFor(carId: CarId): Record<PartSlot, number> {
  const parts = { ...DEFAULT_LOOK.parts } as Record<PartSlot, number>;
  const root = modelNode(carId, carId);
  if (root) {
    root.traverse((obj) => {
      const hit = partNode(obj.name);
      if (!hit) return;
      const [slot, variant] = hit;
      if (variant > (parts[slot] ?? 0)) parts[slot] = variant;
    });
  }
  parts.tyres = Math.max(parts.tyres, 3);
  return parts;
}

function setRootWireframe(root: Object3D, on: boolean): void {
  root.traverse((obj) => {
    if (!(obj instanceof Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (mat && "wireframe" in mat) {
        (mat as MeshStandardMaterial).wireframe = on;
      }
    }
  });
}

function resetRootOrigin(obj: Object3D): void {
  obj.position.set(0, 0, 0);
  obj.rotation.set(0, 0, 0);
  obj.scale.set(1, 1, 1);
  obj.updateMatrixWorld(true);
}

export class PreviewStage {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera: PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly quality = selectQuality(deviceTraits());

  private readonly hemi: HemisphereLight;
  private readonly sun: DirectionalLight;
  private readonly fill: DirectionalLight;
  private readonly envTarget: ReturnType<PMREMGenerator["fromScene"]>;

  private readonly pivot = new Group();
  private readonly helperGroup = new Group();
  private readonly floorMesh: Mesh;
  private gridHelper: GridHelper;
  private readonly axesHelper = new AxesHelper(2);
  private bboxHelper: Box3Helper | undefined;

  private mounted: MountedModel | undefined;
  private currentBounds = new Box3(new Vector3(-1, 0, -1), new Vector3(1, 1.5, 1));
  private loadToken = 0;
  private disposed = false;
  private rafId = 0;
  private lastTime = performance.now();
  private elapsed = 0;

  private wireframeOn = false;
  private turntableOn = false;
  private showGrid = true;
  private showBBox = false;
  private lightingPreset: LightingPreset = "studio";

  // Lazy shared caches
  private propAtlasPromise: Promise<Texture> | undefined;
  private packPropsPromise: Promise<Texture> | undefined;
  private packVehiclesPromise: Promise<Texture> | undefined;
  private vehicleAtlasPromise: Promise<Texture> | undefined;
  private packAnimalsPromise: Promise<Texture> | undefined;
  private landmarkAtlasPromise: Promise<Texture> | undefined;
  private landmarkWallMaterialPromise: Promise<MeshStandardMaterial> | undefined;
  private personaKitCache: PersonaKit | undefined;
  private animalClipBankCache: AnimalClipBank | undefined;
  private crowdRigPromise: Promise<CrowdRig> | undefined;
  private shopTexturesCache:
    { map: Texture | undefined; emissive: Texture | undefined } | undefined;

  private readonly resizeObserver: ResizeObserver;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = CustomToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    const envScene = new Scene();
    envScene.add(new HemisphereLight("#e8f2ff", "#6e655c", 2.2));
    const pmrem = new PMREMGenerator(this.renderer);
    this.envTarget = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    this.scene.environment = this.envTarget.texture;
    setSkyReflection(this.envTarget.texture);

    this.hemi = new HemisphereLight("#d8e6ff", "#6c645c", 1.55);
    this.sun = new DirectionalLight("#fff2da", 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0006;
    this.fill = new DirectionalLight("#b8d0ff", 1.0);
    this.fill.position.set(-10, 6, -8);
    this.scene.add(this.hemi, this.sun, this.fill);

    this.floorMesh = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshStandardMaterial({ color: "#2b323f", roughness: 0.94, metalness: 0.04 }),
    );
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.y = -0.004;
    this.floorMesh.receiveShadow = true;

    this.gridHelper = new GridHelper(10, 10, 0x64748b, 0x334155);
    this.axesHelper.visible = false;
    this.helperGroup.add(this.floorMesh, this.gridHelper, this.axesHelper);
    this.scene.add(this.helperGroup, this.pivot);

    this.camera = new PerspectiveCamera(42, 1, 0.05, 1000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.copy(DEFAULT_CENTER);

    this.setLighting("studio");

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private resize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private tick = (now: number): void => {
    if (this.disposed) return;
    const dt = Math.min(0.1, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    if (this.turntableOn) {
      this.pivot.rotation.y += dt * 0.55;
    }
    this.mounted?.update?.(dt, this.elapsed);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame(this.tick);
  };

  setLighting(preset: LightingPreset): void {
    this.lightingPreset = preset;
    const cfg = LIGHTING_PRESETS[preset];
    this.scene.background = new Color(cfg.bg);
    this.scene.environmentIntensity = cfg.envIntensity;
    this.hemi.color.set(cfg.hemiSky);
    this.hemi.groundColor.set(cfg.hemiGround);
    this.hemi.intensity = cfg.hemiIntensity;
    this.sun.color.set(cfg.sunColor);
    this.sun.intensity = cfg.sunIntensity;
    this.sun.position.set(...cfg.sunPos);
    this.fill.color.set(cfg.fillColor);
    this.fill.intensity = cfg.fillIntensity;
  }

  getLighting(): LightingPreset {
    return this.lightingPreset;
  }

  setGrid(on: boolean): void {
    this.showGrid = on;
    this.gridHelper.visible = on;
    this.floorMesh.visible = on;
  }

  setAxes(on: boolean): void {
    this.axesHelper.visible = on;
  }

  setBBox(on: boolean): void {
    this.showBBox = on;
    if (this.bboxHelper) this.bboxHelper.visible = on;
  }

  setWireframe(on: boolean): void {
    this.wireframeOn = on;
    if (this.mounted) setRootWireframe(this.mounted.root, on);
  }

  setTurntable(on: boolean): void {
    this.turntableOn = on;
    if (!on) this.pivot.rotation.y = 0;
  }

  triggerAction(action: "swingDoor" | "triggerFlash"): void {
    this.mounted?.triggerAction?.(action);
  }

  getRenderInfo(): { calls: number; triangles: number } {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
  }

  setViewPreset(preset: ViewPreset): void {
    const box = this.currentBounds;
    const center = box.isEmpty() ? DEFAULT_CENTER.clone() : box.getCenter(new Vector3());
    const size = box.isEmpty() ? new Vector3(2, 2, 2) : box.getSize(new Vector3());
    const radius = Math.max(0.2, size.length() * 0.5);
    const fovRad = (this.camera.fov * Math.PI) / 180;
    const dist = (radius / Math.sin(fovRad * 0.5)) * 1.12;

    const dir = new Vector3();
    switch (preset) {
      case "threeQuarter":
        dir.set(0.75, 0.36, 0.65);
        break;
      case "front":
        dir.set(1, 0.14, 0);
        break;
      case "side":
        dir.set(0, 0.12, 1);
        break;
      case "rear":
        dir.set(-1, 0.16, 0);
        break;
      case "top":
        dir.set(0.05, 1, 0.05);
        break;
      case "low":
        dir.set(0.82, -0.06, 0.56);
        break;
    }
    dir.normalize();
    this.controls.target.copy(center);
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.controls.update();
  }

  fitCamera(): void {
    this.setViewPreset("threeQuarter");
  }

  private adaptStageToBounds(box: Box3): void {
    const size = box.isEmpty() ? new Vector3(2, 2, 2) : box.getSize(new Vector3());
    const maxSpan = Math.max(1.2, size.x, size.y, size.z);
    const radius = Math.max(0.2, size.length() * 0.5);

    this.camera.near = Math.max(0.02, radius * 0.01);
    this.camera.far = Math.max(300, radius * 28);
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = Math.max(0.15, radius * 0.25);
    this.controls.maxDistance = Math.max(12, radius * 10);

    // Resize shadow frustum & ground grid cleanly for tiny props vs 135m landmarks
    const shadowHalf = Math.max(4, maxSpan * 0.9);
    this.sun.shadow.camera.left = -shadowHalf;
    this.sun.shadow.camera.right = shadowHalf;
    this.sun.shadow.camera.top = shadowHalf;
    this.sun.shadow.camera.bottom = -shadowHalf;
    this.sun.shadow.camera.near = 0.5;
    this.sun.shadow.camera.far = Math.max(60, maxSpan * 4);
    this.sun.shadow.camera.updateProjectionMatrix();
    const cfg = LIGHTING_PRESETS[this.lightingPreset];
    const sunScale = Math.max(1, maxSpan / 10);
    this.sun.position.set(
      cfg.sunPos[0] * sunScale,
      cfg.sunPos[1] * sunScale,
      cfg.sunPos[2] * sunScale,
    );

    const gridSize =
      maxSpan <= 1.6 ? 2 : maxSpan <= 6 ? 10 : maxSpan <= 25 ? 40 : maxSpan <= 90 ? 120 : 320;
    const divisions = gridSize <= 2 ? 10 : gridSize <= 40 ? 20 : 32;
    this.helperGroup.remove(this.gridHelper);
    this.gridHelper.dispose();
    this.gridHelper = new GridHelper(gridSize, divisions, 0x64748b, 0x334155);
    this.gridHelper.visible = this.showGrid;
    this.helperGroup.add(this.gridHelper);

    const floorY = box.isEmpty() ? 0 : Math.min(0, box.min.y) - 0.004;
    this.gridHelper.position.y = floorY + 0.002;
    this.floorMesh.position.y = floorY;
    this.floorMesh.scale.set(gridSize * 2.5, gridSize * 2.5, 1);
    this.floorMesh.visible = this.showGrid;

    const axesSize = Math.max(0.4, Math.min(12, maxSpan * 0.45));
    this.axesHelper.scale.setScalar(axesSize / 2);

    if (this.bboxHelper) {
      this.helperGroup.remove(this.bboxHelper);
      this.bboxHelper.dispose();
      this.bboxHelper = undefined;
    }
    if (!box.isEmpty()) {
      this.bboxHelper = new Box3Helper(box, new Color(0x38bdf8));
      this.bboxHelper.visible = this.showBBox;
      this.helperGroup.add(this.bboxHelper);
    }
  }

  private unmount(): void {
    if (!this.mounted) return;
    setRootWireframe(this.mounted.root, false);
    this.pivot.remove(this.mounted.root);
    this.mounted.dispose();
    this.mounted = undefined;
    this.pivot.rotation.y = 0;
  }

  async load(entry: ModelEntry, state: ViewerModelState): Promise<ModelMetrics> {
    const token = ++this.loadToken;
    const glbScene = await loadModel(entry.glb);
    if (token !== this.loadToken || this.disposed) {
      throw new Error("superseded");
    }
    const glbSource = entry.node ? (glbScene.getObjectByName(entry.node) ?? glbScene) : glbScene;

    const next = await this.buildMounted(entry, state, glbScene, glbSource);
    if (token !== this.loadToken || this.disposed) {
      next.dispose();
      throw new Error("superseded");
    }

    this.unmount();
    this.mounted = next;
    this.pivot.add(next.root);
    setRootWireframe(next.root, this.wireframeOn);

    const metrics = collectMetrics(next.root, glbSource);
    this.currentBounds = computeObjectBounds(next.root);
    this.adaptStageToBounds(this.currentBounds);
    this.fitCamera();
    return metrics;
  }

  /** Updates live controls in-place when possible; returns true if a full reload is needed. */
  updateLiveState(state: ViewerModelState): boolean {
    if (!this.mounted?.updateLive) return true;
    return !this.mounted.updateLive(state);
  }

  private getPersonaKit(): PersonaKit {
    this.personaKitCache ??= createPersonaKit(this.quality);
    return this.personaKitCache;
  }

  private getPropAtlas(): Promise<Texture> {
    this.propAtlasPromise ??= loadPropAtlas(this.quality);
    return this.propAtlasPromise;
  }

  private getPackProps(): Promise<Texture> {
    this.packPropsPromise ??= loadPackAtlas("props", this.quality);
    return this.packPropsPromise;
  }

  private getPackVehicles(): Promise<Texture> {
    this.packVehiclesPromise ??= loadPackAtlas("vehicles", this.quality);
    return this.packVehiclesPromise;
  }

  private getVehicleAtlas(): Promise<Texture> {
    this.vehicleAtlasPromise ??= loadVehicleAtlas(this.quality);
    return this.vehicleAtlasPromise;
  }

  private getPackAnimals(): Promise<Texture> {
    this.packAnimalsPromise ??= loadPackAtlas("animals", this.quality);
    return this.packAnimalsPromise;
  }

  private getLandmarkAtlas(): Promise<Texture> {
    this.landmarkAtlasPromise ??= loadLandmarkAtlas(this.quality);
    return this.landmarkAtlasPromise;
  }

  private getCrowdRig(): Promise<CrowdRig> {
    this.crowdRigPromise ??= Promise.all([
      loadModelFile(CROWD_ANIMS),
      loadModelFile(CROWD_BODY),
    ]).then(() => crowdRig());
    return this.crowdRigPromise;
  }

  private getAnimalClipBank(): AnimalClipBank {
    this.animalClipBankCache ??= getAnimalClipBank();
    return this.animalClipBankCache;
  }

  private getShopTextures(): { map: Texture | undefined; emissive: Texture | undefined } {
    this.shopTexturesCache ??= {
      map: createShopSignTexture(),
      emissive: createShopSignEmissiveTexture(),
    };
    return this.shopTexturesCache;
  }

  private getLandmarkWallMaterial(): Promise<MeshStandardMaterial> {
    if (!this.landmarkWallMaterialPromise) {
      this.landmarkWallMaterialPromise = (async () => {
        try {
          const maxTex = this.renderer.capabilities.maxTextureSize || 4096;
          await loadFacadeTiles(this.quality.facadeTile);
          const atlas = cachedFacadeAtlas(this.quality.facadeTile, this.quality.anisotropy, maxTex);
          const [maps, walls, wallDetail, roofs, wallRelief] = await Promise.all([
            loadFacadeMaps(this.quality, maxTex),
            loadSurfacePack("walls", this.quality),
            loadSurfacePack("walldetail", this.quality),
            loadSurfacePack("roofs", this.quality),
            this.quality.name === "low"
              ? Promise.resolve(undefined)
              : loadSurfacePack("wallrelief", this.quality),
          ]);
          return facadeMaterial({
            atlas,
            maps,
            walls,
            wallRelief: wallRelief ?? walls,
            wallDetail,
            roofs,
          });
        } catch {
          return withVertexAo(
            new MeshStandardMaterial({ vertexColors: true, roughness: 0.88, flatShading: true }),
          );
        }
      })();
    }
    return this.landmarkWallMaterialPromise;
  }

  private async buildMounted(
    entry: ModelEntry,
    state: ViewerModelState,
    glbScene: Object3D,
    glbSource: Object3D,
  ): Promise<MountedModel> {
    if (state.raw) {
      return this.mountRaw(glbSource);
    }

    switch (entry.kind) {
      case "cab":
        return this.mountCab(entry.carId, state);
      case "traffic":
        return this.mountTraffic(entry.variant, state);
      case "animal":
        return this.mountAnimal(entry.species, glbScene, state);
      case "landmark":
        return this.mountLandmark(entry.glb, glbScene);
      case "prop":
        return this.mountProp(entry.propShader, glbScene);
      case "trim":
        return this.mountTrim(entry.isShop, glbScene, state);
      case "garage":
        return this.mountGarage(glbSource);
      case "podium":
        return this.mountPodium(glbSource);
      case "chaosOrb":
        return this.mountChaosOrb(glbSource, state);
      case "speedCamera":
        return this.mountSpeedCamera(glbSource);
      case "crowd":
        return this.mountCrowd(entry.crowdPart, entry.lod, state);
      case "personaBody":
        return this.mountPersona(entry.body, undefined, undefined, state);
      case "personaItem":
        return this.mountPersona(entry.body, entry.slot, entry.itemId, state);
    }
  }

  private mountRaw(source: Object3D): MountedModel {
    const root = new Group();
    const cloned = hasSkinned(source) ? cloneSkinned(source) : source.clone(true);
    resetRootOrigin(cloned);
    cloned.traverse((obj) => {
      if (obj instanceof Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    root.add(cloned);
    return { root, dispose: () => root.clear() };
  }

  private async mountCab(carId: CarId, state: ViewerModelState): Promise<MountedModel> {
    const kit = this.getPersonaKit();
    loadVinylAtlas();
    await Promise.all([
      loadModelFile(carId),
      state.cab.showDriver
        ? (async () => {
            const p = defaultPersona("male");
            await kit.atlas();
            const pieces = Object.values(p.wear).filter(Boolean);
            await Promise.all([
              kit.body(p.body),
              ...pieces.map((item) => kit.piece(item!, p.body)),
            ]);
          })()
        : Promise.resolve(),
    ]);

    const parts =
      state.cab.kitPreset === "max"
        ? maxPartsFor(carId)
        : {
            ...DEFAULT_LOOK.parts,
            exhaust: Math.min(1, maxPartsFor(carId).exhaust),
          };
    const look: CabLook = {
      ...DEFAULT_LOOK,
      plate: "TAXIWORLD",
      paint: state.cab.paint ?? undefined,
      finish: state.cab.finish,
      parts,
    };

    const rig: CarRig = buildCar(
      carId,
      state.cab.showDriver ? { persona: defaultPersona("male"), kit } : undefined,
      "plain",
      look,
      "live",
    );
    const root = new Group();
    root.add(rig.root);

    let liveBraking = state.cab.braking;
    let liveReversing = state.cab.reversing;
    rig.update(0.05, { ...PARKED, braking: liveBraking, reversing: liveReversing });

    return {
      root,
      update: (dt) => {
        rig.update(dt, { ...PARKED, braking: liveBraking, reversing: liveReversing });
      },
      triggerAction: (action) => {
        if (action === "swingDoor") rig.swingDoor();
      },
      updateLive: (next) => {
        if (
          next.raw !== state.raw ||
          next.cab.kitPreset !== state.cab.kitPreset ||
          next.cab.paint !== state.cab.paint ||
          next.cab.finish !== state.cab.finish ||
          next.cab.showDriver !== state.cab.showDriver
        ) {
          return false;
        }
        liveBraking = next.cab.braking;
        liveReversing = next.cab.reversing;
        return true;
      },
      dispose: () => {
        rig.dispose();
        root.clear();
      },
    };
  }

  private async mountTraffic(
    variant: Parameters<typeof trafficFile>[0],
    state: ViewerModelState,
  ): Promise<MountedModel> {
    const file = trafficFile(variant);
    await loadModelFile(file);
    const atlas =
      file === "traffic_pack" ? await this.getPackVehicles() : await this.getVehicleAtlas();
    const geometry = trafficGeometry(variant);
    const material = createTintMaterial(atlas);
    const root = new Group();
    const layer = new InstanceLayer(root, geometry, material, {
      castShadow: true,
      receiveShadow: true,
      colored: true,
      braking: true,
      initialCapacity: 1,
    });

    const apply = (color: string, braking: boolean) => {
      layer.begin();
      layer.pushMatrix(IDENTITY, color, braking, false);
      layer.end();
    };
    apply(state.traffic.color, state.traffic.braking);

    return {
      root,
      updateLive: (next) => {
        if (next.raw) return false;
        apply(next.traffic.color, next.traffic.braking);
        return true;
      },
      dispose: () => {
        layer.dispose();
        geometry.dispose();
        material.dispose();
        root.clear();
      },
    };
  }

  private async mountAnimal(
    species: Parameters<typeof bakeAnimal>[1] & string,
    glbScene: Object3D,
    state: ViewerModelState,
  ): Promise<MountedModel> {
    const [atlas, bank] = await Promise.all([
      this.getPackAnimals(),
      Promise.resolve(this.getAnimalClipBank()),
    ]);
    const node = glbScene.getObjectByName(species) ?? glbScene;
    const geometry = bakeAnimal(node, species);
    const material = animalMaterial(atlas, bank.texture);
    const root = new Group();
    const layer = new AnimalLayer(root, geometry, material, 1);

    let activeClip = state.animal.clip;
    let playing = state.animal.playing;
    let coat = state.animal.coat;
    let animTime = 0;

    const pushPose = () => {
      layer.begin();
      if (playing) {
        const sample = bank.sample(species, activeClip, animTime);
        layer.push(
          IDENTITY,
          {
            rowA0: sample.row0,
            rowA1: sample.row1,
            fracA: sample.frac,
            blend: 0,
            rowB0: 0,
            rowB1: 0,
            fracB: 0,
          },
          coat,
        );
      } else {
        layer.push(IDENTITY, STILL, coat);
      }
      layer.end();
    };
    pushPose();

    return {
      root,
      update: (dt) => {
        if (!playing) return;
        animTime += dt;
        pushPose();
      },
      updateLive: (next) => {
        if (next.raw) return false;
        if (next.animal.clip !== activeClip) animTime = 0;
        activeClip = next.animal.clip;
        playing = next.animal.playing;
        coat = next.animal.coat;
        pushPose();
        return true;
      },
      dispose: () => {
        layer.dispose();
        material.dispose();
        root.clear();
      },
    };
  }

  private async mountLandmark(glbName: string, glbScene: Object3D): Promise<MountedModel> {
    const root = new Group();
    const owned: { dispose(): void }[] = [];

    if (glbName === "london_eye") {
      const frame = glbScene.getObjectByName("eye_frame");
      const wheel = glbScene.getObjectByName("eye_wheel");
      const capsule = glbScene.getObjectByName("eye_capsule");
      const wallMat = await this.getLandmarkWallMaterial();

      const wheelMat = new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.5,
        flatShading: true,
      });
      owned.push(wheelMat);

      let wheelMesh: Mesh | undefined;
      let pods: InstancedMesh | undefined;
      const hub = wheel ? wheel.position.clone() : new Vector3();
      const podMatrix = new Matrix4();
      const updatePods = (angle: number) => {
        if (!pods) return;
        for (let i = 0; i < 32; i++) {
          const a = angle + (i / 32) * Math.PI * 2;
          podMatrix.makeTranslation(hub.x, hub.y + Math.cos(a) * 62.2, hub.z + Math.sin(a) * 62.2);
          pods.setMatrixAt(i, podMatrix);
        }
        pods.instanceMatrix.needsUpdate = true;
      };

      if (frame) {
        const baked = bakeModel(frame, { surfaceOf: landmarkSurface });
        if (baked.solid) {
          dressLandmark(baked.solid);
          const m = new Mesh(baked.solid, wallMat);
          m.castShadow = true;
          m.receiveShadow = true;
          root.add(m);
          owned.push(baked.solid);
        }
      }
      if (wheel) {
        const baked = bakeModel(wheel, { local: true, glowSplit: false });
        if (baked.solid) {
          wheelMesh = new Mesh(baked.solid, wheelMat);
          wheelMesh.position.copy(hub);
          wheelMesh.castShadow = true;
          root.add(wheelMesh);
          owned.push(baked.solid);
        }
      }
      if (capsule) {
        const baked = bakeModel(capsule, { local: true, glowSplit: false });
        if (baked.solid) {
          pods = new InstancedMesh(baked.solid, wheelMat, 32);
          updatePods(0);
          root.add(pods);
          owned.push(baked.solid, pods);
        }
      }
      return {
        root,
        update: (_dt, elapsed) => {
          const angle = (elapsed / 40) * Math.PI * 2;
          if (wheelMesh) wheelMesh.rotation.x = angle;
          updatePods(angle);
        },
        dispose: () => {
          for (const item of owned) item.dispose();
          root.clear();
        },
      };
    }

    const [wallMat, atlas] = await Promise.all([
      this.getLandmarkWallMaterial(),
      this.getLandmarkAtlas(),
    ]);
    const baked = bakeModel(glbScene, {
      surfaceOf: landmarkSurface,
      atlasOf: (m) => (m === "lm_atlas" ? "solid" : m === "lm_atlas_glow" ? "glow" : undefined),
      glassOf: (m) => m === "lm_black_glass",
      waterOf: (m) => m === "lm_water",
    });

    if (baked.solid) {
      dressLandmark(baked.solid);
      const m = new Mesh(baked.solid, wallMat);
      m.castShadow = true;
      m.receiveShadow = true;
      root.add(m);
      owned.push(baked.solid);
    }
    if (baked.atlas) {
      const mat = new MeshStandardMaterial({ map: atlas, roughness: 0.78, metalness: 0.05 });
      const m = new Mesh(baked.atlas, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      root.add(m);
      owned.push(mat, baked.atlas);
    }
    if (baked.atlasGlow) {
      const mat = new MeshBasicMaterial({ map: atlas });
      root.add(new Mesh(baked.atlasGlow, mat));
      owned.push(mat, baked.atlasGlow);
    }
    if (baked.glass) {
      const mat = new MeshStandardMaterial({
        color: "#05080E",
        roughness: 0.14,
        metalness: 0.35,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      });
      root.add(new Mesh(baked.glass, mat));
      owned.push(mat, baked.glass);
    }
    let basinWater: ReturnType<typeof toonWaterMaterial> | undefined;
    if (baked.water) {
      const noise = waterNoiseTexture();
      const rampData = new Uint8Array(64);
      for (let i = 0; i < 64; i++) rampData[i] = Math.round((i / 63) * 255);
      const ramp = new DataTexture(rampData, 64, 1, RedFormat);
      ramp.magFilter = LinearFilter;
      ramp.minFilter = LinearFilter;
      ramp.wrapS = ClampToEdgeWrapping;
      ramp.wrapT = ClampToEdgeWrapping;
      ramp.unpackAlignment = 1;
      ramp.needsUpdate = true;
      basinWater = toonWaterMaterial(noise, ramp);
      root.add(new Mesh(baked.water, basinWater.material));
      owned.push(noise, ramp, basinWater.material, baked.water);
    }

    let fountainWater: ReturnType<typeof fountainWaterMaterial> | undefined;
    let fountainSpray: ReturnType<typeof createFountainSpray> | undefined;
    if (baked.glow) {
      if (glbName === "fountain") {
        const noise = waterNoiseTexture();
        fountainWater = fountainWaterMaterial(noise);
        const m = new Mesh(baked.glow, fountainWater.material);
        m.renderOrder = 2;
        root.add(m);
        fountainSpray = createFountainSpray([{ x: 0, y: 0, z: 0, scale: 1 }]);
        if (fountainSpray) {
          root.add(fountainSpray.points);
          owned.push(fountainSpray);
        }
        owned.push(noise, fountainWater.material, baked.glow);
      } else {
        const mat = new MeshBasicMaterial({ vertexColors: true });
        root.add(new Mesh(baked.glow, mat));
        owned.push(mat, baked.glow);
      }
    }

    return {
      root,
      update: (_dt, elapsed) => {
        basinWater?.update(elapsed);
        fountainWater?.update(elapsed);
        fountainSpray?.update(elapsed);
      },
      dispose: () => {
        for (const item of owned) item.dispose();
        root.clear();
      },
    };
  }

  private async mountProp(
    propShader: "pack" | "atlas" | "vertex",
    glbScene: Object3D,
  ): Promise<MountedModel> {
    const root = new Group();
    const owned: { dispose(): void }[] = [];

    if (propShader === "vertex") {
      const geo = bakeSingle(glbScene);
      const mat = closureMaterial();
      const mesh = new Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);
      owned.push(geo, mat);
      return {
        root,
        dispose: () => {
          for (const item of owned) item.dispose();
          root.clear();
        },
      };
    }

    const atlas = propShader === "pack" ? await this.getPackProps() : await this.getPropAtlas();
    const baked = bakeModel(glbScene);
    if (baked.solid) {
      const mat = withTintMask(
        withVertexAo(
          new MeshStandardMaterial({
            map: atlas,
            roughness: 0.8,
            flatShading: true,
            vertexColors: propShader === "pack",
          }),
        ),
      );
      const mesh = new Mesh(baked.solid, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);
      owned.push(baked.solid, mat);
    }
    if (baked.glow) {
      const mat = new MeshBasicMaterial({ map: atlas });
      root.add(new Mesh(baked.glow, mat));
      owned.push(baked.glow, mat);
    }

    return {
      root,
      dispose: () => {
        for (const item of owned) item.dispose();
        root.clear();
      },
    };
  }

  private mountTrim(isShop: boolean, glbScene: Object3D, state: ViewerModelState): MountedModel {
    const root = new Group();
    const geo = bakeSingle(glbScene);
    const shopTex = isShop ? this.getShopTextures() : undefined;
    const material = isShop
      ? new MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.82,
          flatShading: true,
          map: shopTex?.map ?? null,
          emissive: new Color("#ffffff"),
          emissiveMap: shopTex?.emissive ?? null,
          emissiveIntensity: state.trim.neonGlow ? 1.4 : 0,
        })
      : new MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.85,
          flatShading: true,
        });
    const mesh = new Mesh(geo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);

    return {
      root,
      updateLive: (next) => {
        if (next.raw) return false;
        if (isShop) {
          material.emissiveIntensity = next.trim.neonGlow ? 1.4 : 0;
        }
        return true;
      },
      dispose: () => {
        geo.dispose();
        material.dispose();
        root.clear();
      },
    };
  }

  private async mountGarage(glbSource: Object3D): Promise<MountedModel> {
    const root = new Group();
    const atlas = await this.getPackProps();
    const baked = bakeModel(glbSource, { local: true });
    const owned: { dispose(): void }[] = [];

    if (baked.solid) {
      const mat = withVertexAo(
        new MeshStandardMaterial({ map: atlas, roughness: 0.72, flatShading: true }),
      );
      const mesh = new Mesh(baked.solid, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);
      owned.push(baked.solid, mat);
    }
    if (baked.glow) {
      const mat = new MeshBasicMaterial({ color: "#fff8e8" });
      root.add(new Mesh(baked.glow, mat));
      owned.push(baked.glow, mat);
    }

    return {
      root,
      dispose: () => {
        for (const item of owned) item.dispose();
        root.clear();
      },
    };
  }

  private mountPodium(glbSource: Object3D): MountedModel {
    const root = new Group();
    const owned: { dispose(): void }[] = [];
    const node = glbSource.clone(true);
    resetRootOrigin(node);

    node.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      const geo = child.geometry.clone();
      if (!geo.getAttribute("ao")) geo.setAttribute("ao", bakedAo(geo));
      child.geometry = geo;
      owned.push(geo);

      const srcMat = Array.isArray(child.material) ? child.material[0] : child.material;
      const matName = srcMat?.name ?? "";
      if (matName.startsWith("led_")) {
        const base =
          srcMat instanceof MeshStandardMaterial
            ? srcMat.emissive.clone().add(srcMat.color.clone().multiplyScalar(0.35))
            : new Color("#ffd12a");
        const ledMat = new MeshBasicMaterial({ color: base.multiplyScalar(1.65) });
        child.material = ledMat;
        owned.push(ledMat);
        return;
      }
      const std = srcMat instanceof MeshStandardMaterial ? srcMat : undefined;
      const mat = new MeshStandardMaterial({
        name: matName,
        color: std ? std.color.clone() : new Color("#ece0ca"),
        roughness: std ? std.roughness : 0.72,
        metalness: std ? Math.min(0.25, std.metalness) : 0.05,
        flatShading: true,
      });
      withVertexAo(withHeroRim(withStylizedWrap(mat)));
      if (matName === "gold_bright" || matName === "silver_bright" || matName === "bronze_bright") {
        reflectSky(mat, 0.35);
      }
      child.material = mat;
      child.castShadow = true;
      child.receiveShadow = true;
      owned.push(mat);
    });
    root.add(node);

    return {
      root,
      dispose: () => {
        for (const item of owned) item.dispose();
        root.clear();
      },
    };
  }

  private mountChaosOrb(glbSource: Object3D, state: ViewerModelState): MountedModel {
    const root = new Group();
    const owned: { dispose(): void }[] = [];
    const node = glbSource.clone(true);
    resetRootOrigin(node);

    const materials: { material: MeshBasicMaterial | MeshStandardMaterial; glow: boolean }[] = [];
    const halos: { object: Object3D; baseQuat: Quaternion }[] = [];
    const clonedMats = new Map<Material, MeshBasicMaterial | MeshStandardMaterial>();

    node.traverse((child) => {
      if (child !== node && child.name.startsWith("halo")) {
        halos.push({ object: child, baseQuat: child.quaternion.clone() });
      }
      if (!(child instanceof Mesh)) return;
      const geo = child.geometry.clone();
      geo.setAttribute("ao", bakedAo(geo));
      child.geometry = geo;
      owned.push(geo);

      const convert = (raw: Material): MeshBasicMaterial | MeshStandardMaterial => {
        const cached = clonedMats.get(raw);
        if (cached) return cached;
        let out: MeshBasicMaterial | MeshStandardMaterial;
        const isGlow = raw.name.startsWith("glow_") && raw instanceof MeshStandardMaterial;
        if (isGlow) {
          out = new MeshBasicMaterial({
            color: raw.color.clone().multiplyScalar(1.55),
            transparent: true,
            opacity: 1,
          });
        } else if (raw instanceof MeshStandardMaterial) {
          const next = raw.clone();
          withVertexAo(withHeroRim(withStylizedWrap(next)));
          reflectSky(next, next.metalness > 0.5 ? REFLECTION.chrome : REFLECTION.baked);
          out = next;
        } else {
          out = new MeshStandardMaterial({ color: "#ec4899", roughness: 0.45 });
        }
        clonedMats.set(raw, out);
        owned.push(out);
        materials.push({ material: out, glow: isGlow });
        return out;
      };

      if (Array.isArray(child.material)) child.material = child.material.map(convert);
      else if (child.material) child.material = convert(child.material);
    });

    const applyLive = (live: boolean) => {
      node.scale.setScalar(live ? 1.15 : 0.85);
      for (const item of materials) {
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
    };
    applyLive(state.chaosOrb.live);
    root.add(node);

    const spinQuat = new Quaternion();
    const spinAxis = new Vector3(0, 1, 0.35).normalize();

    return {
      root,
      update: (_dt, elapsed) => {
        node.rotation.y = elapsed * 1.1;
        node.position.y = Math.sin(elapsed * 2.8) * 0.14;
        spinQuat.setFromAxisAngle(spinAxis, elapsed * 1.6);
        for (const halo of halos) {
          halo.object.quaternion.copy(halo.baseQuat).multiply(spinQuat);
        }
      },
      updateLive: (next) => {
        if (next.raw) return false;
        applyLive(next.chaosOrb.live);
        return true;
      },
      dispose: () => {
        for (const item of owned) item.dispose();
        root.clear();
      },
    };
  }

  private mountSpeedCamera(glbSource: Object3D): MountedModel {
    const root = new Group();
    const owned: { dispose(): void }[] = [];
    const node = glbSource.clone(true);
    resetRootOrigin(node);

    const shared = new Map<Material, MeshStandardMaterial>();
    let flashMat: MeshBasicMaterial | undefined;
    const idleColor = new Color("#fff6cc");
    const hotColor = new Color("#ffffff");

    node.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      const geo = child.geometry.clone();
      geo.setAttribute("ao", bakedAo(geo));
      child.geometry = geo;
      owned.push(geo);

      if (child.name.startsWith("flash_lens")) {
        flashMat = new MeshBasicMaterial({ color: idleColor.clone() });
        child.material = flashMat;
        owned.push(flashMat);
        return;
      }

      const toMat = (raw: Material): MeshStandardMaterial => {
        const hit = shared.get(raw);
        if (hit) return hit;
        const m =
          raw instanceof MeshStandardMaterial
            ? raw.clone()
            : new MeshStandardMaterial({ color: "#ffd11a", roughness: 0.4 });
        withVertexAo(withHeroRim(withStylizedWrap(m)));
        reflectSky(m, m.metalness > 0.5 ? REFLECTION.chrome : REFLECTION.baked);
        shared.set(raw, m);
        owned.push(m);
        return m;
      };

      if (Array.isArray(child.material)) child.material = child.material.map(toMat);
      else if (child.material) child.material = toMat(child.material);
      child.castShadow = true;
      child.receiveShadow = true;
    });
    root.add(node);

    let flashStartedAt = -Infinity;

    return {
      root,
      update: (_dt, elapsed) => {
        if (!flashMat) return;
        const intensity = gatsoFlashIntensity(elapsed - flashStartedAt);
        if (intensity > 0) {
          flashMat.color.copy(hotColor).multiplyScalar(1 + intensity * 3.0);
        } else {
          flashMat.color.copy(idleColor);
        }
      },
      triggerAction: (action) => {
        if (action === "triggerFlash") flashStartedAt = this.elapsed;
      },
      dispose: () => {
        for (const item of owned) item.dispose();
        root.clear();
      },
    };
  }

  private async mountCrowd(
    part: Parameters<typeof partGeometry>[0],
    lod: "near" | "far",
    state: ViewerModelState,
  ): Promise<MountedModel> {
    const file = (lod === "far" ? `${part}_far` : part) as ModelFile;
    const bodyFileName = (lod === "far" ? `${CROWD_BODY}_far` : CROWD_BODY) as ModelFile;
    const [rig] = await Promise.all([
      this.getCrowdRig(),
      loadModelFile(file),
      state.crowd.mountOnBody && part !== CROWD_BODY
        ? loadModelFile(bodyFileName)
        : Promise.resolve(),
    ]);

    const root = new Group();
    const layers: InstanceLayer[] = [];
    const geos: BufferGeometry[] = [];

    const partGeo = partGeometry(part, lod);
    geos.push(partGeo);
    layers.push(
      new InstanceLayer(root, partGeo, crowdMaterial, {
        zoned: true,
        castShadow: true,
        initialCapacity: 1,
      }),
    );

    if (state.crowd.mountOnBody && part !== CROWD_BODY) {
      const bodyGeo = partGeometry(CROWD_BODY, lod);
      geos.push(bodyGeo);
      layers.push(
        new InstanceLayer(root, bodyGeo, crowdMaterial, {
          zoned: true,
          castShadow: true,
          initialCapacity: 1,
        }),
      );
    }

    let clip = state.crowd.clip;
    let playing = state.crowd.playing;
    let lookSeed = state.crowd.lookSeed;
    let animTime = 0;

    const pushCrowd = () => {
      const colors = dressedPerson(lookSeed);
      const spec = rig.table.clips[clip];
      const rows = restRows();
      if (playing && spec && spec.seconds > 0) {
        const rawPhase = animTime / spec.seconds;
        const phase = CLIP_LOOPS[clip] ? rawPhase % 1 : Math.min(1, rawPhase);
        const framePos = phase * Math.max(0, spec.frames - (CLIP_LOOPS[clip] ? 0 : 1));
        const f0 = Math.floor(framePos) % spec.frames;
        const f1 = CLIP_LOOPS[clip] ? (f0 + 1) % spec.frames : Math.min(spec.frames - 1, f0 + 1);
        rows.a = spec.start + f0;
        rows.b = spec.start + f1;
        rows.mix = framePos - Math.floor(framePos);
      }
      for (const layer of layers) {
        layer.begin();
        layer.pushZoned(IDENTITY, colors, rows);
        layer.end();
      }
    };
    pushCrowd();

    return {
      root,
      update: (dt) => {
        if (!playing) return;
        animTime += dt;
        pushCrowd();
      },
      updateLive: (next) => {
        if (next.raw || next.crowd.mountOnBody !== state.crowd.mountOnBody) return false;
        if (next.crowd.clip !== clip) animTime = 0;
        clip = next.crowd.clip;
        playing = next.crowd.playing;
        lookSeed = next.crowd.lookSeed;
        pushCrowd();
        return true;
      },
      dispose: () => {
        for (const l of layers) l.dispose();
        for (const g of geos) g.dispose();
        root.clear();
      },
    };
  }

  private async mountPersona(
    body: Persona["body"],
    slot: keyof Persona["wear"] | undefined,
    itemId: Persona["wear"][keyof Persona["wear"]] | undefined,
    state: ViewerModelState,
  ): Promise<MountedModel> {
    const kit = this.getPersonaKit();
    const persona: Persona = {
      ...defaultPersona(body),
      body,
      skin: state.persona.skin,
      hairColor: state.persona.hairColor,
      beardColor: state.persona.hairColor,
      topColor: state.persona.topColor,
      bottomColor: state.persona.bottomColor,
      wear: slot && itemId ? { [slot]: itemId } : {},
    };

    const root = new Group();
    if (!slot || !itemId || state.persona.mountOnBody) {
      const figure = new PersonaFigure(
        persona,
        { pose: "idle", detail: "full", idle: state.persona.clip },
        kit,
      );
      root.add(figure.root);
      await figure.ready;

      let playing = state.persona.playing;
      return {
        root,
        update: (dt) => {
          if (playing) figure.update(dt);
        },
        updateLive: (next) => {
          if (
            next.raw ||
            next.persona.mountOnBody !== state.persona.mountOnBody ||
            next.persona.clip !== state.persona.clip ||
            next.persona.skin !== state.persona.skin ||
            next.persona.hairColor !== state.persona.hairColor ||
            next.persona.topColor !== state.persona.topColor ||
            next.persona.bottomColor !== state.persona.bottomColor
          ) {
            return false;
          }
          playing = next.persona.playing;
          return true;
        },
        dispose: () => {
          figure.dispose();
          root.clear();
        },
      };
    }

    // Isolated garment / accessory (not mounted on body)
    const file = body === "female" && slot !== "beard" ? `${itemId}_f` : itemId;
    const source = await kit.model(file);
    if (source) {
      const cloned = cloneSkinned(source);
      resetRootOrigin(cloned);
      cloned.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        const authored = child.material as Material;
        child.material = kit.material(authored, meshTint(authored, slot, persona));
        child.castShadow = true;
        child.receiveShadow = true;
      });
      root.add(cloned);
    }

    return {
      root,
      dispose: () => root.clear(),
    };
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.unmount();
    this.controls.dispose();
    this.gridHelper.dispose();
    this.bboxHelper?.dispose();
    this.floorMesh.geometry.dispose();
    (this.floorMesh.material as Material).dispose();
    this.envTarget.dispose();
    this.personaKitCache?.dispose();
    this.animalClipBankCache?.dispose();
    this.shopTexturesCache?.map?.dispose();
    this.shopTexturesCache?.emissive?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
