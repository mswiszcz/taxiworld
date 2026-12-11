import {
  AIR_GRAVITY,
  CHAOS_PEDESTAL_LANDMARKS,
  CollisionWorld,
  TICK_DT,
  bridgeFromEditor,
  bridgeMidpoint,
  bridgeSpans,
  coinSites,
  isStreetPropExcluded,
  pickCityEvents,
  resolveChaosPedestal,
  type BlockadeProp,
  type CityData,
  type CityEvent,
  type CityId,
  type CityMood,
  type CoinSite,
  type Prop,
  type RampProp,
  type Vec2,
} from "@taxiworld/shared";
import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Plane,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  RingGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type Material,
} from "three";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { PODIUM_SLOTS, podiumKeepouts, resolvePodiumAnchor } from "../../game/podiumLayout.ts";
import { loadModel } from "../../render/assets.ts";
import { buildBridgesGeometry, buildRampsGeometry } from "../../render/cityGeometry.ts";
import { SpatialGrid } from "../../render/cityMath.ts";
import { CityView, type CityAssets } from "../../render/cityView.ts";
import { MOOD_VISUALS } from "../../render/moods.ts";
import { PassTimer } from "../../render/passTimer.ts";
import type { QualityProfile } from "../../render/quality.ts";
import type { ScatterItem } from "../../render/scatter.ts";
import { SMASHABLE_MODELS } from "../../render/smashables.ts";
import { Stage } from "../../render/stage.ts";
import {
  hazardTexture,
  parkRampDeckTexture,
  parkRampWallTexture,
  plazaRampDeckTexture,
  plazaRampWallTexture,
  speedBumpSignTexture,
  speedBumpTexture,
} from "../../render/textures.ts";
import { RainStreaks } from "../../render/vfx/rainStreaks.ts";
import { streetParticleBudget } from "../../render/vfx/streetEnvironment.ts";
import { readFrame } from "../cameraLook.ts";
import type { CameraParams } from "../cameraParams.ts";
import { lookStats } from "../lookMetrics.ts";
import { EditorCameraController } from "./cameraController.ts";
import { dressingStats, type CameraStats, type DressingStats, type Look } from "./cameraSession.ts";
import {
  EditorState,
  isBaseBridgeExcluded,
  isBasePropExcluded,
  snapAngleRad,
  snapPointToGrid,
  snapToNearestRoad,
} from "./state.ts";
import type { EditorLayer, EditorSelection, GizmoMode } from "./types.ts";

const round1 = (n: number): number => Math.round(n * 10) / 10;
const round2 = (n: number): number => Math.round(n * 100) / 100;

export interface OverlayCallbacks {
  onSelectionChange: () => void;
  onEditsChange: () => void;
  onCursorMove: (x: number, y: number, z: number) => void;
  onToast: (msg: string, ok?: boolean) => void;
}

export interface OverlaySceneOptions {
  cameraParams: CameraParams;
  dayEvents?: CityEvent[];
  visualCity?: CityData;
}

export class EditorOverlayScene {
  readonly stage: Stage;
  readonly camera: EditorCameraController;
  readonly transform: TransformControls;
  world: CollisionWorld;
  cityView: CityView;

  private readonly overlayRoot = new Group();
  private readonly gridRoot = new Group();
  private gridLines: LineSegments | null = null;
  private gridBuiltStep = 0;
  private readonly layerGroups = new Map<EditorLayer, Group>();
  private readonly gizmoTarget = new Object3D();
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly hitVec = new Vector3();
  private readonly hitPlane = new Plane(new Vector3(0, 1, 0), 0);

  private readonly basePropToCityViewIndex = new Map<number, number>();
  private lastBlockadeKey = "";
  private readonly scatterBoxCache = new Map<string, Box3>();
  private autoStreetGrid = new SpatialGrid<{ index: number; box: Box3 }>(32);

  private readonly rampMaterials: Material[];
  private readonly ownedTextures: { dispose(): void }[] = [];
  private readonly passTimer: PassTimer | undefined;
  private readonly dayEvents: CityEvent[];
  private readonly visualCity: CityData | undefined;
  private dressing: DressingStats;
  private moodRain: RainStreaks | undefined;
  private activeMood: CityMood | undefined;
  private overlaysVisible = true;
  private podiumSetModel: Object3D | undefined;
  private previewAutoEvents = false;
  private gizmoMode: GizmoMode = "translate";
  private scaleStart: { length: number; width: number; height: number } | null = null;
  private pointerDownPos: { x: number; y: number } | null = null;
  private autoCoinSites: CoinSite[] = [];
  private pickables: Object3D[] = [];
  private disposed = false;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly quality: QualityProfile,
    private readonly assets: CityAssets,
    readonly state: EditorState,
    private readonly callbacks: OverlayCallbacks,
    options: OverlaySceneOptions,
  ) {
    this.dayEvents = options.dayEvents ?? [];
    this.visualCity = options.visualCity;
    this.stage = new Stage(canvas, quality);
    this.passTimer = PassTimer.create(this.stage.renderer);
    if (this.passTimer) this.stage.measurePasses(this.passTimer);
    this.stage.setSky(assets.sky);
    this.camera = new EditorCameraController(canvas, this.stage.camera);

    const effective = state.effectiveCity();
    this.world = new CollisionWorld(effective);
    this.cityView = this.createCityView(effective);
    this.stage.scene.add(this.cityView.root);
    this.indexAutoStreetProps();
    this.syncCityViewSuppressedProps();
    this.dressing = dressingStats(this.cityView.root);
    if (options.cameraParams.mood) {
      this.setMood(options.cameraParams.mood);
    }
    this.stage.attachStaticShadow(
      this.cityView.staticShadow,
      () => this.cityView.bakeStaticShadows(this.stage.renderer, this.stage.scene),
      (cam) => this.cityView.cull(cam),
    );
    this.cityView.bakeStaticShadows(this.stage.renderer, this.stage.scene);

    const hazard = hazardTexture();
    const parkDeckTex = parkRampDeckTexture();
    const parkWallTex = parkRampWallTexture();
    const plazaDeckTex = plazaRampDeckTexture();
    const plazaWallTex = plazaRampWallTexture();
    const bumpDeckTex = speedBumpTexture();
    const bumpSignTex = speedBumpSignTexture();
    this.ownedTextures.push(
      hazard,
      parkDeckTex,
      parkWallTex,
      plazaDeckTex,
      plazaWallTex,
      bumpDeckTex,
      bumpSignTex,
    );
    this.rampMaterials = [
      new MeshStandardMaterial({ map: hazard, roughness: 0.6, side: DoubleSide }),
      new MeshStandardMaterial({ color: "#2E333E", roughness: 0.68, side: DoubleSide }),
      new MeshStandardMaterial({ map: parkDeckTex, roughness: 0.85, side: DoubleSide }),
      new MeshStandardMaterial({ map: parkWallTex, roughness: 0.88, side: DoubleSide }),
      new MeshStandardMaterial({ map: plazaDeckTex, roughness: 0.8, side: DoubleSide }),
      new MeshStandardMaterial({ map: plazaWallTex, roughness: 0.85, side: DoubleSide }),
      new MeshStandardMaterial({ map: bumpDeckTex, roughness: 0.72, side: DoubleSide }),
      new MeshStandardMaterial({ map: bumpSignTex, roughness: 0.45, side: DoubleSide }),
    ];

    this.stage.scene.add(this.gridRoot);
    this.stage.scene.add(this.overlayRoot);
    this.stage.scene.add(this.gizmoTarget);

    this.transform = new TransformControls(this.stage.camera, canvas);
    this.transform.setSize(0.85);
    this.stage.scene.add(this.transform.getHelper());
    this.camera.setGizmoDraggingGuard(
      () => this.transform.dragging || this.transform.axis !== null,
    );

    const layerIds: EditorLayer[] = [
      "ramps",
      "bumps",
      "props",
      "streetProps",
      "streetExclusions",
      "podium",
      "bridges",
      "orbs",
      "coins",
      "parcels",
      "events",
    ];
    for (const id of layerIds) {
      const group = new Group();
      group.name = `editor-layer-${id}`;
      this.layerGroups.set(id, group);
      this.overlayRoot.add(group);
    }

    this.camera.init(options.cameraParams);
    this.camera.applyToCamera(this.surfaceHeightAt);

    void loadModel("podium_set")
      .then((model) => {
        if (this.disposed) return;
        this.podiumSetModel = model;
        this.rebuildLayer("podium");
      })
      .catch(() => {});

    this.bindTransformEvents();
    this.bindPointerEvents();
    this.syncGridVisual();
    this.rebuildAllOverlays();
  }

  groundAt = (x: number, y: number): number => {
    return this.world.groundHeight(x, y);
  };

  surfaceHeightAt = (x: number, y: number): number => {
    return this.cityView.surface.surfaceHeight(x, y);
  };

  rampBaseGroundAt = (x: number, y: number): number => {
    const sample = this.world.groundAt(x, y);
    if (sample.onDeck) return this.cityView.surface.deckHeight(x, y) - 0.15;
    return this.cityView.surface.surfaceHeight(x, y) - this.cityView.sink.depth(x, y);
  };

  setMood(mood: CityMood): void {
    this.activeMood = mood;
    const visual = MOOD_VISUALS[mood];
    this.stage.setMood(visual);
    this.cityView.setMood(visual);

    const rainCount = streetParticleBudget(this.quality.name, false).rain;
    if (visual.rainIntensity > 0 && rainCount > 0) {
      if (!this.moodRain) {
        this.moodRain = new RainStreaks({ count: rainCount });
        this.stage.scene.add(this.moodRain.mesh);
      }
      this.moodRain.setIntensity(visual.rainIntensity);
    } else if (this.moodRain) {
      this.moodRain.setIntensity(0);
    }
  }

  setOverlaysVisible(visible: boolean): void {
    this.overlaysVisible = visible;
    this.transform.enabled = visible;
    this.transform.getHelper().visible = visible;
    this.syncGridVisual();
    this.syncLayerVisibility();
  }

  syncGridVisual(): void {
    const show = this.overlaysVisible && this.state.snap.showGrid;
    this.gridRoot.visible = show;
    if (!show) return;

    const step = this.state.snap.grid > 0 ? this.state.snap.grid : 2;
    if (this.gridBuiltStep === step && this.gridLines) return;

    if (this.gridLines) {
      this.gridLines.geometry.dispose();
      (this.gridLines.material as Material).dispose();
      this.gridRoot.remove(this.gridLines);
      this.gridLines = null;
    }

    const majorStep = step * 5;
    const half = Math.max(60, Math.min(240, majorStep * 8));
    const halfLines = Math.round(half / step);
    const totalLines = (halfLines * 2 + 1) * 2;
    const positions = new Float32Array(totalLines * 6);
    const colors = new Float32Array(totalLines * 6);

    const minorR = 0.58;
    const minorG = 0.64;
    const minorB = 0.72;
    const majorR = 0.22;
    const majorG = 0.74;
    const majorB = 0.97;

    let offset = 0;
    const pushSegment = (x0: number, z0: number, x1: number, z1: number, major: boolean): void => {
      positions[offset] = x0;
      positions[offset + 1] = 0;
      positions[offset + 2] = z0;
      positions[offset + 3] = x1;
      positions[offset + 4] = 0;
      positions[offset + 5] = z1;

      const r = major ? majorR : minorR;
      const g = major ? majorG : minorG;
      const b = major ? majorB : minorB;
      colors[offset] = r;
      colors[offset + 1] = g;
      colors[offset + 2] = b;
      colors[offset + 3] = r;
      colors[offset + 4] = g;
      colors[offset + 5] = b;
      offset += 6;
    };

    const extent = halfLines * step;
    for (let i = -halfLines; i <= halfLines; i++) {
      const coord = i * step;
      const isMajor = i % 5 === 0;
      pushSegment(-extent, coord, extent, coord, isMajor);
      pushSegment(coord, -extent, coord, extent, isMajor);
    }

    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
    const mat = new LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.gridLines = new LineSegments(geo, mat);
    this.gridLines.frustumCulled = false;
    this.gridRoot.add(this.gridLines);
    this.gridBuiltStep = step;
  }

  look(): Look {
    this.renderFrame(0, performance.now() / 1000);
    return lookStats(readFrame(this.stage.renderer));
  }

  stats(): CameraStats {
    return {
      calls: this.stage.renderer.info.render.calls,
      triangles: this.stage.renderer.info.render.triangles,
      dressing: this.dressing,
      fxInstances: 0,
      fxMeshes: [],
      fxPools: [],
      gpu: this.passTimer?.times,
    };
  }

  setPreviewAutoEvents(on: boolean): void {
    this.previewAutoEvents = on;
    this.rebuildLayer("events");
  }

  setGizmoMode(mode: GizmoMode): void {
    this.gizmoMode = mode;
    this.transform.setMode(mode);
    this.syncGizmoAxes();
  }

  syncLayerVisibility(): void {
    for (const [id, group] of this.layerGroups) {
      const layerShown = this.state.visibleLayers.has(id);
      if (id === "ramps" || id === "bumps" || id === "props" || id === "streetProps") {
        group.visible = layerShown;
        group.traverse((obj) => {
          if (obj.userData.editorOverlayOnly) {
            obj.visible = this.overlaysVisible;
          }
        });
      } else {
        group.visible = this.overlaysVisible && layerShown;
      }
    }
    this.collectPickables();
  }

  rebuildCityView(): void {
    const effective = this.state.effectiveCity();
    this.stage.scene.remove(this.cityView.root);
    this.cityView.dispose();
    this.world = new CollisionWorld(effective);
    this.cityView = this.createCityView(effective);
    this.indexAutoStreetProps();
    this.syncCityViewSuppressedProps();
    if (this.activeMood) {
      this.cityView.setMood(MOOD_VISUALS[this.activeMood]);
    }
    this.stage.scene.add(this.cityView.root);
    this.dressing = dressingStats(this.cityView.root);
    this.stage.attachStaticShadow(
      this.cityView.staticShadow,
      () => this.cityView.bakeStaticShadows(this.stage.renderer, this.stage.scene),
      (cam) => this.cityView.cull(cam),
    );
    this.cityView.bakeStaticShadows(this.stage.renderer, this.stage.scene);
    this.rebuildAllOverlays();
  }

  rebuildAllOverlays(): void {
    this.syncCityViewSuppressedProps();
    for (const id of this.layerGroups.keys()) {
      this.rebuildLayer(id, false);
    }
    this.syncLayerVisibility();
    this.syncSelectionGizmo();
  }

  rebuildLayer(layer: EditorLayer, refreshPickables = true): void {
    const group = this.layerGroups.get(layer);
    if (!group) return;
    if (layer === "props" || layer === "streetProps" || layer === "streetExclusions") {
      this.syncCityViewSuppressedProps();
    }
    this.clearGroup(group);

    switch (layer) {
      case "ramps":
        this.buildRampLayer(group, false);
        break;
      case "bumps":
        this.buildRampLayer(group, true);
        break;
      case "props":
        this.buildSmashableLayer(group);
        break;
      case "streetProps":
        this.buildStreetPropsLayer(group);
        break;
      case "streetExclusions":
        this.buildStreetExclusionsLayer(group);
        break;
      case "podium":
        this.buildPodiumLayer(group);
        break;
      case "bridges":
        this.buildBridgesLayer(group);
        break;
      case "orbs":
        this.buildOrbsLayer(group);
        break;
      case "coins":
        this.buildCoinsLayer(group);
        break;
      case "parcels":
        this.buildParcelsLayer(group);
        break;
      case "events":
        this.buildEventsLayer(group);
        break;
    }

    if (refreshPickables) {
      this.syncLayerVisibility();
    }
  }

  syncSelectionGizmo(): void {
    const sel = this.state.selection;
    if (!sel || this.state.tool.mode !== "select") {
      this.transform.detach();
      return;
    }

    const pose = this.editableGizmoPose(sel);
    if (!pose) {
      this.transform.detach();
      return;
    }
    this.gizmoTarget.position.set(pose.x, pose.z, -pose.y);
    this.gizmoTarget.rotation.set(0, pose.rotY, 0);
    this.gizmoTarget.scale.set(1, 1, 1);
    this.transform.attach(this.gizmoTarget);
    this.transform.setMode(this.gizmoMode);
    this.syncGizmoAxes();
  }

  focusSelected(): void {
    const sel = this.state.selection;
    if (sel?.kind === "autoStreetProp") {
      const item = this.getAutoStreetItem(sel.index);
      if (!item) return;
      this.camera.focusOn(
        item.position[0],
        item.position[1],
        this.getAutoStreetHeight(sel.index),
        this.surfaceHeightAt,
      );
      return;
    }
    const pose = this.state.selectionPose(this.state.effectiveCity(), this.world);
    if (!pose) return;
    this.camera.focusOn(pose.position[0], pose.position[1], pose.height, this.surfaceHeightAt);
  }

  renderFrame(dt: number, nowSec = performance.now() / 1000): void {
    const focus = this.camera.step(dt, this.surfaceHeightAt);
    this.stage.focus(focus);
    if (this.gridRoot.visible) {
      const step = this.state.snap.grid > 0 ? this.state.snap.grid : 2;
      const majorStep = step * 5;
      const selPos =
        this.state.selection?.kind === "autoStreetProp"
          ? this.getAutoStreetItem(this.state.selection.index)?.position
          : this.state.selection
            ? this.state.selectionPose(this.state.effectiveCity(), this.world)?.position
            : undefined;
      const ax = selPos ? selPos[0] : focus.x;
      const ay = selPos ? selPos[1] : -focus.z;
      const snapX = Math.round(ax / majorStep) * majorStep;
      const snapY = Math.round(ay / majorStep) * majorStep;
      const gridY = this.groundAt(ax, ay) + 0.08;
      this.gridRoot.position.set(snapX, gridY, -snapY);
    }
    if (this.moodRain) {
      this.moodRain.update(
        nowSec,
        focus.x,
        focus.y,
        focus.z,
        this.world.groundHeight(focus.x, -focus.z),
      );
    }
    this.cityView.animate(nowSec, this.stage.camera.position);
    this.cityView.cull(this.stage.camera);
    this.stage.render();
  }

  dispose(): void {
    this.disposed = true;
    this.camera.dispose();
    this.transform.dispose();
    this.moodRain?.dispose();
    if (this.gridLines) {
      this.gridLines.geometry.dispose();
      (this.gridLines.material as Material).dispose();
    }
    for (const group of this.layerGroups.values()) {
      this.clearGroup(group);
    }
    for (const mat of this.rampMaterials) mat.dispose();
    for (const tex of this.ownedTextures) tex.dispose();
    this.cityView.dispose();
    this.stage.dispose();
  }

  private static blockadesKey(blockades: readonly BlockadeProp[]): string {
    return blockades
      .map((b) => `${b.position[0]},${b.position[1]},${b.heading},${b.width}`)
      .join(";");
  }

  private activeBlockades(): BlockadeProp[] {
    const out: BlockadeProp[] = [];
    for (const prop of this.state.baseCity.props) {
      if (
        prop.kind === "blockade" &&
        !prop.editorId &&
        !isBasePropExcluded(prop, this.state.edits)
      ) {
        out.push(prop);
      }
    }
    for (const prop of this.state.edits.addProps) {
      if (prop.kind === "blockade") out.push(prop);
    }
    return out;
  }

  private createCityView(city: CityData): CityView {
    this.basePropToCityViewIndex.clear();
    const viewProps: Prop[] = [];
    this.state.baseCity.props.forEach((prop, baseIdx) => {
      if (prop.editorId || prop.kind === "ramp" || prop.kind === "blockade") return;
      this.basePropToCityViewIndex.set(baseIdx, viewProps.length);
      viewProps.push(prop);
    });
    const activeBlockades = this.activeBlockades();
    viewProps.push(...activeBlockades);
    this.lastBlockadeKey = EditorOverlayScene.blockadesKey(activeBlockades);
    const cityForView: CityData = { ...city, props: viewProps };
    delete cityForView.streetProps;
    const visualForView = this.visualCity ? { ...this.visualCity } : undefined;
    if (visualForView) {
      delete visualForView.streetProps;
    }
    const viewWorld = new CollisionWorld(cityForView);
    return new CityView(
      cityForView,
      viewWorld,
      this.assets,
      this.quality,
      this.stage.renderer.capabilities.maxTextureSize,
      this.dayEvents,
      true,
      { ownsAssets: false, ...(visualForView ? { visualCity: visualForView } : {}) },
    );
  }

  syncCityViewSuppressedProps(): void {
    for (const [baseIdx, viewIdx] of this.basePropToCityViewIndex) {
      const prop = this.state.baseCity.props[baseIdx];
      if (!prop) continue;
      this.cityView.setPropBroken(viewIdx, isBasePropExcluded(prop, this.state.edits));
    }
    const activeBlockades = this.activeBlockades();
    const key = EditorOverlayScene.blockadesKey(activeBlockades);
    if (key !== this.lastBlockadeKey) {
      this.lastBlockadeKey = key;
      this.cityView.rebuildDeadEndStrips(
        { ...this.state.baseCity, props: activeBlockades },
        this.dayEvents,
      );
    }
    const excludes = this.state.edits.streetProps.exclude;
    const items = this.cityView.streetLife.items;
    for (let id = 0; id < items.length; id++) {
      this.cityView.streetLife.setBroken(id, isStreetPropExcluded(items[id]!, excludes));
    }
  }

  getAutoStreetItem(index: number): ScatterItem | undefined {
    return this.cityView.streetLife.items[index];
  }

  getAutoStreetHeight(index: number): number {
    const pos = this.cityView.streetLife.placementPosition(index);
    if (pos) return pos.y;
    const item = this.getAutoStreetItem(index);
    return item ? this.groundAt(item.position[0], item.position[1]) : 0;
  }

  private indexAutoStreetProps(): void {
    this.autoStreetGrid = new SpatialGrid(32);
    const items = this.cityView.streetLife.items;
    const fallbackBox = new Box3(new Vector3(-0.6, 0, -0.6), new Vector3(0.6, 2.0, 0.6));
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      const pos = this.cityView.streetLife.placementPosition(i);
      if (!pos) continue;
      let local = this.scatterBoxCache.get(item.kind);
      if (!local) {
        const model = this.assets.models.get(item.kind);
        local = model ? new Box3().setFromObject(model) : fallbackBox.clone();
        if (local.isEmpty()) local.copy(fallbackBox);
        this.scatterBoxCache.set(item.kind, local);
      }
      const size = this.cityView.streetLife.sizeOf(i);
      const pad = 0.25;
      const rx = Math.max(
        0.55,
        Math.max(Math.abs(local.min.x), Math.abs(local.max.x)) * size + pad,
      );
      const rz = Math.max(
        0.55,
        Math.max(Math.abs(local.min.z), Math.abs(local.max.z)) * size + pad,
      );
      const r = Math.max(rx, rz);
      const hMin = local.min.y * size;
      const hMax = Math.max(hMin + 1.0, local.max.y * size + 0.15);
      const box = new Box3(
        new Vector3(pos.x - r, pos.y + hMin, pos.z - r),
        new Vector3(pos.x + r, pos.y + hMax, pos.z + r),
      );
      this.autoStreetGrid.insertBox(pos.x - r, -pos.z - r, pos.x + r, -pos.z + r, {
        index: i,
        box,
      });
    }
  }

  private pickAutoStreetProp(maxDist: number): { index: number; distance: number } | null {
    const limit = Math.min(220, maxDist);
    const seen = new Set<number>();
    const hitPoint = new Vector3();
    let best: { index: number; distance: number } | null = null;
    const ray = this.raycaster.ray;
    for (let d = 0; d <= limit; d += 24) {
      const wx = ray.origin.x + ray.direction.x * d;
      const wy = -(ray.origin.z + ray.direction.z * d);
      this.autoStreetGrid.forEachNear(wx, wy, 20, (entry) => {
        if (seen.has(entry.index)) return;
        seen.add(entry.index);
        if (this.cityView.streetLife.isBroken(entry.index)) return;
        if (!ray.intersectBox(entry.box, hitPoint)) return;
        const dist = hitPoint.distanceTo(ray.origin);
        if (dist < (best?.distance ?? limit)) {
          best = { index: entry.index, distance: dist };
        }
      });
    }
    return best;
  }

  private syncGizmoAxes(): void {
    const sel = this.state.selection;
    if (!sel) return;
    if (this.gizmoMode === "rotate") {
      this.transform.showX = false;
      this.transform.showZ = false;
      this.transform.showY = true;
      return;
    }
    if (this.gizmoMode === "scale") {
      const prop =
        sel.kind === "addProp"
          ? this.state.edits.addProps.find((p) => p.editorId === sel.editorId)
          : sel.kind === "autoProp"
            ? this.state.baseCity.props[sel.index]
            : undefined;
      if (prop?.kind === "ramp") {
        this.transform.showX = prop.style !== "bump";
        this.transform.showY = true;
        this.transform.showZ = true;
      } else {
        this.transform.showX = false;
        this.transform.showY = false;
        this.transform.showZ = false;
      }
      return;
    }
    this.transform.showX = true;
    this.transform.showZ = true;
    const allowY =
      (sel.kind === "orb" &&
        Boolean(this.state.edits.orbSpawns.find((o) => o.editorId === sel.editorId)?.airborne)) ||
      !this.state.snap.ground;
    this.transform.showY = allowY;
  }

  private editableGizmoPose(
    sel: EditorSelection,
  ): { x: number; y: number; z: number; rotY: number } | null {
    const edits = this.state.edits;
    switch (sel.kind) {
      case "addProp": {
        const prop = edits.addProps.find((p) => p.editorId === sel.editorId);
        if (!prop) return null;
        return {
          x: prop.position[0],
          y: prop.position[1],
          z:
            prop.kind === "ramp"
              ? this.rampBaseGroundAt(prop.position[0], prop.position[1])
              : this.groundAt(prop.position[0], prop.position[1]),
          rotY: prop.heading,
        };
      }
      case "autoProp": {
        const prop = this.state.baseCity.props[sel.index];
        if (!prop || prop.editorId || isBasePropExcluded(prop, edits)) return null;
        return {
          x: prop.position[0],
          y: prop.position[1],
          z:
            prop.kind === "ramp"
              ? this.rampBaseGroundAt(prop.position[0], prop.position[1])
              : this.groundAt(prop.position[0], prop.position[1]),
          rotY: prop.heading,
        };
      }
      case "bridgeVertex": {
        const bridge = edits.addBridges.find((b) => b.editorId === sel.editorId);
        const pt = bridge?.points[sel.vertexIndex];
        if (!pt) return null;
        return { x: pt[0], y: pt[1], z: this.groundAt(pt[0], pt[1]) + 0.4, rotY: 0 };
      }
      case "addBridge": {
        const bridge = edits.addBridges.find((b) => b.editorId === sel.editorId);
        if (!bridge) return null;
        const mid = bridgeMidpoint(bridge.points);
        return { x: mid[0], y: mid[1], z: this.groundAt(mid[0], mid[1]) + 0.4, rotY: 0 };
      }
      case "streetAdd": {
        const item = edits.streetProps.add.find((p) => p.editorId === sel.editorId);
        if (!item) return null;
        return {
          x: item.position[0],
          y: item.position[1],
          z: this.groundAt(item.position[0], item.position[1]),
          rotY: item.heading,
        };
      }
      case "autoStreetProp": {
        const item = this.getAutoStreetItem(sel.index);
        if (!item || this.cityView.streetLife.isBroken(sel.index)) return null;
        return {
          x: item.position[0],
          y: item.position[1],
          z: this.getAutoStreetHeight(sel.index),
          rotY: item.heading,
        };
      }
      case "streetExclude": {
        const zone = edits.streetProps.exclude.find((p) => p.editorId === sel.editorId);
        if (!zone) return null;
        return {
          x: zone.position[0],
          y: zone.position[1],
          z: this.groundAt(zone.position[0], zone.position[1]),
          rotY: 0,
        };
      }
      case "podium": {
        if (!edits.podium) return null;
        const heading = edits.podium.heading ?? 0;
        return {
          x: edits.podium.position[0],
          y: edits.podium.position[1],
          z: this.groundAt(edits.podium.position[0], edits.podium.position[1]),
          rotY: Math.atan2(-Math.cos(heading), Math.sin(heading)),
        };
      }
      case "orb": {
        const orb = edits.orbSpawns.find((o) => o.editorId === sel.editorId);
        if (!orb) return null;
        return {
          x: orb.position[0],
          y: orb.position[1],
          z: orb.height ?? this.groundAt(orb.position[0], orb.position[1]) + 3.2,
          rotY: 0,
        };
      }
      case "coin": {
        const coin = edits.coinSpawns.manual.find((c) => c.editorId === sel.editorId);
        if (!coin) return null;
        return {
          x: coin.position[0],
          y: coin.position[1],
          z: this.groundAt(coin.position[0], coin.position[1]) + 0.4,
          rotY: coin.heading,
        };
      }
      case "parcel": {
        const parcel = edits.parcelSpawns.manual.find((p) => p.editorId === sel.editorId);
        if (!parcel) return null;
        return {
          x: parcel.position[0],
          y: parcel.position[1],
          z: this.groundAt(parcel.position[0], parcel.position[1]) + 0.8,
          rotY: 0,
        };
      }
      case "event": {
        const ev = edits.eventSpawns.manual.find((e) => e.editorId === sel.editorId);
        if (!ev) return null;
        return {
          x: ev.position[0],
          y: ev.position[1],
          z: this.groundAt(ev.position[0], ev.position[1]) + 0.15,
          rotY: ev.heading,
        };
      }
      default:
        return null;
    }
  }

  private bindTransformEvents(): void {
    this.transform.addEventListener("dragging-changed", (event) => {
      const dragging = Boolean((event as unknown as { value: boolean }).value);
      if (dragging) {
        this.state.beginEdit();
        if (this.state.selection?.kind === "autoProp") {
          this.state.promoteAutoPropToEdit(this.state.selection.index, true);
          this.syncCityViewSuppressedProps();
          this.rebuildLayer("props");
        } else if (this.state.selection?.kind === "autoStreetProp") {
          const item = this.getAutoStreetItem(this.state.selection.index);
          if (item) {
            this.state.promoteAutoStreetPropToEdit(item, true);
            this.syncCityViewSuppressedProps();
            this.rebuildLayer("streetProps");
            this.rebuildLayer("streetExclusions");
          }
        }
        this.scaleStart = null;
        if (this.gizmoMode === "scale" && this.state.selection?.kind === "addProp") {
          const id = this.state.selection.editorId;
          const prop = this.state.edits.addProps.find((p) => p.editorId === id);
          if (prop?.kind === "ramp") {
            this.scaleStart = { length: prop.length, width: prop.width, height: prop.height };
          }
        }
      } else {
        this.gizmoTarget.scale.set(1, 1, 1);
        this.scaleStart = null;
        this.state.endEdit();
        this.syncSelectionGizmo();
        this.callbacks.onEditsChange();
      }
    });

    this.transform.addEventListener("objectChange", () => {
      const sel = this.state.selection;
      if (!sel) return;
      if (this.gizmoMode === "scale" && this.scaleStart && sel.kind === "addProp") {
        const prop = this.state.edits.addProps.find((p) => p.editorId === sel.editorId);
        if (prop?.kind === "ramp") {
          const isBump = prop.style === "bump";
          const updated = this.state.updateRampDimensions(
            sel,
            {
              ...(isBump
                ? {}
                : { length: round1(this.scaleStart.length * this.gizmoTarget.scale.x) }),
              height: round2(this.scaleStart.height * this.gizmoTarget.scale.y),
              width: round1(this.scaleStart.width * this.gizmoTarget.scale.z),
            },
            true,
          );
          if (updated) {
            this.rebuildLayer(updated.style === "bump" ? "bumps" : "ramps");
            this.callbacks.onEditsChange();
          }
        }
        return;
      }
      const rawX = this.gizmoTarget.position.x;
      const rawY = -this.gizmoTarget.position.z;
      const rawZ = this.gizmoTarget.position.y;
      let [nx, ny] = snapPointToGrid([rawX, rawY], this.state.snap.grid);
      let heading = snapAngleRad(this.gizmoTarget.rotation.y, this.state.snap.rotateDeg);

      if (this.gizmoMode === "translate" && this.state.snap.road) {
        const hit = snapToNearestRoad(this.state.effectiveCity(), [nx, ny], 20);
        if (hit) {
          [nx, ny] = hit.position;
          heading = hit.heading;
          this.gizmoTarget.position.set(nx, this.groundAt(nx, ny), -ny);
          this.gizmoTarget.rotation.y = heading;
        }
      } else {
        if (this.gizmoMode === "translate") {
          this.gizmoTarget.position.set(nx, rawZ, -ny);
        }
        if (this.gizmoMode === "rotate" && sel.kind !== "podium") {
          this.gizmoTarget.rotation.y = heading;
        }
      }

      let rebuildTarget: EditorLayer | null = null;
      this.state.mutateInPlace((draft) => {
        switch (sel.kind) {
          case "addProp": {
            const prop = draft.addProps.find((p) => p.editorId === sel.editorId);
            if (!prop) return;
            prop.position = [round1(nx), round1(ny)];
            prop.heading = heading;
            rebuildTarget =
              prop.kind === "ramp" ? (prop.style === "bump" ? "bumps" : "ramps") : "props";
            break;
          }
          case "bridgeVertex": {
            const bridge = draft.addBridges.find((b) => b.editorId === sel.editorId);
            if (!bridge || !bridge.points[sel.vertexIndex]) return;
            bridge.points[sel.vertexIndex] = [round1(nx), round1(ny)];
            rebuildTarget = "bridges";
            break;
          }
          case "addBridge": {
            const bridge = draft.addBridges.find((b) => b.editorId === sel.editorId);
            if (!bridge) return;
            const prevMid = bridgeMidpoint(bridge.points);
            const dx = nx - prevMid[0];
            const dy = ny - prevMid[1];
            bridge.points = bridge.points.map(([px, py]) => [round1(px + dx), round1(py + dy)]);
            rebuildTarget = "bridges";
            break;
          }
          case "streetAdd": {
            const item = draft.streetProps.add.find((p) => p.editorId === sel.editorId);
            if (!item) return;
            item.position = [round1(nx), round1(ny)];
            item.heading = heading;
            rebuildTarget = "streetProps";
            break;
          }
          case "streetExclude": {
            const zone = draft.streetProps.exclude.find((p) => p.editorId === sel.editorId);
            if (!zone) return;
            zone.position = [round1(nx), round1(ny)];
            rebuildTarget = "streetExclusions";
            break;
          }
          case "podium": {
            if (!draft.podium) return;
            draft.podium.position = [round1(nx), round1(ny)];
            if (this.gizmoMode === "rotate") {
              const rawHeading = Math.atan2(
                Math.cos(this.gizmoTarget.rotation.y),
                -Math.sin(this.gizmoTarget.rotation.y),
              );
              const snappedHeading = snapAngleRad(rawHeading, this.state.snap.rotateDeg);
              draft.podium.heading = snappedHeading;
              delete draft.podium.lookAt;
              this.gizmoTarget.rotation.y = Math.atan2(
                -Math.cos(snappedHeading),
                Math.sin(snappedHeading),
              );
            }
            rebuildTarget = "podium";
            break;
          }
          case "orb": {
            const orb = draft.orbSpawns.find((o) => o.editorId === sel.editorId);
            if (!orb) return;
            orb.position = [round1(nx), round1(ny)];
            if (orb.airborne || !this.state.snap.ground) {
              orb.height = round1(rawZ);
            }
            rebuildTarget = "orbs";
            break;
          }
          case "coin": {
            const coin = draft.coinSpawns.manual.find((c) => c.editorId === sel.editorId);
            if (!coin) return;
            coin.position = [round1(nx), round1(ny)];
            coin.heading = heading;
            rebuildTarget = "coins";
            break;
          }
          case "parcel": {
            const parcel = draft.parcelSpawns.manual.find((p) => p.editorId === sel.editorId);
            if (!parcel) return;
            parcel.position = [round1(nx), round1(ny)];
            rebuildTarget = "parcels";
            break;
          }
          case "event": {
            const ev = draft.eventSpawns.manual.find((e) => e.editorId === sel.editorId);
            if (!ev) return;
            ev.position = [round1(nx), round1(ny)];
            ev.heading = heading;
            rebuildTarget = "events";
            break;
          }
        }
      });

      if (rebuildTarget) {
        this.rebuildLayer(rebuildTarget);
        this.callbacks.onEditsChange();
      }
    });
  }

  private bindPointerEvents(): void {
    this.canvas.addEventListener("pointerdown", (event) => {
      if (event.button === 0 && !event.altKey) {
        this.pointerDownPos = { x: event.clientX, y: event.clientY };
      } else {
        this.pointerDownPos = null;
      }
    });

    this.canvas.addEventListener("pointermove", (event) => {
      const worldPt = this.raycastWorldPoint(event.clientX, event.clientY);
      if (worldPt) {
        this.callbacks.onCursorMove(worldPt[0], worldPt[1], this.groundAt(worldPt[0], worldPt[1]));
      }
    });

    this.canvas.addEventListener("pointerup", (event) => {
      if (!this.overlaysVisible) {
        this.pointerDownPos = null;
        return;
      }
      if (event.button !== 0 || event.altKey || this.transform.dragging) return;
      if (!this.pointerDownPos) return;
      const dist = Math.hypot(
        event.clientX - this.pointerDownPos.x,
        event.clientY - this.pointerDownPos.y,
      );
      this.pointerDownPos = null;
      if (dist > 5) return;

      if (this.state.tool.mode === "place") {
        const hit = this.raycastWorldPoint(event.clientX, event.clientY);
        if (!hit) return;
        this.handlePlaceClick(hit, event.shiftKey);
        return;
      }

      this.handleSelectClick(event.clientX, event.clientY);
    });
  }

  private raycastWorldPoint(clientX: number, clientY: number): Vec2 | null {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, this.stage.camera);
    const hits = this.raycaster.intersectObject(this.cityView.root, true);
    if (hits.length > 0) {
      const p = hits[0]!.point;
      return [p.x, -p.z];
    }
    this.hitPlane.constant = 0;
    if (this.raycaster.ray.intersectPlane(this.hitPlane, this.hitVec)) {
      return [this.hitVec.x, -this.hitVec.z];
    }
    return null;
  }

  private handlePlaceClick(rawPoint: Vec2, keepTool: boolean): void {
    if (this.state.tool.mode !== "place") return;
    const preset = this.state.tool.preset;
    let [x, y] = snapPointToGrid(rawPoint, this.state.snap.grid);
    let heading = snapAngleRad((this.camera.params.yaw * Math.PI) / 180, this.state.snap.rotateDeg);
    let roadWidth = 8;
    let streetName: string | undefined;

    const autoRoadSnap =
      this.state.snap.road || preset.category === "bump" || preset.category === "event";
    if (autoRoadSnap) {
      const roadHit = snapToNearestRoad(this.state.effectiveCity(), [x, y], 22);
      if (roadHit) {
        [x, y] = roadHit.position;
        heading = roadHit.heading;
        roadWidth = roadHit.width;
        streetName = roadHit.name;
      }
    }

    switch (preset.category) {
      case "ramp":
        this.state.addRamp([x, y], heading, preset.style);
        this.rebuildLayer("ramps");
        break;
      case "bump":
        this.state.addSpeedBump([x, y], heading, roadWidth);
        this.rebuildLayer("bumps");
        break;
      case "smashable":
        this.state.addSmashableProp([x, y], heading, preset.propKind);
        this.rebuildLayer("props");
        break;
      case "streetProp":
        this.state.addStreetProp([x, y], heading, preset.propKind);
        this.rebuildLayer("streetProps");
        break;
      case "streetExclusion":
        this.state.addStreetExclusion([x, y], preset.radius);
        this.rebuildLayer("streetExclusions");
        break;
      case "bridge":
        this.state.bridgeDraft.push([round1(x), round1(y)]);
        this.rebuildLayer("bridges");
        this.callbacks.onEditsChange();
        this.callbacks.onToast(
          `Bridge point ${this.state.bridgeDraft.length} placed — click more or press Enter to finish`,
        );
        return;
      case "podium":
        this.state.setPodium({ position: [x, y], heading });
        this.rebuildLayer("podium");
        break;
      case "orb":
        this.state.addOrbSpawn([x, y]);
        this.rebuildLayer("orbs");
        break;
      case "coin":
        this.state.addCoinSpawn([x, y], heading, preset.shape, preset.siteKind);
        this.rebuildLayer("coins");
        break;
      case "parcel":
        this.state.addParcelSpawn([x, y]);
        this.rebuildLayer("parcels");
        break;
      case "event":
        this.state.addEventSpawn([x, y], heading, preset.eventKind, roadWidth, streetName);
        this.rebuildLayer("events");
        break;
    }

    if (!keepTool) {
      this.state.tool = { mode: "select" };
    }
    this.syncSelectionGizmo();
    this.callbacks.onSelectionChange();
    this.callbacks.onEditsChange();
  }

  private handleSelectClick(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, this.stage.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, true);
    let overlayPick: { selection: EditorSelection; distance: number } | null = null;

    for (const hit of hits) {
      let cur: Object3D | null = hit.object;
      while (cur) {
        if (cur.userData.autoParcelInstanced && hit.instanceId !== undefined) {
          overlayPick = {
            selection: { kind: "autoParcel", spawnIndex: hit.instanceId },
            distance: hit.distance,
          };
          break;
        }
        if (cur.userData.autoCoinInstanced && hit.instanceId !== undefined) {
          const site = this.autoCoinSites[hit.instanceId];
          if (site) {
            overlayPick = {
              selection: { kind: "autoCoin", siteIndex: site.index },
              distance: hit.distance,
            };
            break;
          }
        }
        if (cur.userData.selection) {
          overlayPick = {
            selection: cur.userData.selection as EditorSelection,
            distance: hit.distance,
          };
          break;
        }
        cur = cur.parent;
      }
      if (overlayPick) break;
    }

    const streetPick = this.state.visibleLayers.has("streetProps")
      ? this.pickAutoStreetProp(overlayPick ? overlayPick.distance : 220)
      : null;

    if (streetPick && (!overlayPick || streetPick.distance < overlayPick.distance)) {
      this.state.selection = { kind: "autoStreetProp", index: streetPick.index };
      this.syncSelectionGizmo();
      this.rebuildLayer("streetProps");
      this.callbacks.onSelectionChange();
      return;
    }

    if (overlayPick) {
      const prevWasAutoStreet = this.state.selection?.kind === "autoStreetProp";
      this.state.selection = overlayPick.selection;
      this.syncSelectionGizmo();
      if (prevWasAutoStreet) this.rebuildLayer("streetProps");
      this.callbacks.onSelectionChange();
      return;
    }

    if (this.state.selection !== null) {
      const prevWasAutoStreet = this.state.selection.kind === "autoStreetProp";
      this.state.selection = null;
      this.syncSelectionGizmo();
      if (prevWasAutoStreet) this.rebuildLayer("streetProps");
      this.callbacks.onSelectionChange();
    }
  }

  getAutoCoinAnchor(siteIndex: number): Vec2 | undefined {
    return this.autoCoinSites.find((s) => s.index === siteIndex)?.anchor;
  }

  private collectPickables(): void {
    this.pickables = [];
    for (const group of this.layerGroups.values()) {
      if (!group.visible) continue;
      group.traverse((obj) => {
        if (
          obj.userData.selection ||
          obj.userData.autoParcelInstanced ||
          obj.userData.autoCoinInstanced
        ) {
          this.pickables.push(obj);
        }
      });
    }
  }

  private buildRampLayer(group: Group, bumpsOnly: boolean): void {
    const isTarget = (prop: Prop): prop is RampProp =>
      prop.kind === "ramp" && (bumpsOnly ? prop.style === "bump" : prop.style !== "bump");

    const edited = this.state.edits.addProps.filter(
      (prop): prop is RampProp & { editorId: string } => isTarget(prop),
    );
    const baseEntries: { prop: RampProp; index: number; excluded: boolean }[] = [];
    this.state.baseCity.props.forEach((prop, index) => {
      if (prop.editorId || !isTarget(prop)) return;
      baseEntries.push({
        prop,
        index,
        excluded: isBasePropExcluded(prop, this.state.edits),
      });
    });

    const activeRamps: RampProp[] = [
      ...baseEntries.filter((entry) => !entry.excluded).map((entry) => entry.prop),
      ...edited,
    ];
    if (activeRamps.length > 0) {
      const geo = buildRampsGeometry(activeRamps, (x, y) => this.rampBaseGroundAt(x, y));
      if (geo) {
        const mesh = new Mesh(geo, this.rampMaterials);
        this.markOwnedGeo(mesh);
        group.add(mesh);
      }
    }

    const proxyMat = this.ownedMat(
      new MeshBasicMaterial({
        color: bumpsOnly ? "#f97316" : "#fbbf24",
        wireframe: true,
        transparent: true,
        opacity: 0.45,
      }),
    );
    const autoProxyMat = this.ownedMat(
      new MeshBasicMaterial({
        color: "#94a3b8",
        wireframe: true,
        transparent: true,
        opacity: 0.25,
      }),
    );
    const excludedMat = this.ownedMat(
      new MeshBasicMaterial({ color: "#ef4444", wireframe: true, transparent: true, opacity: 0.7 }),
    );

    const addBoxProxy = (ramp: RampProp, mat: Material, selection: EditorSelection): void => {
      const geo = new BoxGeometry(ramp.length, Math.max(0.5, ramp.height), ramp.width);
      const mesh = new Mesh(geo, mat);
      const z = this.rampBaseGroundAt(ramp.position[0], ramp.position[1]);
      mesh.position.set(ramp.position[0], z + Math.max(0.5, ramp.height) / 2, -ramp.position[1]);
      mesh.rotation.y = ramp.heading;
      mesh.userData.selection = selection;
      mesh.userData.ownedGeo = true;
      mesh.userData.editorOverlayOnly = true;
      group.add(mesh);
    };

    for (const ramp of edited) {
      addBoxProxy(ramp, proxyMat, { kind: "addProp", editorId: ramp.editorId });
      if (
        this.state.selection?.kind === "addProp" &&
        this.state.selection.editorId === ramp.editorId
      ) {
        this.addFlightTrajectory(group, ramp);
      }
    }

    for (const { prop, index, excluded } of baseEntries) {
      addBoxProxy(prop, excluded ? excludedMat : autoProxyMat, { kind: "autoProp", index });
      if (
        !excluded &&
        this.state.selection?.kind === "autoProp" &&
        this.state.selection.index === index
      ) {
        this.addFlightTrajectory(group, prop);
      }
    }
  }

  private addFlightTrajectory(group: Group, ramp: RampProp): void {
    const cos = Math.cos(ramp.heading);
    const sin = Math.sin(ramp.heading);
    const half = ramp.length / 2;
    const isBump = ramp.style === "bump";
    const launchX = isBump ? ramp.position[0] : ramp.position[0] + cos * half;
    const launchY = isBump ? ramp.position[1] : ramp.position[1] + sin * half;
    const tailX = ramp.position[0] - cos * half;
    const tailY = ramp.position[1] - sin * half;
    const slopeSpan = isBump ? half : ramp.length;
    const slope =
      (this.rampBaseGroundAt(launchX, launchY) - this.rampBaseGroundAt(tailX, tailY)) / slopeSpan;
    const launchOffset = isBump ? 0 : half;

    for (const [speed, color] of [
      [36, "#38bdf8"],
      [46, "#fbbf24"],
    ] as const) {
      const pts: Vector3[] = [];
      let d = launchOffset;
      let z = this.rampBaseGroundAt(launchX, launchY) + ramp.height;
      const vh = speed * (isBump ? 0.92 : 0.97);
      let vz = vh * ((isBump ? 0.31 * ramp.height : ramp.height / ramp.length) + slope);
      pts.push(new Vector3(launchX, z, -launchY));
      for (let step = 0; step < 120; step++) {
        d += vh * TICK_DT;
        vz -= AIR_GRAVITY * TICK_DT;
        z += vz * TICK_DT;
        const px = ramp.position[0] + cos * d;
        const py = ramp.position[1] + sin * d;
        const gz = this.groundAt(px, py);
        pts.push(new Vector3(px, Math.max(z, gz), -py));
        if (z <= gz) break;
      }
      const lineGeo = new BufferGeometry().setFromPoints(pts);
      const lineMat = new LineBasicMaterial({ color });
      const line = new Line(lineGeo, lineMat);
      line.userData.ownedGeo = true;
      line.userData.ownedMat = true;
      line.userData.editorOverlayOnly = true;
      group.add(line);
    }
  }

  private buildSmashableLayer(group: Group): void {
    const edited = this.state.edits.addProps.filter((p) => p.kind !== "ramp");
    const proxyMat = this.ownedMat(
      new MeshBasicMaterial({
        color: "#a3e635",
        wireframe: true,
        transparent: true,
        opacity: 0.55,
      }),
    );
    const autoMat = this.ownedMat(
      new MeshBasicMaterial({
        color: "#94a3b8",
        wireframe: true,
        transparent: true,
        opacity: 0.35,
      }),
    );
    const exclMat = this.ownedMat(
      new MeshBasicMaterial({
        color: "#ef4444",
        wireframe: true,
        transparent: true,
        opacity: 0.75,
      }),
    );
    for (const prop of edited) {
      const z = this.groundAt(prop.position[0], prop.position[1]);
      if (prop.kind === "blockade") {
        const hitGeo = new BoxGeometry(1.2, 1.4, prop.width);
        const hit = new Mesh(hitGeo, proxyMat);
        hit.position.set(prop.position[0], z + 0.7, -prop.position[1]);
        hit.rotation.y = prop.heading;
        hit.userData.ownedGeo = true;
        hit.userData.editorOverlayOnly = true;
        hit.userData.selection = { kind: "addProp", editorId: prop.editorId };
        group.add(hit);
      } else {
        const modelName =
          prop.kind === "bump_sign" || prop.kind === "road_end_sign"
            ? undefined
            : SMASHABLE_MODELS[prop.kind].model;
        const template = modelName ? this.assets.models.get(modelName) : undefined;
        if (template) {
          const clone = template.clone(true);
          clone.position.set(prop.position[0], z, -prop.position[1]);
          clone.rotation.y = prop.heading;
          clone.userData.selection = { kind: "addProp", editorId: prop.editorId };
          group.add(clone);
        }
        const hitGeo = new BoxGeometry(1.4, 1.6, 1.4);
        const hit = new Mesh(hitGeo, proxyMat);
        hit.position.set(prop.position[0], z + 0.8, -prop.position[1]);
        hit.rotation.y = prop.heading;
        hit.userData.ownedGeo = true;
        hit.userData.editorOverlayOnly = true;
        hit.userData.selection = { kind: "addProp", editorId: prop.editorId };
        group.add(hit);
      }
    }

    this.state.baseCity.props.forEach((prop, index) => {
      if (prop.editorId || prop.kind === "ramp") return;
      const excluded = isBasePropExcluded(prop, this.state.edits);
      const z = this.groundAt(prop.position[0], prop.position[1]);
      const width = prop.kind === "blockade" ? prop.width : 1.3;
      const hitGeo = new BoxGeometry(1.2, 1.4, width);
      const hit = new Mesh(hitGeo, excluded ? exclMat : autoMat);
      hit.position.set(prop.position[0], z + 0.7, -prop.position[1]);
      hit.rotation.y = prop.heading;
      hit.userData.ownedGeo = true;
      hit.userData.editorOverlayOnly = true;
      hit.userData.selection = { kind: "autoProp", index };
      group.add(hit);
    });
  }

  private buildStreetPropsLayer(group: Group): void {
    const proxyMat = this.ownedMat(
      new MeshBasicMaterial({ color: "#34d399", wireframe: true, transparent: true, opacity: 0.6 }),
    );
    const autoHighlightMat = this.ownedMat(
      new MeshBasicMaterial({ color: "#38bdf8", wireframe: true, transparent: true, opacity: 0.9 }),
    );
    for (const item of this.state.edits.streetProps.add) {
      const z = this.groundAt(item.position[0], item.position[1]);
      const template = this.assets.models.get(item.kind);
      if (template) {
        const clone = template.clone(true);
        clone.position.set(item.position[0], z, -item.position[1]);
        clone.rotation.y = item.heading;
        clone.userData.selection = { kind: "streetAdd", editorId: item.editorId };
        group.add(clone);
      }
      const hitGeo = new CylinderGeometry(0.75, 0.75, 2.0, 10);
      const hit = new Mesh(hitGeo, proxyMat);
      hit.position.set(item.position[0], z + 1.0, -item.position[1]);
      hit.userData.ownedGeo = true;
      hit.userData.editorOverlayOnly = true;
      hit.userData.selection = { kind: "streetAdd", editorId: item.editorId };
      group.add(hit);
    }

    if (this.state.selection?.kind === "autoStreetProp") {
      const idx = this.state.selection.index;
      const item = this.getAutoStreetItem(idx);
      if (item && !this.cityView.streetLife.isBroken(idx)) {
        const z = this.getAutoStreetHeight(idx);
        const box = new Mesh(new BoxGeometry(1.5, 2.4, 1.5), autoHighlightMat);
        box.position.set(item.position[0], z + 1.2, -item.position[1]);
        box.rotation.y = item.heading;
        box.userData.ownedGeo = true;
        box.userData.editorOverlayOnly = true;
        group.add(box);
      }
    }
  }

  private buildStreetExclusionsLayer(group: Group): void {
    const fillMat = this.ownedMat(
      new MeshBasicMaterial({
        color: "#ef4444",
        transparent: true,
        opacity: 0.22,
        side: DoubleSide,
        depthWrite: false,
      }),
    );
    const ringMat = this.ownedMat(new MeshBasicMaterial({ color: "#f87171", side: DoubleSide }));
    for (const zone of this.state.edits.streetProps.exclude) {
      const z = this.groundAt(zone.position[0], zone.position[1]) + 0.12;
      const discGeo = new CylinderGeometry(zone.radius, zone.radius, 0.12, 28);
      const disc = new Mesh(discGeo, fillMat);
      disc.position.set(zone.position[0], z, -zone.position[1]);
      disc.userData.ownedGeo = true;
      disc.userData.selection = { kind: "streetExclude", editorId: zone.editorId };
      group.add(disc);

      const ringGeo = new RingGeometry(Math.max(0.2, zone.radius - 0.35), zone.radius, 32);
      const ring = new Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(zone.position[0], z + 0.08, -zone.position[1]);
      ring.userData.ownedGeo = true;
      group.add(ring);
    }
  }

  private buildPodiumLayer(group: Group): void {
    const effective = this.state.effectiveCity();
    const anchor = resolvePodiumAnchor(effective, this.groundAt);
    const root = new Group();
    root.position.set(anchor.x, anchor.z, -anchor.y);
    root.rotation.y = anchor.rotationY;
    root.userData.selection = { kind: "podium" } satisfies EditorSelection;

    if (this.podiumSetModel) {
      const setClone = this.podiumSetModel.clone(true);
      root.add(setClone);
    }

    const padMat = this.ownedMat(
      new MeshBasicMaterial({ color: "#facc15", wireframe: true, transparent: true, opacity: 0.8 }),
    );
    for (const slot of PODIUM_SLOTS) {
      const carBoxGeo = new BoxGeometry(2.1, 1.3, 4.4);
      const carBox = new Mesh(carBoxGeo, padMat);
      carBox.position.set(slot.carX, 0.65, slot.carZ);
      carBox.rotation.y = slot.carYaw;
      carBox.userData.ownedGeo = true;
      root.add(carBox);
    }

    const hitGeo = new CylinderGeometry(5.5, 5.5, 1.8, 16);
    const hitMat = this.ownedMat(
      new MeshBasicMaterial({
        color: "#facc15",
        transparent: true,
        opacity: this.state.edits.podium ? 0.22 : 0.1,
        depthWrite: false,
      }),
    );
    const hitMesh = new Mesh(hitGeo, hitMat);
    hitMesh.position.set(0, 0.9, 0);
    hitMesh.userData.ownedGeo = true;
    root.add(hitMesh);

    const camGeo = new ConeGeometry(0.9, 2.2, 8);
    const camMat = this.ownedMat(new MeshBasicMaterial({ color: "#38bdf8", wireframe: true }));
    const camMesh = new Mesh(camGeo, camMat);
    camMesh.position.set(0, 2.0, 12.5);
    camMesh.rotation.x = Math.PI / 2;
    camMesh.userData.ownedGeo = true;
    root.add(camMesh);

    const sightPts = [new Vector3(0, 2.0, 12.5), new Vector3(0, 2.0, -24)];
    const sightGeo = new BufferGeometry().setFromPoints(sightPts);
    const sightMat = this.ownedMat(new LineBasicMaterial({ color: "#38bdf8" }));
    const sightLine = new Line(sightGeo, sightMat);
    sightLine.userData.ownedGeo = true;
    root.add(sightLine);

    group.add(root);

    const keepoutMat = this.ownedMat(
      new MeshBasicMaterial({
        color: "#fde047",
        transparent: true,
        opacity: 0.55,
        side: DoubleSide,
      }),
    );
    for (const zone of podiumKeepouts(effective)) {
      const ringGeo = new RingGeometry(Math.max(0.5, zone.radius - 0.45), zone.radius, 36);
      const ring = new Mesh(ringGeo, keepoutMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(
        zone.position[0],
        this.groundAt(zone.position[0], zone.position[1]) + 0.14,
        -zone.position[1],
      );
      ring.userData.ownedGeo = true;
      group.add(ring);
    }
  }

  private buildBridgesLayer(group: Group): void {
    const effective = this.state.effectiveCity();
    const addedRoads = this.state.edits.addBridges.map(bridgeFromEditor);
    if (addedRoads.length > 0) {
      const spans = bridgeSpans(
        addedRoads,
        (x, y) => this.world.terrainHeight(x, y),
        effective.roads.filter((r) => !r.bridge && r.kind !== "pedestrian"),
      );
      const geo = buildBridgesGeometry(
        effective.roads,
        this.cityView.surface,
        spans,
        effective.buildings,
        new Set(),
        new Map(),
      );
      if (geo) {
        const mat = this.ownedMat(
          new MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }),
        );
        const mesh = new Mesh(geo, mat);
        mesh.position.y = 0.03;
        mesh.userData.ownedGeo = true;
        group.add(mesh);
      }
    }

    const vtxMat = this.ownedMat(new MeshBasicMaterial({ color: "#38bdf8" }));
    const vtxSelMat = this.ownedMat(new MeshBasicMaterial({ color: "#fbbf24" }));
    const lineMat = this.ownedMat(new LineBasicMaterial({ color: "#38bdf8" }));

    for (const bridge of this.state.edits.addBridges) {
      const linePts: Vector3[] = [];
      bridge.points.forEach(([x, y], vertexIndex) => {
        const z = this.groundAt(x, y) + 0.6;
        linePts.push(new Vector3(x, z, -y));
        const isSel =
          this.state.selection?.kind === "bridgeVertex" &&
          this.state.selection.editorId === bridge.editorId &&
          this.state.selection.vertexIndex === vertexIndex;
        const sphereGeo = new SphereGeometry(isSel ? 1.15 : 0.85, 12, 10);
        const sphere = new Mesh(sphereGeo, isSel ? vtxSelMat : vtxMat);
        sphere.position.set(x, z, -y);
        sphere.userData.ownedGeo = true;
        sphere.userData.selection = {
          kind: "bridgeVertex",
          editorId: bridge.editorId,
          vertexIndex,
        } satisfies EditorSelection;
        group.add(sphere);
      });

      const lineGeo = new BufferGeometry().setFromPoints(linePts);
      const line = new Line(lineGeo, lineMat);
      line.userData.ownedGeo = true;
      group.add(line);

      const mid = bridgeMidpoint(bridge.points);
      const hitGeo = new BoxGeometry(4, 1.5, 4);
      const hitMat = this.ownedMat(
        new MeshBasicMaterial({
          color: "#38bdf8",
          wireframe: true,
          transparent: true,
          opacity: 0.7,
        }),
      );
      const hit = new Mesh(hitGeo, hitMat);
      hit.position.set(mid[0], this.groundAt(mid[0], mid[1]) + 0.75, -mid[1]);
      hit.userData.ownedGeo = true;
      hit.userData.selection = { kind: "addBridge", editorId: bridge.editorId };
      group.add(hit);
    }

    const autoMat = this.ownedMat(
      new MeshBasicMaterial({
        color: "#64748b",
        wireframe: true,
        transparent: true,
        opacity: 0.45,
      }),
    );
    const exclMat = this.ownedMat(
      new MeshBasicMaterial({
        color: "#ef4444",
        wireframe: true,
        transparent: true,
        opacity: 0.85,
      }),
    );
    this.state.baseCity.roads.forEach((road, roadIndex) => {
      if (!road.bridge || road.editorId) return;
      const excluded = isBaseBridgeExcluded(road, this.state.edits);
      const mid = bridgeMidpoint(road.points);
      const hitGeo = new BoxGeometry(3.2, 1.4, 3.2);
      const hit = new Mesh(hitGeo, excluded ? exclMat : autoMat);
      hit.position.set(mid[0], this.groundAt(mid[0], mid[1]) + 0.7, -mid[1]);
      hit.userData.ownedGeo = true;
      hit.userData.selection = { kind: "autoBridge", roadIndex };
      group.add(hit);
    });

    if (this.state.bridgeDraft.length > 0) {
      const draftMat = this.ownedMat(new MeshBasicMaterial({ color: "#fde047" }));
      const draftPts = this.state.bridgeDraft.map(
        ([x, y]) => new Vector3(x, this.groundAt(x, y) + 0.7, -y),
      );
      for (const p of draftPts) {
        const dot = new Mesh(new SphereGeometry(0.9, 10, 8), draftMat);
        dot.position.copy(p);
        dot.userData.ownedGeo = true;
        group.add(dot);
      }
      if (draftPts.length >= 2) {
        const line = new Line(new BufferGeometry().setFromPoints(draftPts), draftMat);
        line.userData.ownedGeo = true;
        group.add(line);
      }
    }
  }

  private buildOrbsLayer(group: Group): void {
    const custom = this.state.edits.orbSpawns;
    const isCustom = custom.length > 0;
    const orbColor = isCustom ? "#c084fc" : "#94a3b8";
    const ringMat = this.ownedMat(
      new MeshBasicMaterial({ color: orbColor, side: DoubleSide, transparent: true, opacity: 0.7 }),
    );
    const orbMat = this.ownedMat(
      new MeshStandardMaterial({
        color: orbColor,
        emissive: new Color(orbColor),
        emissiveIntensity: 0.45,
        roughness: 0.3,
      }),
    );
    const tetherMat = this.ownedMat(new LineBasicMaterial({ color: orbColor }));

    const entries: {
      editorId?: string;
      name: string;
      position: Vec2;
      height?: number;
      claimRadius: number;
      airborne?: boolean;
    }[] = isCustom
      ? custom.map((o) => ({
          editorId: o.editorId,
          name: o.name,
          position: o.position,
          height: o.height,
          claimRadius: o.claimRadius ?? 6.5,
          airborne: o.airborne,
        }))
      : (() => {
          const cityId = this.state.baseCity.id as CityId;
          const preferred = CHAOS_PEDESTAL_LANDMARKS[cityId];
          const indices = preferred
            ? preferred
                .map((id) => this.state.baseCity.landmarks.findIndex((l) => l.id === id))
                .filter((i) => i >= 0)
            : this.state.baseCity.landmarks.slice(0, 6).map((_, i) => i);
          return indices
            .map((idx) => resolveChaosPedestal({ id: cityId, data: this.state.baseCity }, idx))
            .filter((p): p is NonNullable<typeof p> => p !== null);
        })();

    for (const entry of entries) {
      const gz = this.groundAt(entry.position[0], entry.position[1]);
      const orbY = entry.height ?? gz + 3.2;

      const ringGeo = new RingGeometry(
        Math.max(0.4, entry.claimRadius - 0.35),
        entry.claimRadius,
        32,
      );
      const ring = new Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(entry.position[0], gz + 0.16, -entry.position[1]);
      ring.userData.ownedGeo = true;
      if (entry.editorId) {
        ring.userData.selection = { kind: "orb", editorId: entry.editorId };
      }
      group.add(ring);

      const sphereGeo = new IcosahedronGeometry(1.35, 1);
      const sphere = new Mesh(sphereGeo, orbMat);
      sphere.position.set(entry.position[0], orbY, -entry.position[1]);
      sphere.userData.ownedGeo = true;
      if (entry.editorId) {
        sphere.userData.selection = { kind: "orb", editorId: entry.editorId };
      }
      group.add(sphere);

      if (entry.airborne || entry.height !== undefined) {
        const lineGeo = new BufferGeometry().setFromPoints([
          new Vector3(entry.position[0], gz, -entry.position[1]),
          new Vector3(entry.position[0], orbY, -entry.position[1]),
        ]);
        const line = new Line(lineGeo, tetherMat);
        line.userData.ownedGeo = true;
        group.add(line);
      }

      const label = this.makeLabelSprite(
        isCustom ? entry.name : `${entry.name} (default)`,
        isCustom ? "#e9d5ff" : "#cbd5e1",
      );
      label.position.set(entry.position[0], orbY + 2.4, -entry.position[1]);
      group.add(label);
    }
  }

  private buildCoinsLayer(group: Group): void {
    const effective = this.state.effectiveCity();
    const sites = coinSites(effective, this.world);
    const manualCount = this.state.edits.coinSpawns.manual.length;
    const manualSites = sites.slice(0, manualCount);
    this.autoCoinSites = sites.slice(manualCount);

    const coinGeo = new CylinderGeometry(0.44, 0.44, 0.14, 12);
    coinGeo.rotateX(Math.PI / 2);
    const coinMat = this.ownedMat(
      new MeshStandardMaterial({
        color: "#fbbf24",
        emissive: new Color("#f59e0b"),
        emissiveIntensity: 0.35,
        roughness: 0.25,
      }),
    );
    const ringMat = this.ownedMat(new MeshBasicMaterial({ color: "#fbbf24", side: DoubleSide }));

    manualSites.forEach((site, i) => {
      const spec = this.state.edits.coinSpawns.manual[i];
      if (!spec) return;
      const sel: EditorSelection = { kind: "coin", editorId: spec.editorId };
      const gz = this.groundAt(site.anchor[0], site.anchor[1]);
      const ringGeo = new RingGeometry(0.9, 1.35, 18);
      const ring = new Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(site.anchor[0], gz + 0.15, -site.anchor[1]);
      ring.userData.ownedGeo = true;
      ring.userData.selection = sel;
      group.add(ring);

      for (const c of site.coins) {
        const mesh = new Mesh(coinGeo, coinMat);
        mesh.position.set(c.x, c.z, -c.y);
        mesh.rotation.y = site.heading + Math.PI / 2;
        mesh.userData.selection = sel;
        group.add(mesh);
      }
    });

    if (this.autoCoinSites.length > 0) {
      const autoGeo = new RingGeometry(0.65, 1.05, 14);
      autoGeo.rotateX(-Math.PI / 2);
      const autoMat = this.ownedMat(
        new MeshBasicMaterial({
          color: "#f59e0b",
          transparent: true,
          opacity: 0.45,
          side: DoubleSide,
        }),
      );
      const inst = new InstancedMesh(autoGeo, autoMat, this.autoCoinSites.length);
      const matrix = new Matrix4();
      const quat = new Quaternion();
      const scale = new Vector3(1, 1, 1);
      const pos = new Vector3();
      this.autoCoinSites.forEach((site, idx) => {
        const z = this.groundAt(site.anchor[0], site.anchor[1]) + 0.14;
        matrix.compose(pos.set(site.anchor[0], z, -site.anchor[1]), quat, scale);
        inst.setMatrixAt(idx, matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.userData.ownedGeo = true;
      inst.userData.autoCoinInstanced = true;
      group.add(inst);
    }

    coinGeo.dispose();
  }

  private buildParcelsLayer(group: Group): void {
    const giftGeo = new BoxGeometry(1.15, 1.15, 1.15);
    const giftMat = this.ownedMat(
      new MeshStandardMaterial({
        color: "#ec4899",
        emissive: new Color("#be185d"),
        emissiveIntensity: 0.35,
        roughness: 0.35,
      }),
    );
    const ringMat = this.ownedMat(new MeshBasicMaterial({ color: "#f472b6", side: DoubleSide }));

    for (const spot of this.state.edits.parcelSpawns.manual) {
      const z = this.groundAt(spot.position[0], spot.position[1]);
      const sel: EditorSelection = { kind: "parcel", editorId: spot.editorId };
      const box = new Mesh(giftGeo, giftMat);
      box.position.set(spot.position[0], z + 1.0, -spot.position[1]);
      box.rotation.set(0.35, 0.5, 0.25);
      box.userData.selection = sel;
      group.add(box);

      const ringGeo = new RingGeometry(0.85, 1.25, 18);
      const ring = new Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(spot.position[0], z + 0.14, -spot.position[1]);
      ring.userData.ownedGeo = true;
      ring.userData.selection = sel;
      group.add(ring);
    }
    giftGeo.dispose();

    const effective = this.state.effectiveCity();
    if (effective.parcelSpawns?.mode !== "manual" && this.state.baseCity.spawnPoints.length > 0) {
      const excludes = effective.parcelSpawns?.exclude ?? [];
      const autoGeo = new RingGeometry(0.55, 0.9, 12);
      autoGeo.rotateX(-Math.PI / 2);
      const autoMat = this.ownedMat(
        new MeshBasicMaterial({
          color: "#2dd4bf",
          transparent: true,
          opacity: 0.42,
          side: DoubleSide,
        }),
      );
      const points = this.state.baseCity.spawnPoints;
      const inst = new InstancedMesh(autoGeo, autoMat, points.length);
      const matrix = new Matrix4();
      const quat = new Quaternion();
      const hidden = new Vector3(0, 0, 0);
      const visible = new Vector3(1, 1, 1);
      const pos = new Vector3();
      points.forEach(([x, y], idx) => {
        const excluded = excludes.some(
          (e) => Math.hypot(x - e.position[0], y - e.position[1]) <= e.radius,
        );
        const z = this.groundAt(x, y) + 0.11;
        matrix.compose(pos.set(x, z, -y), quat, excluded ? hidden : visible);
        inst.setMatrixAt(idx, matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.userData.ownedGeo = true;
      inst.userData.autoParcelInstanced = true;
      group.add(inst);
    }
  }

  private buildEventsLayer(group: Group): void {
    const colorOf = (kind: CityEvent["kind"]): string =>
      kind === "roadworks" ? "#f59e0b" : kind === "protest" ? "#ef4444" : "#fb7185";

    for (const ev of this.state.edits.eventSpawns.manual) {
      const z = this.groundAt(ev.position[0], ev.position[1]) + 0.22;
      const color = colorOf(ev.kind);
      const ribbonGeo = new PlaneGeometry(ev.length, ev.roadWidth);
      ribbonGeo.rotateX(-Math.PI / 2);
      const ribbonMat = this.ownedMat(
        new MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.42,
          side: DoubleSide,
          depthWrite: false,
        }),
      );
      const ribbon = new Mesh(ribbonGeo, ribbonMat);
      ribbon.position.set(ev.position[0], z, -ev.position[1]);
      ribbon.rotation.y = ev.heading;
      ribbon.userData.ownedGeo = true;
      ribbon.userData.selection = { kind: "event", editorId: ev.editorId };
      group.add(ribbon);

      const barMat = this.ownedMat(new MeshBasicMaterial({ color }));
      for (const sign of [-1, 1] as const) {
        const barGeo = new BoxGeometry(0.5, 0.9, ev.roadWidth);
        const bar = new Mesh(barGeo, barMat);
        const dx = Math.cos(ev.heading) * (ev.length / 2) * sign;
        const dy = Math.sin(ev.heading) * (ev.length / 2) * sign;
        const bz = this.groundAt(ev.position[0] + dx, ev.position[1] + dy) + 0.45;
        bar.position.set(ev.position[0] + dx, bz, -(ev.position[1] + dy));
        bar.rotation.y = ev.heading;
        bar.userData.ownedGeo = true;
        bar.userData.selection = { kind: "event", editorId: ev.editorId };
        group.add(bar);
      }
    }

    if (this.previewAutoEvents) {
      const today = new Date().toISOString().slice(0, 10);
      const effective = this.state.effectiveCity();
      const events = pickCityEvents(effective, today);
      for (const ev of events) {
        const color = colorOf(ev.kind);
        const pts = ev.path.map(([x, y]) => new Vector3(x, this.groundAt(x, y) + 0.35, -y));
        const line = new Line(
          new BufferGeometry().setFromPoints(pts),
          this.ownedMat(new LineBasicMaterial({ color })),
        );
        line.userData.ownedGeo = true;
        group.add(line);
      }
    }
  }

  private makeLabelSprite(text: string, color: string): Sprite {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(4, 10, 248, 44);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeRect(4, 10, 248, 44);
      ctx.fillStyle = color;
      ctx.font = "700 20px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text.slice(0, 22), 128, 32);
    }
    const tex = new CanvasTexture(canvas);
    tex.colorSpace = SRGBColorSpace;
    const mat = new SpriteMaterial({ map: tex, depthTest: false });
    const sprite = new Sprite(mat);
    sprite.scale.set(9, 2.25, 1);
    sprite.userData.ownedMat = true;
    sprite.userData.ownedTex = tex;
    return sprite;
  }

  private ownedMat<T extends Material>(mat: T): T {
    mat.userData.owned = true;
    return mat;
  }

  private markOwnedGeo(obj: Object3D): void {
    obj.userData.ownedGeo = true;
  }

  private clearGroup(group: Group): void {
    const seenMat = new Set<Material>();
    group.traverse((obj) => {
      if (obj instanceof Mesh || obj instanceof Line || obj instanceof InstancedMesh) {
        if (obj.userData.ownedGeo) {
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if ((mat?.userData?.owned || obj.userData.ownedMat) && !seenMat.has(mat)) {
            seenMat.add(mat);
            mat.dispose();
          }
        }
      } else if (obj instanceof Sprite) {
        if (obj.userData.ownedTex) (obj.userData.ownedTex as CanvasTexture).dispose();
        if (obj.userData.ownedMat) obj.material.dispose();
      }
    });
    group.clear();
  }
}
