import {
  CollisionWorld,
  applyCityEvents,
  applyDistrict,
  isDistrict,
  levelDataId,
  pickCityEvents,
  withFlatBridgesDemoted,
  type CityData,
  type CityId,
} from "@taxiworld/shared";
import { InstancedMesh, Mesh, Vector3, type Object3D, type Texture } from "three";
import { ChaseCamera } from "../../render/chaseCamera.ts";
import { CityView, EVENT_DRESSING, loadCityAssets } from "../../render/cityView.ts";
import { loadFacadeTiles } from "../../render/facadeAtlas.ts";
import { releaseKtx2 } from "../../render/ktx2.ts";
import { loadLibrary } from "../../render/models/library.ts";
import { MOOD_VISUALS } from "../../render/moods.ts";
import { loadPackAtlas } from "../../render/packAtlas.ts";
import { PassTimer, type PassTimes } from "../../render/passTimer.ts";
import { createPersonaKit } from "../../render/persona/kit.ts";
import { speedBlurStrength } from "../../render/post/speedBlur.ts";
import { selectQuality, type QualityProfile } from "../../render/quality.ts";
import { Stage } from "../../render/stage.ts";
import { loadVehicleAtlas } from "../../render/vehicleAtlas.ts";
import type { PoolReport } from "../../render/vfx/fxDirector.ts";
import { RainStreaks } from "../../render/vfx/rainStreaks.ts";
import { streetParticleBudget } from "../../render/vfx/streetEnvironment.ts";
import { waterSurface } from "../../render/waterSurface.ts";
import { BoostTint } from "../../ui/boostTint.ts";
import { landmarkMask } from "../cameraLandmark.ts";
import { maskLayer, readFrame, readMask } from "../cameraLook.ts";
import {
  PROBES,
  PROBE_FRAME,
  PROFILE_DEVICES,
  cameraSearch,
  fly,
  steer,
  type CameraParams,
  type ProbeName,
} from "../cameraParams.ts";
import { isTyping } from "../devPanel.ts";
import { fxMeshes, type MeshCost } from "../fxMeshes.ts";
import {
  lookStats,
  maskCover,
  probeColour,
  screenBox,
  type LookStats,
  type ProbeColour,
  type ScreenBox,
} from "../lookMetrics.ts";

const CITY_FILES = import.meta.glob<CityData>("../../../../shared/data/*.json", {
  import: "default",
});
const FLY_SPEED = 30;
const BOOST = 4;
const DRAG_DEGREES_PER_PIXEL = 0.2;
const SHADOW_FOCUS_AHEAD = 40;
export const SETTLE_FRAMES = 3;
const STILL = { speed: 0, forward: 0, lateral: 0 };
const CHASE_STEP = 1 / 60;

export interface LandmarkLook {
  whole?: ScreenBox;
  visible?: ScreenBox;
  visibleShare: number;
}

export interface Look extends LookStats {
  cab?: ScreenBox;
  landmark?: LandmarkLook;
  probes?: Partial<Record<ProbeName, ProbeColour>>;
}

export interface DressingStats {
  meshes: number;
  triangles: number;
  shadowCasters: number;
}

export interface CameraStats {
  calls: number;
  triangles: number;
  dressing: DressingStats;
  fxInstances: number;
  fxMeshes: MeshCost[];
  fxPools: PoolReport[];
  gpu: PassTimes | undefined;
}

export interface CameraState {
  ready: boolean;
  error?: string;
  params?: CameraParams;
  look?: () => Look;
  stats?: CameraStats;
}

declare global {
  interface Window {
    __camera: CameraState;
  }
}

export function loadCityStatic(city: CityId): Promise<CityData> {
  const load = CITY_FILES[`../../../../shared/data/${levelDataId(city)}.json`];
  if (!load) throw new Error(`No city file for "${city}"`);
  return load();
}

export function dressingStats(root: Object3D): DressingStats {
  const stats = { meshes: 0, triangles: 0, shadowCasters: 0 };
  root.traverse((object) => {
    if (!(object instanceof Mesh) || object.name !== EVENT_DRESSING) return;
    stats.meshes += 1;
    const copies = object instanceof InstancedMesh ? object.count : 1;
    stats.triangles += (copies * object.geometry.getAttribute("position").count) / 3;
    if (object.castShadow) stats.shadowCasters += 1;
  });
  return stats;
}

export function buildCameraUrlSearch(params: CameraParams, uiParam: string | null): string {
  const query = new URLSearchParams(cameraSearch(params));
  if (uiParam === "0" || uiParam === "1") {
    query.set("ui", uiParam);
  }
  return query.toString();
}

function lookDirection(params: CameraParams, out: Vector3): Vector3 {
  const yaw = (params.yaw * Math.PI) / 180;
  const pitch = (params.pitch * Math.PI) / 180;
  return out.set(
    Math.cos(pitch) * Math.cos(yaw),
    Math.sin(pitch),
    -Math.cos(pitch) * Math.sin(yaw),
  );
}

function axis(held: Set<string>, positive: string, negative: string): number {
  return (held.has(positive) ? 1 : 0) - (held.has(negative) ? 1 : 0);
}

export interface CaptureCameraModeOptions {
  headlessUi: boolean;
  uiParam: string | null;
}

export async function runCaptureCameraMode(
  initialParams: CameraParams,
  opts: CaptureCameraModeOptions,
): Promise<void> {
  let params = initialParams;
  const quality: QualityProfile = selectQuality(PROFILE_DEVICES[params.profile]);
  const shot = params.shot;
  let base: CityData;
  let assets: Awaited<ReturnType<typeof loadCityAssets>>;
  let vehicleAtlas: Texture | undefined;
  let packVehicleAtlas: Texture | undefined;
  try {
    [base, assets, , , vehicleAtlas, packVehicleAtlas] = await Promise.all([
      loadCityStatic(params.city),
      loadCityAssets(quality, Infinity),
      loadFacadeTiles(quality.facadeTile),
      (shot || params.day || params.cab) && loadLibrary(quality),
      shot && loadVehicleAtlas(quality),
      shot && loadPackAtlas("vehicles", quality),
    ]);
  } finally {
    releaseKtx2();
  }

  const district = applyDistrict(base, params.city);
  const events = params.day && !isDistrict(params.city) ? pickCityEvents(base, params.day) : [];
  const capture = shot && (await import("../cameraActors.ts"));
  const city = applyCityEvents(withFlatBridgesDemoted(district), events);

  const canvas = document.createElement("canvas");
  canvas.className = "ce-camera-canvas";
  const tint = new BoostTint(quality.post === "off");
  document.body.replaceChildren(canvas, tint.root);

  const world = new CollisionWorld(city);
  const stage = new Stage(canvas, quality);
  const timer = PassTimer.create(stage.renderer);
  if (timer) stage.measurePasses(timer);
  stage.setSky(assets.sky);
  const cityView = new CityView(
    city,
    world,
    assets,
    quality,
    stage.renderer.capabilities.maxTextureSize,
    events,
    true,
    { visualCity: base },
  );
  stage.scene.add(cityView.root);
  if (params.mood) {
    const visual = MOOD_VISUALS[params.mood];
    stage.setMood(visual);
    cityView.setMood(visual);
  }
  stage.attachStaticShadow(
    cityView.staticShadow,
    () => cityView.bakeStaticShadows(stage.renderer, stage.scene),
    (camera) => cityView.cull(camera),
  );
  const dressing = dressingStats(cityView.root);
  const actors =
    shot &&
    capture &&
    vehicleAtlas &&
    packVehicleAtlas &&
    capture.cameraActors(
      shot,
      world,
      cityView.drawn,
      city.roads,
      quality,
      vehicleAtlas,
      packVehicleAtlas,
      createPersonaKit(quality),
      events,
      stage.camera.position,
      cityView.streetLife,
      city.areas,
      params.car ?? "cabbie",
      params.exhaust ?? 0,
      params.power,
    );
  if (actors) {
    if (params.mood) actors.setMood(MOOD_VISUALS[params.mood]);
    stage.scene.add(actors.root);
    cityView.staticShadow.applyToTree(actors.root);
    maskLayer(actors.cab);
  }
  const parked =
    params.cab &&
    (await import("../cameraActors.ts")).parkedCab(
      world,
      cityView.drawn,
      params.cab,
      createPersonaKit(quality),
      { roads: city.roads, areas: city.areas, events, streetLife: cityView.streetLife },
    );
  if (parked) {
    if (params.mood) parked.setMood(MOOD_VISUALS[params.mood]);
    stage.scene.add(parked.root);
    cityView.staticShadow.applyToTree(parked.root);
  }
  const moodRainCount = params.mood ? streetParticleBudget(quality.name, false).rain : 0;
  const moodRain =
    params.mood && MOOD_VISUALS[params.mood].rainIntensity > 0 && moodRainCount > 0
      ? new RainStreaks({ count: moodRainCount })
      : undefined;
  if (moodRain && params.mood) {
    moodRain.setIntensity(MOOD_VISUALS[params.mood].rainIntensity);
    stage.scene.add(moodRain.mesh);
  }
  const chase =
    parked &&
    new ChaseCamera(stage.camera, cityView.surface.surfaceHeight, cityView.cameraObstacles);
  const landmark =
    params.landmark &&
    landmarkMask(city, assets.models, cityView.surface.surfaceHeight, params.landmark);
  if (landmark) stage.scene.add(landmark);

  const direction = new Vector3();
  const focus = new Vector3();
  const place = (): void => {
    if (parked && chase) {
      chase.update(parked.pose, STILL, CHASE_STEP);
      stage.focus(focus.set(parked.pose.x, parked.pose.z, -parked.pose.y));
      return;
    }
    const ground = shot
      ? world.groundHeight(params.x, params.y)
      : cityView.surface.surfaceHeight(params.x, params.y);
    stage.camera.fov = params.fov;
    stage.camera.updateProjectionMatrix();
    stage.camera.position.set(params.x, ground + params.h, -params.y);
    stage.camera.lookAt(focus.copy(stage.camera.position).add(lookDirection(params, direction)));
    focus.set(
      params.x + Math.cos((params.yaw * Math.PI) / 180) * SHADOW_FOCUS_AHEAD,
      ground,
      -(params.y + Math.sin((params.yaw * Math.PI) / 180) * SHADOW_FOCUS_AHEAD),
    );
    stage.focus(actors ? actors.focus : focus);
    actors?.faceCamera();
    if (moodRain) {
      const anchor = actors ? actors.focus : focus;
      moodRain.update(1.25, anchor.x, anchor.y, anchor.z, world.groundHeight(anchor.x, -anchor.z));
    }
  };

  place();
  cityView.bakeStaticShadows(stage.renderer, stage.scene);

  const held = new Set<string>();
  window.addEventListener("keydown", (event) => {
    if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
    held.add(event.code);
  });
  window.addEventListener("keyup", (event) => held.delete(event.code));
  window.addEventListener("blur", () => held.clear());

  let dragging = false;
  canvas.addEventListener("pointerdown", (event) => {
    dragging = true;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointerup", () => {
    dragging = false;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    params = steer(
      params,
      -event.movementX * DRAG_DEGREES_PER_PIXEL,
      -event.movementY * DRAG_DEGREES_PER_PIXEL,
    );
  });
  window.addEventListener("resize", () => stage.resize());

  const openEditor = (): void => {
    const next = new URL("/dev/city-editor.html", window.location.origin);
    const editorSearch = cameraSearch({
      city: params.city,
      profile: params.profile,
      x: params.x,
      y: params.y,
      h: params.h,
      yaw: params.yaw,
      pitch: params.pitch,
      fov: params.fov,
      ...(params.mood ? { mood: params.mood } : {}),
      ...(params.day ? { day: params.day } : {}),
    });
    next.search = editorSearch;
    window.location.href = next.toString();
  };

  if (!opts.headlessUi) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ce-show-ui";
    btn.title = "Open this camera view in City Editor [H]";
    btn.textContent = "Open Editor [H]";
    btn.addEventListener("click", openEditor);
    document.body.append(btn);
    window.addEventListener("keydown", (event) => {
      if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === "KeyH") {
        event.preventDefault();
        openEditor();
      }
    });
  }

  const draw = (now: number): void => {
    place();
    cityView.animate(capture ? capture.CAPTURE_TIME : now / 1000, stage.camera.position);
    stage.render();
  };

  window.__camera.look = (): Look => {
    draw(performance.now());
    const frame = readFrame(stage.renderer);
    const look: Look = lookStats(frame);
    if (landmark) {
      const whole = readMask(stage);
      const visible = readMask(stage, true);
      const cover = maskCover(whole);
      look.landmark = {
        whole: screenBox(whole),
        visible: screenBox(visible),
        visibleShare: cover > 0 ? maskCover(visible) / cover : 0,
      };
    }
    if (!shot || !actors) return look;
    look.probes = Object.fromEntries(
      Object.entries(PROBES[shot]).map(([name, box]) => [
        name,
        probeColour(frame, box, PROBE_FRAME),
      ]),
    );
    look.cab = screenBox(readMask(stage));
    return look;
  };

  place();
  const staged =
    actors && params.fx && capture
      ? (await import("../cameraFx.ts")).stageFx(params.fx, {
          quality,
          world,
          ground: cityView.drawn,
          city,
          cab: actors.pose,
          car: params.car ?? "cabbie",
          exhaust: params.exhaust ?? 0,
          rival: actors.rival,
          cheer: actors.cheer,
          shield: actors.shield,
          water: waterSurface(city.areas, cityView.surface, city.terrain.waterLevel),
          camera: stage.camera,
          height: stage.height,
          time: capture.CAPTURE_TIME,
        })
      : undefined;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const grade = reducedMotion ? 0 : (staged?.boostGrade ?? 0);
  stage.setBoostGrade(grade);
  stage.setSpeedBlur(speedBlurStrength(params.blur ?? 0, reducedMotion, grade));
  tint.set(grade);
  if (staged) {
    stage.scene.add(staged.root);
    window.addEventListener("pagehide", () => staged.dispose(), { once: true });
  }
  await stage.warm([]);

  let frames = 0;
  let last = performance.now();
  let shown = buildCameraUrlSearch(params, opts.uiParam);
  const frame = (now: number): void => {
    const step = Math.min(0.1, (now - last) / 1000);
    last = now;
    const boost = held.has("ShiftLeft") || held.has("ShiftRight") ? BOOST : 1;
    const speed = FLY_SPEED * step * boost;
    const forward = axis(held, "KeyW", "KeyS");
    const right = axis(held, "KeyD", "KeyA");
    const up = axis(held, "KeyE", "KeyQ");
    if (forward || right || up) params = fly(params, forward * speed, right * speed, up * speed);
    draw(now);
    window.__camera.stats = {
      calls: stage.renderer.info.render.calls,
      triangles: stage.renderer.info.render.triangles,
      dressing,
      fxInstances: staged?.count() ?? 0,
      fxMeshes: staged ? fxMeshes(staged.root, quality.shadowMapSize > 0) : [],
      fxPools: staged?.pools() ?? [],
      gpu: timer?.times,
    };
    const search = buildCameraUrlSearch(params, opts.uiParam);
    if (search !== shown) {
      shown = search;
      history.replaceState(null, "", `?${search}`);
      window.__camera.params = params;
    }
    frames += 1;
    if (frames === SETTLE_FRAMES) window.__camera.ready = true;
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}
