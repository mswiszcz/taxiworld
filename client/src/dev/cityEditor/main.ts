import {
  CITIES,
  applyDistrict,
  emptyCityEdits,
  isDistrict,
  levelDataId,
  pickCityEvents,
  type CityData,
  type CityEdits,
  type CityEvent,
} from "@taxiworld/shared";
import { loadCityAssets } from "../../render/cityView.ts";
import { loadFacadeTiles } from "../../render/facadeAtlas.ts";
import { releaseKtx2 } from "../../render/ktx2.ts";
import { loadLibrary } from "../../render/models/library.ts";
import { selectQuality } from "../../render/quality.ts";
import { PROFILE_DEVICES, parseCameraParams } from "../cameraParams.ts";
import {
  SETTLE_FRAMES,
  buildCameraUrlSearch,
  loadCityStatic,
  runCaptureCameraMode,
} from "./cameraSession.ts";
import "./cityEditor.css";
import { EditorOverlayScene } from "./overlayScene.ts";
import { EditorState } from "./state.ts";
import { CITY_EDITOR_API_PREFIX } from "./types.ts";
import { mountEditorUi, type EditorUiHandle } from "./ui.ts";

window.__camera = { ready: false };

interface LoadCityResponse {
  city: CityData;
  edits: CityEdits;
  hasEditsFile: boolean;
  availableCities: string[];
}

async function fetchCityPayload(cityId: string): Promise<LoadCityResponse> {
  const response = await fetch(`${CITY_EDITOR_API_PREFIX}/${encodeURIComponent(cityId)}`);
  if (!response.ok) {
    throw new Error(`Failed to load "${cityId}": ${response.status} ${response.statusText}`);
  }
  return (await response.json()) as LoadCityResponse;
}

async function start(): Promise<void> {
  const rawQuery = new URLSearchParams(window.location.search);
  const uiParam = rawQuery.get("ui");
  const params = parseCameraParams(window.location.search);
  window.__camera.params = params;

  const isCaptureDefault = Boolean(params.shot || params.cab || params.landmark);
  if (uiParam === "0" || (uiParam !== "1" && isCaptureDefault)) {
    await runCaptureCameraMode(params, { headlessUi: uiParam === "0", uiParam });
    return;
  }

  const quality = selectQuality(PROFILE_DEVICES[params.profile]);
  const baseCityId = levelDataId(params.city);
  let payload: LoadCityResponse;
  let readOnlyReason: string | undefined;
  let assets: Awaited<ReturnType<typeof loadCityAssets>>;
  try {
    const payloadPromise = fetchCityPayload(baseCityId).catch(async () => {
      readOnlyReason = "Read-only static city load (editor endpoint unavailable)";
      return {
        city: await loadCityStatic(params.city),
        edits: emptyCityEdits(),
        hasEditsFile: false,
        availableCities: [...CITIES],
      };
    });
    [payload, assets] = await Promise.all([
      payloadPromise,
      loadCityAssets(quality, Infinity),
      loadFacadeTiles(quality.facadeTile),
      params.day && loadLibrary(quality),
    ]);
  } finally {
    releaseKtx2();
  }

  const districtView = isDistrict(params.city);
  if (districtView) {
    readOnlyReason = `Switch to full city (${baseCityId}) to save edits`;
  }
  const editorCity = districtView ? applyDistrict(payload.city, params.city) : payload.city;
  const visualCity = districtView ? payload.city : undefined;
  const dayEvents: CityEvent[] =
    params.day && !districtView ? pickCityEvents(payload.city, params.day) : [];

  const canvas = document.createElement("canvas");
  canvas.className = "ce-canvas";
  document.body.replaceChildren(canvas);

  const state = new EditorState(editorCity, payload.edits);
  const hasCoords = rawQuery.has("x") || rawQuery.has("y");
  const spawn = state.effectiveCity().spawnPoints[0];
  const startParams =
    !hasCoords && baseCityId !== "london" && spawn
      ? { ...params, x: spawn[0], y: spawn[1] }
      : params;
  window.__camera.params = startParams;

  const uiRef: { current?: EditorUiHandle } = {};

  const scene = new EditorOverlayScene(
    canvas,
    quality,
    assets,
    state,
    {
      onSelectionChange: () => uiRef.current?.refresh(),
      onEditsChange: () => uiRef.current?.refresh(),
      onCursorMove: (x, y, z) => uiRef.current?.setCursor(x, y, z),
      onToast: (msg, ok) => uiRef.current?.toast(msg, ok),
    },
    { cameraParams: startParams, dayEvents, visualCity },
  );

  const availableCities = Array.from(new Set([...payload.availableCities, ...CITIES])).sort();

  const ui = mountEditorUi(
    params.city,
    availableCities,
    state,
    scene,
    {
      onSelectCity: (nextCity) => {
        if (state.dirty && !window.confirm(`Discard unsaved changes in "${params.city}"?`)) {
          ui.refresh();
          return;
        }
        const nextUrl = new URL(window.location.href);
        nextUrl.search = new URLSearchParams({
          city: nextCity,
          profile: scene.camera.params.profile,
          ...(uiParam === "1" ? { ui: "1" } : {}),
        }).toString();
        window.location.href = nextUrl.toString();
      },
      onSelectProfile: (nextProfile) => {
        const nextUrl = new URL(window.location.href);
        nextUrl.search = buildCameraUrlSearch(
          { ...scene.camera.params, profile: nextProfile },
          uiParam,
        );
        window.location.href = nextUrl.toString();
      },
      onSelectShot: (shot) => {
        const nextUrl = new URL(window.location.href);
        nextUrl.search = new URLSearchParams({
          shot,
          profile: scene.camera.params.profile,
        }).toString();
        window.location.href = nextUrl.toString();
      },
      onSave: async () => {
        try {
          const res = await fetch(`${CITY_EDITOR_API_PREFIX}/${encodeURIComponent(baseCityId)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(state.edits),
          });
          const data = (await res.json()) as { ok?: boolean; error?: string; cityHash?: string };
          if (!res.ok || !data.ok) {
            ui.toast(data.error ?? `Save failed (${res.status})`, false);
            return;
          }
          state.markSaved();
          scene.rebuildCityView();
          ui.refresh();
          ui.toast(
            `Saved ${baseCityId}.edits.json & ${baseCityId}.json (${data.cityHash ?? ""})`,
            true,
          );
        } catch (error) {
          ui.toast(`Save failed: ${String(error)}`, false);
        }
      },
      onBake: async () => {
        ui.toast(`Baking ${baseCityId} packs…`);
        try {
          const res = await fetch(
            `${CITY_EDITOR_API_PREFIX}/${encodeURIComponent(baseCityId)}/bake`,
            {
              method: "POST",
            },
          );
          const data = (await res.json()) as { ok?: boolean; error?: string };
          if (!res.ok || !data.ok) {
            ui.toast(data.error ?? `Bake failed (${res.status})`, false);
            return;
          }
          ui.toast(`Baked ${baseCityId} city packs`, true);
        } catch (error) {
          ui.toast(`Bake failed: ${String(error)}`, false);
        }
      },
    },
    { initialMood: startParams.mood ?? "sunny", readOnlyReason },
  );
  uiRef.current = ui;

  window.__camera.look = () => scene.look();
  window.addEventListener("resize", () => scene.stage.resize());
  await scene.stage.warm([]);

  let frames = 0;
  let last = performance.now();
  let shown = buildCameraUrlSearch(scene.camera.params, uiParam);
  if (rawQuery.toString() !== shown && !hasCoords && baseCityId !== "london" && spawn) {
    history.replaceState(null, "", `?${shown}`);
  }

  const loop = (now: number): void => {
    const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
    last = now;
    scene.renderFrame(dt, now / 1000);
    ui.updateMinimap();
    window.__camera.stats = scene.stats();
    if (scene.camera.mode === "fly") {
      const nextSearch = buildCameraUrlSearch(scene.camera.params, uiParam);
      if (nextSearch !== shown) {
        shown = nextSearch;
        history.replaceState(null, "", `?${nextSearch}`);
        window.__camera.params = scene.camera.params;
      }
    }
    frames += 1;
    if (frames === SETTLE_FRAMES) window.__camera.ready = true;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  window.__camera.error = message;
  const el = document.getElementById("editor-loading");
  if (el) {
    el.textContent = `City Editor failed to load: ${message}`;
  } else {
    document.body.textContent = message;
  }
  console.error(error);
});
