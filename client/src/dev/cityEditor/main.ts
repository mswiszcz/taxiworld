import type { CityData, CityEdits } from "@taxiworld/shared";
import { loadCityAssets } from "../../render/cityView.ts";
import { loadFacadeTiles } from "../../render/facadeAtlas.ts";
import { releaseKtx2 } from "../../render/ktx2.ts";
import { selectQuality } from "../../render/quality.ts";
import { PROFILE_DEVICES } from "../cameraParams.ts";
import { CITY_EDITOR_API_PREFIX } from "../cityEditorEndpoint.ts";
import "./cityEditor.css";
import { EditorOverlayScene } from "./overlayScene.ts";
import { EditorState } from "./state.ts";
import { mountEditorUi, type EditorUiHandle } from "./ui.ts";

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
  const params = new URLSearchParams(window.location.search);
  const cityId = params.get("city") || "london";

  const quality = selectQuality(PROFILE_DEVICES.desktop);
  let payload: LoadCityResponse;
  let assets: Awaited<ReturnType<typeof loadCityAssets>>;
  try {
    [payload, assets] = await Promise.all([
      fetchCityPayload(cityId),
      loadCityAssets(quality, Infinity),
      loadFacadeTiles(quality.facadeTile),
    ]);
  } finally {
    releaseKtx2();
  }

  const canvas = document.createElement("canvas");
  canvas.className = "ce-canvas";
  document.body.replaceChildren(canvas);

  const state = new EditorState(payload.city, payload.edits);
  const uiRef: { current?: EditorUiHandle } = {};

  const scene = new EditorOverlayScene(canvas, quality, assets, state, {
    onSelectionChange: () => uiRef.current?.refresh(),
    onEditsChange: () => uiRef.current?.refresh(),
    onCursorMove: (x, y, z) => uiRef.current?.setCursor(x, y, z),
    onToast: (msg, ok) => uiRef.current?.toast(msg, ok),
  });

  const ui = mountEditorUi(cityId, payload.availableCities, state, scene, {
    onSelectCity: (nextCity) => {
      if (state.dirty && !window.confirm(`Discard unsaved changes in "${cityId}"?`)) {
        ui.refresh();
        return;
      }
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set("city", nextCity);
      nextUrl.searchParams.delete("x");
      nextUrl.searchParams.delete("y");
      window.location.href = nextUrl.toString();
    },
    onSave: async () => {
      try {
        const res = await fetch(`${CITY_EDITOR_API_PREFIX}/${encodeURIComponent(cityId)}`, {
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
        ui.refresh();
        ui.toast(`Saved ${cityId}.edits.json & ${cityId}.json (${data.cityHash ?? ""})`, true);
      } catch (error) {
        ui.toast(`Save failed: ${String(error)}`, false);
      }
    },
    onBake: async () => {
      ui.toast(`Baking ${cityId} packs…`);
      try {
        const res = await fetch(`${CITY_EDITOR_API_PREFIX}/${encodeURIComponent(cityId)}/bake`, {
          method: "POST",
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          ui.toast(data.error ?? `Bake failed (${res.status})`, false);
          return;
        }
        ui.toast(`Baked ${cityId} city packs`, true);
      } catch (error) {
        ui.toast(`Bake failed: ${String(error)}`, false);
      }
    },
  });
  uiRef.current = ui;

  window.addEventListener("resize", () => scene.stage.resize());

  let last = performance.now();
  const loop = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    scene.renderFrame(dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

start().catch((error) => {
  const el = document.getElementById("editor-loading");
  if (el) {
    el.textContent = `City Editor failed to load: ${error instanceof Error ? error.message : String(error)}`;
  }
  console.error(error);
});
