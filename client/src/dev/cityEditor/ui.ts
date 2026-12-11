import {
  CITY_EVENT_KINDS,
  CITY_MOODS,
  COIN_SITE_KINDS,
  SCATTER_KINDS,
  bridgeMidpoint,
  projectLatLon,
  type CityEventKind,
  type CityId,
  type CityMood,
  type CoinSiteKind,
  type RampProp,
  type RampStyle,
  type RoadKind,
  type ScatterKind,
  type SmashableKind,
  type SpawnMergeMode,
  type Vec2,
} from "@taxiworld/shared";
import { ELIZABETH_TOWER_AT, resolvePodiumAnchor } from "../../game/podiumLayout.ts";
import { el, setText } from "../../ui/dom.ts";
import {
  PROFILE_NAMES,
  SHOT_NAMES,
  cameraSearch,
  type CameraShot,
  type ProfileName,
} from "../cameraParams.ts";
import { isTyping } from "../devPanel.ts";
import { EditorMinimap } from "./minimap.ts";
import { EditorOverlayScene } from "./overlayScene.ts";
import { EditorState, snapToNearestRoad } from "./state.ts";
import {
  EDITOR_LAYERS,
  type CameraMode,
  type EditorLayer,
  type EditorSelection,
  type GizmoMode,
  type PlacementPreset,
} from "./types.ts";

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;
const SMASHABLE_KINDS: readonly SmashableKind[] = [
  "stall",
  "bin",
  "bollard",
  "cone",
  "barrier",
  "bump_sign",
  "road_end_sign",
];

export interface EditorUiActions {
  onSelectCity: (cityId: string) => void;
  onSelectProfile: (profile: ProfileName) => void;
  onSelectShot: (shot: CameraShot) => void;
  onSave: () => Promise<void>;
  onBake: () => Promise<void>;
}

export interface EditorUiOptions {
  initialMood?: CityMood;
  readOnlyReason?: string;
}

export interface EditorUiHandle {
  refresh: () => void;
  refreshInspector: () => void;
  updateMinimap: (force?: boolean) => void;
  setCursor: (x: number, y: number, z: number) => void;
  toast: (message: string, ok?: boolean) => void;
  dispose: () => void;
}

function numField(
  label: string,
  value: number,
  step: number,
  onCommit: (next: number) => void,
): HTMLElement {
  const input = el("input", {
    type: "number",
    class: "ce-input",
    step: String(step),
  }) as HTMLInputElement;
  input.value = String(Math.round(value * 1000) / 1000);
  input.addEventListener("change", () => {
    const parsed = Number(input.value);
    if (Number.isFinite(parsed)) onCommit(parsed);
  });
  return el("div", { class: "ce-field" }, el("label", {}, label), input);
}

function textField(label: string, value: string, onCommit: (next: string) => void): HTMLElement {
  const input = el("input", { type: "text", class: "ce-input" }) as HTMLInputElement;
  input.value = value;
  input.addEventListener("change", () => onCommit(input.value.trim()));
  return el("div", { class: "ce-field" }, el("label", {}, label), input);
}

function rangeNumField(
  label: string,
  value: number,
  opts: {
    min: number;
    max: number;
    step: number;
    onLive: (next: number) => void;
    onCommit: (next: number) => void;
  },
): HTMLElement {
  const rounded = Math.round(value * 1000) / 1000;
  const range = el("input", {
    type: "range",
    class: "ce-range",
    min: String(opts.min),
    max: String(opts.max),
    step: String(opts.step),
  }) as HTMLInputElement;
  range.value = String(Math.min(opts.max, Math.max(opts.min, rounded)));

  const num = el("input", {
    type: "number",
    class: "ce-input ce-range-num",
    step: String(opts.step),
  }) as HTMLInputElement;
  num.value = String(rounded);

  range.addEventListener("input", () => {
    const parsed = Number(range.value);
    if (!Number.isFinite(parsed)) return;
    num.value = String(parsed);
    opts.onLive(parsed);
  });
  range.addEventListener("change", () => {
    const parsed = Number(range.value);
    if (Number.isFinite(parsed)) opts.onCommit(parsed);
  });
  num.addEventListener("change", () => {
    const parsed = Number(num.value);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    range.value = String(Math.min(opts.max, Math.max(opts.min, parsed)));
    opts.onCommit(parsed);
  });

  return el(
    "div",
    { class: "ce-field" },
    el("label", {}, label),
    el("div", { class: "ce-range-row" }, range, num),
  );
}

function selectField<T extends string>(
  label: string,
  value: T,
  options: readonly T[],
  onChange: (next: T) => void,
): HTMLElement {
  const select = el(
    "select",
    { class: "ce-select" },
    ...options.map((opt) => {
      const option = el("option", { value: opt }, opt) as HTMLOptionElement;
      option.selected = opt === value;
      return option;
    }),
  ) as HTMLSelectElement;
  select.addEventListener("change", () => onChange(select.value as T));
  return el("div", { class: "ce-field" }, el("label", {}, label), select);
}

function layerCounts(state: EditorState): Record<EditorLayer, number> {
  const e = state.edits;
  return {
    ramps: e.addProps.filter((p) => p.kind === "ramp" && p.style !== "bump").length,
    bumps: e.addProps.filter((p) => p.kind === "ramp" && p.style === "bump").length,
    props: e.addProps.filter((p) => p.kind !== "ramp").length,
    streetProps: e.streetProps.add.length,
    streetExclusions: e.streetProps.exclude.length,
    podium: e.podium ? 1 : 0,
    bridges: e.addBridges.length,
    orbs: e.orbSpawns.length,
    coins: e.coinSpawns.manual.length,
    parcels: e.parcelSpawns.manual.length,
    events: e.eventSpawns.manual.length,
  };
}

export function mountEditorUi(
  cityId: string,
  availableCities: readonly string[],
  state: EditorState,
  scene: EditorOverlayScene,
  actions: EditorUiActions,
  options: EditorUiOptions = {},
): EditorUiHandle {
  let currentMood: CityMood = options.initialMood ?? "sunny";
  let leftCollapsed = false;
  let cleanView = false;

  const citySelect = el(
    "select",
    { class: "ce-select", title: "Switch city" },
    ...availableCities.map((id) => {
      const opt = el("option", { value: id }, id) as HTMLOptionElement;
      opt.selected = id === cityId;
      return opt;
    }),
  ) as HTMLSelectElement;
  citySelect.addEventListener("change", () => actions.onSelectCity(citySelect.value));

  const profileSelect = el(
    "select",
    { class: "ce-select", title: "Quality profile" },
    ...PROFILE_NAMES.map((profile) => {
      const opt = el("option", { value: profile }, `Profile: ${profile}`) as HTMLOptionElement;
      opt.selected = profile === scene.camera.params.profile;
      return opt;
    }),
  ) as HTMLSelectElement;
  profileSelect.addEventListener("change", () => {
    const nextProfile = profileSelect.value as ProfileName;
    if (state.dirty && !window.confirm(`Discard unsaved changes in "${cityId}"?`)) {
      profileSelect.value = scene.camera.params.profile;
      return;
    }
    actions.onSelectProfile(nextProfile);
  });

  const shotSelect = el(
    "select",
    { class: "ce-select", title: "Capture preset" },
    el("option", { value: "free" }, "Shot: Free"),
    ...SHOT_NAMES.map((shot) => el("option", { value: shot }, `Shot: ${shot}`)),
  ) as HTMLSelectElement;
  shotSelect.addEventListener("change", () => {
    const value = shotSelect.value;
    if (value === "free") return;
    if (state.dirty && !window.confirm(`Discard unsaved changes in "${cityId}"?`)) {
      shotSelect.value = "free";
      return;
    }
    actions.onSelectShot(value as CameraShot);
  });

  const camButtons: Record<CameraMode, HTMLButtonElement> = {
    fly: el("button", { type: "button", class: "ce-btn" }, "3D Fly") as HTMLButtonElement,
    topdown: el("button", { type: "button", class: "ce-btn" }, "Top-Down") as HTMLButtonElement,
    podium: el("button", { type: "button", class: "ce-btn" }, "Podium Shot") as HTMLButtonElement,
  };

  const setCameraMode = (mode: CameraMode): void => {
    scene.camera.setMode(mode, state.effectiveCity(), scene.groundAt, {
      width: window.innerWidth,
      height: window.innerHeight,
    });
    for (const [key, btn] of Object.entries(camButtons)) {
      btn.setAttribute("aria-pressed", String(key === mode));
    }
  };
  for (const [mode, btn] of Object.entries(camButtons)) {
    btn.addEventListener("click", () => setCameraMode(mode as CameraMode));
  }

  const moveBtn = el(
    "button",
    { type: "button", class: "ce-btn" },
    "Move [1]",
  ) as HTMLButtonElement;
  const rotateBtn = el(
    "button",
    { type: "button", class: "ce-btn" },
    "Rotate [2]",
  ) as HTMLButtonElement;
  const scaleBtn = el(
    "button",
    { type: "button", class: "ce-btn" },
    "Resize [3]",
  ) as HTMLButtonElement;
  const setGizmo = (mode: GizmoMode): void => {
    scene.setGizmoMode(mode);
    moveBtn.setAttribute("aria-pressed", String(mode === "translate"));
    rotateBtn.setAttribute("aria-pressed", String(mode === "rotate"));
    scaleBtn.setAttribute("aria-pressed", String(mode === "scale"));
  };
  moveBtn.addEventListener("click", () => setGizmo("translate"));
  rotateBtn.addEventListener("click", () => setGizmo("rotate"));
  scaleBtn.addEventListener("click", () => setGizmo("scale"));

  const groundSnapCheck = el("input", { type: "checkbox" }) as HTMLInputElement;
  groundSnapCheck.checked = state.snap.ground;
  groundSnapCheck.addEventListener("change", () => {
    state.snap.ground = groundSnapCheck.checked;
    scene.syncSelectionGizmo();
  });

  const roadSnapCheck = el("input", { type: "checkbox" }) as HTMLInputElement;
  roadSnapCheck.checked = state.snap.road;
  roadSnapCheck.addEventListener("change", () => {
    state.snap.road = roadSnapCheck.checked;
  });

  const gridToggleBtn = el(
    "button",
    { type: "button", class: "ce-btn", title: "Toggle 3D grid [G]" },
    "Grid [G]",
  ) as HTMLButtonElement;
  gridToggleBtn.setAttribute("aria-pressed", String(state.snap.showGrid));
  const setGridShown = (shown: boolean): void => {
    state.snap.showGrid = shown;
    gridToggleBtn.setAttribute("aria-pressed", String(shown));
    scene.syncGridVisual();
  };
  gridToggleBtn.addEventListener("click", () => setGridShown(!state.snap.showGrid));

  const gridSelect = el(
    "select",
    { class: "ce-select", title: "Grid snap" },
    ...[0, 0.5, 1, 2, 5].map((step) => {
      const opt = el(
        "option",
        { value: String(step) },
        step === 0 ? "Grid: Off" : `Grid: ${step}m`,
      ) as HTMLOptionElement;
      opt.selected = state.snap.grid === step;
      return opt;
    }),
  ) as HTMLSelectElement;
  gridSelect.addEventListener("change", () => {
    state.snap.grid = Number(gridSelect.value);
    if (state.snap.grid > 0 && !state.snap.showGrid) {
      setGridShown(true);
      return;
    }
    scene.syncGridVisual();
  });

  const rotateSnapSelect = el(
    "select",
    { class: "ce-select", title: "Rotation snap" },
    ...[0, 5, 15, 45, 90].map((deg) => {
      const opt = el(
        "option",
        { value: String(deg) },
        deg === 0 ? "Rot: Off" : `Rot: ${deg}°`,
      ) as HTMLOptionElement;
      opt.selected = state.snap.rotateDeg === deg;
      return opt;
    }),
  ) as HTMLSelectElement;
  rotateSnapSelect.addEventListener("change", () => {
    state.snap.rotateDeg = Number(rotateSnapSelect.value);
    renderInspector();
  });

  const moodSelect = el(
    "select",
    { class: "ce-select", title: "City mood" },
    ...CITY_MOODS.map((m) => {
      const opt = el("option", { value: m }, `Mood: ${m}`) as HTMLOptionElement;
      opt.selected = m === currentMood;
      return opt;
    }),
  ) as HTMLSelectElement;
  moodSelect.addEventListener("change", () => {
    currentMood = moodSelect.value as CityMood;
    scene.camera.params = { ...scene.camera.params, mood: currentMood };
    scene.setMood(currentMood);
  });

  const copyUrlBtn = el(
    "button",
    { type: "button", class: "ce-btn", title: "Copy shareable camera URL" },
    "Copy URL",
  ) as HTMLButtonElement;
  const mapToggleBtn = el(
    "button",
    { type: "button", class: "ce-btn", title: "Toggle minimap [M]", "aria-pressed": "true" },
    "Map [M]",
  ) as HTMLButtonElement;
  const hideUiBtn = el(
    "button",
    { type: "button", class: "ce-btn", title: "Toggle clean camera view [H]" },
    "Hide UI [H]",
  ) as HTMLButtonElement;
  const showUiBtn = el(
    "button",
    { type: "button", class: "ce-show-ui", hidden: true, title: "Show City Editor UI [H]" },
    "Show Editor [H]",
  ) as HTMLButtonElement;

  const undoBtn = el("button", { type: "button", class: "ce-btn" }, "Undo") as HTMLButtonElement;
  const redoBtn = el("button", { type: "button", class: "ce-btn" }, "Redo") as HTMLButtonElement;
  const rebuildBtn = el(
    "button",
    { type: "button", class: "ce-btn" },
    "Rebuild 3D",
  ) as HTMLButtonElement;
  const saveBtn = el(
    "button",
    { type: "button", class: "ce-btn ce-btn--primary" },
    "Save",
  ) as HTMLButtonElement;
  const bakeBtn = el(
    "button",
    { type: "button", class: "ce-btn" },
    "Bake Packs",
  ) as HTMLButtonElement;
  if (options.readOnlyReason) {
    saveBtn.disabled = true;
    saveBtn.title = options.readOnlyReason;
    bakeBtn.disabled = true;
    bakeBtn.title = options.readOnlyReason;
  }
  const railToggleBtn = el(
    "button",
    { type: "button", class: "ce-btn", title: "Toggle left rail" },
    "Layers",
  ) as HTMLButtonElement;

  copyUrlBtn.addEventListener("click", () => {
    const query = cameraSearch(scene.camera.params);
    const shareUrl = `${window.location.origin}${window.location.pathname}?${query}`;
    if (!navigator.clipboard) {
      toast(shareUrl, true);
      return;
    }
    void navigator.clipboard.writeText(shareUrl).then(
      () => toast("Copied camera URL", true),
      () => toast("Clipboard copy failed", false),
    );
  });

  undoBtn.addEventListener("click", () => {
    if (state.undo()) {
      scene.rebuildAllOverlays();
      refresh();
    }
  });
  redoBtn.addEventListener("click", () => {
    if (state.redo()) {
      scene.rebuildAllOverlays();
      refresh();
    }
  });
  rebuildBtn.addEventListener("click", () => {
    scene.rebuildCityView();
    toast("Rebuilt full 3D city mesh", true);
  });
  saveBtn.addEventListener("click", () => {
    if (options.readOnlyReason) {
      toast(options.readOnlyReason, false);
      return;
    }
    void actions.onSave();
  });
  bakeBtn.addEventListener("click", () => {
    if (options.readOnlyReason) {
      toast(options.readOnlyReason, false);
      return;
    }
    void actions.onBake();
  });

  const topbar = el(
    "header",
    { class: "ce-panel ce-topbar" },
    railToggleBtn,
    el("span", { class: "ce-brand" }, "CITY EDITOR"),
    citySelect,
    profileSelect,
    shotSelect,
    el("div", { class: "ce-sep" }),
    el("div", { class: "ce-group" }, camButtons.fly, camButtons.topdown, camButtons.podium),
    el("div", { class: "ce-sep" }),
    el("div", { class: "ce-group" }, moveBtn, rotateBtn, scaleBtn),
    el("div", { class: "ce-sep" }),
    el(
      "div",
      { class: "ce-group" },
      el("label", { class: "ce-check" }, groundSnapCheck, "Ground"),
      el("label", { class: "ce-check" }, roadSnapCheck, "Road"),
      gridToggleBtn,
      gridSelect,
      rotateSnapSelect,
    ),
    el("div", { class: "ce-sep" }),
    moodSelect,
    copyUrlBtn,
    mapToggleBtn,
    hideUiBtn,
    el("div", { class: "ce-sep" }),
    el("div", { class: "ce-group" }, undoBtn, redoBtn, rebuildBtn, saveBtn, bakeBtn),
  );

  const layersWrap = el("div", {});
  const paletteWrap = el("div", {});
  const itemsListWrap = el("div", { class: "ce-list" });
  const suppressedListWrap = el("div", { class: "ce-list" });

  const leftRail = el(
    "aside",
    { class: "ce-panel ce-rail-left" },
    el(
      "div",
      { class: "ce-scroll" },
      el("section", { class: "ce-section" }, el("h3", {}, "Layers"), layersWrap),
      el("section", { class: "ce-section" }, el("h3", {}, "Placement Palette"), paletteWrap),
      el("section", { class: "ce-section" }, el("h3", {}, "Edited Items"), itemsListWrap),
      el("section", { class: "ce-section" }, el("h3", {}, "Suppressed Auto"), suppressedListWrap),
    ),
  );

  railToggleBtn.addEventListener("click", () => {
    leftCollapsed = !leftCollapsed;
    leftRail.setAttribute("data-collapsed", String(leftCollapsed));
    railToggleBtn.setAttribute("aria-pressed", String(!leftCollapsed));
  });

  const inspectorBody = el("div", {});
  const rightRail = el(
    "aside",
    { class: "ce-panel ce-rail-right" },
    el("section", { class: "ce-section" }, el("h3", {}, "Inspector"), inspectorBody),
  );

  const cursorStatus = el("span", {}, "x: 0.0  y: 0.0  z: 0.0");
  const toolStatus = el("span", {}, "Mode: Select");
  const dirtyStatus = el("span", {}, "Clean");
  const statusbar = el(
    "footer",
    { class: "ce-panel ce-statusbar" },
    cursorStatus,
    toolStatus,
    el(
      "span",
      { class: "ce-muted" },
      "Drag: Look · WASD+QE: Fly · Shift: Boost · 1/2/3: Gizmo · G: Grid · M: Map · H: Hide UI · F: Focus · Cmd+D: Dup · Del: Remove · Cmd+S: Save",
    ),
    dirtyStatus,
  );

  const toastEl = el("div", { class: "ce-toast", hidden: true });
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const toast = (message: string, ok?: boolean): void => {
    if (ok === undefined) delete toastEl.dataset.ok;
    else toastEl.dataset.ok = String(ok);
    setText(toastEl, message);
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2600);
  };

  const smashKindSelect = el(
    "select",
    { class: "ce-select" },
    ...(["stall", "bin", "bollard", "cone", "barrier", "blockade"] as const).map((k) =>
      el("option", { value: k }, k),
    ),
  ) as HTMLSelectElement;
  const streetKindSelect = el(
    "select",
    { class: "ce-select" },
    ...SCATTER_KINDS.map((k) => el("option", { value: k }, k)),
  ) as HTMLSelectElement;
  const eventKindSelect = el(
    "select",
    { class: "ce-select" },
    ...CITY_EVENT_KINDS.map((k) => el("option", { value: k }, k)),
  ) as HTMLSelectElement;

  const activateTool = (preset: PlacementPreset): void => {
    state.tool = { mode: "place", preset };
    state.bridgeDraft = [];
    scene.syncSelectionGizmo();
    refresh();
  };

  const finishBridgeDraft = (): void => {
    if (state.bridgeDraft.length < 2) {
      toast("Place at least 2 bridge points first.", false);
      return;
    }
    state.addBridge(state.bridgeDraft);
    state.bridgeDraft = [];
    state.tool = { mode: "select" };
    scene.rebuildLayer("bridges");
    scene.syncSelectionGizmo();
    refresh();
  };

  const renderPalette = (): void => {
    const active = state.tool.mode === "place" ? state.tool.preset : null;
    const toolBtn = (label: string, preset: PlacementPreset, pressed: boolean) => {
      const btn = el("button", { type: "button", class: "ce-btn" }, label) as HTMLButtonElement;
      btn.setAttribute("aria-pressed", String(pressed));
      btn.addEventListener("click", () => {
        if (pressed) {
          state.tool = { mode: "select" };
          state.bridgeDraft = [];
          refresh();
        } else {
          activateTool(preset);
        }
      });
      return btn;
    };

    const mergeToggle = (
      label: string,
      category: "coins" | "parcels" | "events",
      mode: SpawnMergeMode,
    ) => {
      const btn = el(
        "button",
        { type: "button", class: "ce-btn", title: "Toggle Merge vs Manual-only" },
        `${label}: ${mode.toUpperCase()}`,
      ) as HTMLButtonElement;
      btn.setAttribute("aria-pressed", String(mode === "manual"));
      btn.addEventListener("click", () => {
        const next: SpawnMergeMode = mode === "merge" ? "manual" : "merge";
        state.setMergeMode(category, next);
        scene.rebuildLayer(category);
        refresh();
      });
      return btn;
    };

    const importOrbsBtn = el(
      "button",
      { type: "button", class: "ce-btn" },
      "Import Orbs",
    ) as HTMLButtonElement;
    importOrbsBtn.disabled = state.edits.orbSpawns.length > 0;
    importOrbsBtn.addEventListener("click", () => {
      const imported = state.importDefaultOrbs(state.baseCity.id as CityId);
      scene.rebuildLayer("orbs");
      scene.syncSelectionGizmo();
      refresh();
      toast(`Imported ${imported.length} default orb pedestal(s)`, true);
    });

    const previewEventsCheck = el("input", { type: "checkbox" }) as HTMLInputElement;
    previewEventsCheck.addEventListener("change", () => {
      scene.setPreviewAutoEvents(previewEventsCheck.checked);
    });

    const finishBridgeBtn = el(
      "button",
      { type: "button", class: "ce-btn ce-btn--primary" },
      `Finish Bridge (${state.bridgeDraft.length})`,
    ) as HTMLButtonElement;
    finishBridgeBtn.hidden = active?.category !== "bridge";
    finishBridgeBtn.addEventListener("click", finishBridgeDraft);

    paletteWrap.replaceChildren(
      el(
        "div",
        { class: "ce-palette" },
        toolBtn(
          "+ Park Ramp",
          { category: "ramp", style: "park" },
          active?.category === "ramp" && active.style === "park",
        ),
        toolBtn(
          "+ Plaza Ramp",
          { category: "ramp", style: "plaza" },
          active?.category === "ramp" && active.style === "plaza",
        ),
        toolBtn("+ Speed Bump", { category: "bump" }, active?.category === "bump"),
        toolBtn("+ Bridge", { category: "bridge" }, active?.category === "bridge"),
        toolBtn("+ End Stage", { category: "podium" }, active?.category === "podium"),
        toolBtn("+ Chaos Orb", { category: "orb" }, active?.category === "orb"),
        toolBtn(
          "+ Coin Trail",
          { category: "coin", shape: "trail", siteKind: "major" },
          active?.category === "coin" && active.shape === "trail",
        ),
        toolBtn(
          "+ Coin Ring",
          { category: "coin", shape: "ring", siteKind: "ramp" },
          active?.category === "coin" && active.shape === "ring",
        ),
        toolBtn("+ Gift Spot", { category: "parcel" }, active?.category === "parcel"),
        toolBtn(
          "+ Prop Exclusion",
          { category: "streetExclusion", radius: 8 },
          active?.category === "streetExclusion",
        ),
      ),
      el("div", { class: "ce-row", style: "margin-top:6px" }, finishBridgeBtn),
      el(
        "div",
        { class: "ce-row", style: "margin-top:6px" },
        smashKindSelect,
        toolBtn(
          "+ Prop",
          {
            category: "smashable",
            propKind: smashKindSelect.value as SmashableKind | "blockade",
          },
          active?.category === "smashable",
        ),
      ),
      el(
        "div",
        { class: "ce-row" },
        streetKindSelect,
        toolBtn(
          "+ Street",
          { category: "streetProp", propKind: streetKindSelect.value as ScatterKind },
          active?.category === "streetProp",
        ),
      ),
      el(
        "div",
        { class: "ce-row" },
        eventKindSelect,
        toolBtn(
          "+ Event",
          { category: "event", eventKind: eventKindSelect.value as CityEventKind },
          active?.category === "event",
        ),
      ),
      el(
        "div",
        { class: "ce-palette", style: "margin-top:6px" },
        mergeToggle("Coins", "coins", state.edits.coinSpawns.mode),
        mergeToggle("Gifts", "parcels", state.edits.parcelSpawns.mode),
        mergeToggle("Events", "events", state.edits.eventSpawns.mode),
        importOrbsBtn,
      ),
      el(
        "label",
        { class: "ce-check", style: "margin-top:6px" },
        previewEventsCheck,
        "Preview today's auto events",
      ),
    );
  };

  const renderLayers = (): void => {
    const counts = layerCounts(state);
    layersWrap.replaceChildren(
      ...EDITOR_LAYERS.map((layer) => {
        const check = el("input", { type: "checkbox" }) as HTMLInputElement;
        check.checked = state.visibleLayers.has(layer.id);
        check.addEventListener("change", () => {
          state.toggleLayer(layer.id);
          scene.syncLayerVisibility();
        });
        return el(
          "div",
          { class: "ce-layer-row" },
          el(
            "label",
            { class: "ce-check" },
            check,
            el("span", { class: "ce-dot", style: `background:${layer.color}` }),
            layer.label,
          ),
          el("span", { class: "ce-count" }, String(counts[layer.id])),
        );
      }),
    );
  };

  const isSelected = (candidate: EditorSelection): boolean =>
    JSON.stringify(state.selection) === JSON.stringify(candidate);

  const renderLists = (): void => {
    const entries: { label: string; meta: string; sel: EditorSelection; layer: EditorLayer }[] = [];
    for (const p of state.edits.addProps) {
      const isBump = p.kind === "ramp" && p.style === "bump";
      entries.push({
        label:
          p.kind === "ramp" ? (isBump ? "Speed Bump" : `Ramp (${p.style ?? "plaza"})`) : p.kind,
        meta: `${p.position[0].toFixed(0)},${p.position[1].toFixed(0)}`,
        sel: { kind: "addProp", editorId: p.editorId },
        layer: p.kind === "ramp" ? (isBump ? "bumps" : "ramps") : "props",
      });
    }
    for (const b of state.edits.addBridges) {
      const mid = bridgeMidpoint(b.points);
      entries.push({
        label: b.name ?? "Custom Bridge",
        meta: `${mid[0].toFixed(0)},${mid[1].toFixed(0)}`,
        sel: { kind: "addBridge", editorId: b.editorId },
        layer: "bridges",
      });
    }
    for (const sp of state.edits.streetProps.add) {
      entries.push({
        label: sp.kind,
        meta: `${sp.position[0].toFixed(0)},${sp.position[1].toFixed(0)}`,
        sel: { kind: "streetAdd", editorId: sp.editorId },
        layer: "streetProps",
      });
    }
    for (const ex of state.edits.streetProps.exclude) {
      entries.push({
        label: `Exclude r=${ex.radius}`,
        meta: `${ex.position[0].toFixed(0)},${ex.position[1].toFixed(0)}`,
        sel: { kind: "streetExclude", editorId: ex.editorId },
        layer: "streetExclusions",
      });
    }
    if (state.edits.podium) {
      entries.push({
        label: "End Game Stage",
        meta: `${state.edits.podium.position[0].toFixed(0)},${state.edits.podium.position[1].toFixed(0)}`,
        sel: { kind: "podium" },
        layer: "podium",
      });
    }
    for (const orb of state.edits.orbSpawns) {
      entries.push({
        label: `Orb: ${orb.name}`,
        meta: `${orb.position[0].toFixed(0)},${orb.position[1].toFixed(0)}`,
        sel: { kind: "orb", editorId: orb.editorId },
        layer: "orbs",
      });
    }
    for (const c of state.edits.coinSpawns.manual) {
      entries.push({
        label: `Coins (${c.shape})`,
        meta: `${c.position[0].toFixed(0)},${c.position[1].toFixed(0)}`,
        sel: { kind: "coin", editorId: c.editorId },
        layer: "coins",
      });
    }
    for (const p of state.edits.parcelSpawns.manual) {
      entries.push({
        label: p.label ?? "Gift Spot",
        meta: `${p.position[0].toFixed(0)},${p.position[1].toFixed(0)}`,
        sel: { kind: "parcel", editorId: p.editorId },
        layer: "parcels",
      });
    }
    for (const ev of state.edits.eventSpawns.manual) {
      entries.push({
        label: `Event: ${ev.kind}`,
        meta: `${ev.position[0].toFixed(0)},${ev.position[1].toFixed(0)}`,
        sel: { kind: "event", editorId: ev.editorId },
        layer: "events",
      });
    }

    if (entries.length === 0) {
      itemsListWrap.replaceChildren(el("span", { class: "ce-muted" }, "No edits yet."));
    } else {
      itemsListWrap.replaceChildren(
        ...entries.map((item) => {
          const btn = el(
            "button",
            {
              type: "button",
              class: "ce-list-item",
              "data-selected": String(isSelected(item.sel)),
            },
            el("span", {}, item.label),
            el("span", { class: "ce-list-meta" }, item.meta),
          );
          btn.addEventListener("click", () => {
            state.tool = { mode: "select" };
            state.selection = item.sel;
            scene.syncSelectionGizmo();
            refresh();
          });
          btn.addEventListener("dblclick", () => {
            state.selection = item.sel;
            scene.focusSelected();
          });
          return btn;
        }),
      );
    }

    const suppressedNodes: HTMLElement[] = [];
    for (const ex of state.edits.excludeProps) {
      const btn = el("button", { type: "button", class: "ce-btn" }, "Restore") as HTMLButtonElement;
      btn.addEventListener("click", () => {
        state.restorePropExclusion(ex.id);
        scene.rebuildLayer("ramps");
        scene.rebuildLayer("bumps");
        scene.rebuildLayer("props");
        refresh();
      });
      suppressedNodes.push(
        el(
          "div",
          { class: "ce-list-item" },
          el(
            "span",
            {},
            `${ex.kind ?? "prop"} @ ${ex.position[0].toFixed(0)},${ex.position[1].toFixed(0)}`,
          ),
          btn,
        ),
      );
    }
    for (const ex of state.edits.excludeBridges) {
      const btn = el("button", { type: "button", class: "ce-btn" }, "Restore") as HTMLButtonElement;
      btn.addEventListener("click", () => {
        state.restoreBridgeExclusion(ex.id);
        scene.rebuildLayer("bridges");
        refresh();
      });
      suppressedNodes.push(
        el(
          "div",
          { class: "ce-list-item" },
          el(
            "span",
            {},
            `${ex.name ?? "Bridge"} @ ${ex.position[0].toFixed(0)},${ex.position[1].toFixed(0)}`,
          ),
          btn,
        ),
      );
    }
    if (suppressedNodes.length === 0) {
      suppressedListWrap.replaceChildren(el("span", { class: "ce-muted" }, "None"));
    } else {
      suppressedListWrap.replaceChildren(...suppressedNodes);
    }
  };

  const updateAndRebuild = (
    layer: EditorLayer,
    mutator: (draft: typeof state.edits) => void,
  ): void => {
    const next = structuredClone(state.edits);
    mutator(next);
    state.commitEdits(next);
    scene.rebuildLayer(layer);
    scene.syncSelectionGizmo();
    refresh();
  };

  const renderInspector = (): void => {
    const sel = state.selection;
    if (!sel) {
      inspectorBody.replaceChildren(
        el(
          "p",
          { class: "ce-muted" },
          "Click any marker in the 3D scene or choose a placement tool on the left.",
        ),
      );
      return;
    }

    const rotStep = state.snap.rotateDeg > 0 ? state.snap.rotateDeg : 5;
    const blocks: HTMLElement[] = [];
    const actionsRow = el("div", { class: "ce-row", style: "margin-top:8px;flex-wrap:wrap" });

    const duplicateCurrentSelection = (): boolean => {
      if (sel.kind === "autoStreetProp") {
        const item = scene.getAutoStreetItem(sel.index);
        if (!item) return false;
        state.duplicateAutoStreetProp(item);
        return true;
      }
      return state.duplicateSelected();
    };

    const deleteCurrentSelection = (): boolean => {
      if (sel.kind === "autoStreetProp") {
        const item = scene.getAutoStreetItem(sel.index);
        return item ? state.suppressAutoStreetProp(item) : false;
      }
      const anchor = sel.kind === "autoCoin" ? scene.getAutoCoinAnchor(sel.siteIndex) : undefined;
      return state.suppressSelected(anchor);
    };

    const addCommonActions = (opts: {
      canSnap?: boolean;
      canDup?: boolean;
      deleteLabel?: string;
    }) => {
      const focusBtn = el("button", { type: "button", class: "ce-btn" }, "Focus [F]");
      focusBtn.addEventListener("click", () => scene.focusSelected());
      actionsRow.append(focusBtn);

      if (opts.canSnap) {
        const snapBtn = el("button", { type: "button", class: "ce-btn" }, "Snap to Road");
        snapBtn.addEventListener("click", () => {
          const pose =
            sel.kind === "autoStreetProp"
              ? (() => {
                  const item = scene.getAutoStreetItem(sel.index);
                  return item
                    ? {
                        position: item.position,
                        height: scene.getAutoStreetHeight(sel.index),
                        heading: item.heading,
                      }
                    : null;
                })()
              : state.selectionPose(state.effectiveCity(), scene.world);
          if (!pose) return;
          const hit = snapToNearestRoad(state.effectiveCity(), pose.position, 40);
          if (!hit) {
            toast("No drivable road within 40m.", false);
            return;
          }
          const layer = applySnapToSelection(sel, hit);
          if (layer) {
            scene.rebuildAllOverlays();
            refresh();
          }
        });
        actionsRow.append(snapBtn);
      }
      if (opts.canDup) {
        const dupBtn = el("button", { type: "button", class: "ce-btn" }, "Dup [Cmd+D]");
        dupBtn.addEventListener("click", () => {
          if (duplicateCurrentSelection()) {
            scene.rebuildAllOverlays();
            refresh();
          }
        });
        actionsRow.append(dupBtn);
      }
      const delBtn = el(
        "button",
        { type: "button", class: "ce-btn ce-btn--danger" },
        opts.deleteLabel ?? "Delete [Del]",
      );
      delBtn.addEventListener("click", () => {
        if (deleteCurrentSelection()) {
          scene.rebuildAllOverlays();
          refresh();
        }
      });
      actionsRow.append(delBtn);
    };

    const applySnapToSelection = (
      target: EditorSelection,
      hit: NonNullable<ReturnType<typeof snapToNearestRoad>>,
    ): EditorLayer | null => {
      if (target.kind === "autoProp") {
        const updated = state.updatePropFields(target, {
          x: hit.position[0],
          y: hit.position[1],
          heading: hit.heading,
        });
        if (!updated) return null;
        return updated.kind === "ramp" ? (updated.style === "bump" ? "bumps" : "ramps") : "props";
      }
      if (target.kind === "autoStreetProp") {
        const item = scene.getAutoStreetItem(target.index);
        if (!item) return null;
        state.beginEdit();
        const promoted = state.promoteAutoStreetPropToEdit(item, true);
        state.mutateInPlace((draft) => {
          const entry = draft.streetProps.add.find((p) => p.editorId === promoted.editorId);
          if (entry) {
            entry.position = hit.position;
            entry.heading = hit.heading;
          }
        });
        state.endEdit();
        return "streetProps";
      }

      let layer: EditorLayer | null = null;
      const next = structuredClone(state.edits);
      switch (target.kind) {
        case "addProp": {
          const p = next.addProps.find((x) => x.editorId === target.editorId);
          if (p) {
            p.position = hit.position;
            p.heading = hit.heading;
            layer = p.kind === "ramp" ? (p.style === "bump" ? "bumps" : "ramps") : "props";
          }
          break;
        }
        case "streetAdd": {
          const p = next.streetProps.add.find((x) => x.editorId === target.editorId);
          if (p) {
            p.position = hit.position;
            p.heading = hit.heading;
            layer = "streetProps";
          }
          break;
        }
        case "coin": {
          const c = next.coinSpawns.manual.find((x) => x.editorId === target.editorId);
          if (c) {
            c.position = hit.position;
            c.heading = hit.heading;
            layer = "coins";
          }
          break;
        }
        case "parcel": {
          const p = next.parcelSpawns.manual.find((x) => x.editorId === target.editorId);
          if (p) {
            p.position = hit.position;
            layer = "parcels";
          }
          break;
        }
        case "event": {
          const e = next.eventSpawns.manual.find((x) => x.editorId === target.editorId);
          if (e) {
            e.position = hit.position;
            e.heading = hit.heading;
            e.roadWidth = hit.width;
            if (hit.name) e.street = hit.name;
            layer = "events";
          }
          break;
        }
      }
      if (layer) state.commitEdits(next);
      return layer;
    };

    const appendRampControls = (
      prop: RampProp,
      initialTarget: { kind: "addProp"; editorId: string } | { kind: "autoProp"; index: number },
      headerLabel: string,
      poseRow: HTMLElement,
    ): void => {
      let target = initialTarget;
      const isBump = prop.style === "bump";
      const gradeBadge = el("span", { class: "ce-grade" });
      const updateGrade = (length: number, height: number, bump: boolean): void => {
        if (bump) {
          setText(gradeBadge, `Peak ${height.toFixed(2)}m`);
        } else {
          const deg = Math.atan2(height, length) * RAD_TO_DEG;
          const pct = Math.round((height / Math.max(0.1, length)) * 100);
          setText(gradeBadge, `${deg.toFixed(1)}° · ${pct}%`);
        }
      };
      updateGrade(prop.length, prop.height, isBump);

      const applyLive = (patch: { length?: number; width?: number; height?: number }) => {
        const updated = state.updateRampDimensions(target, patch, true);
        if (!updated) return;
        target = { kind: "addProp", editorId: updated.editorId };
        updateGrade(updated.length, updated.height, updated.style === "bump");
        scene.rebuildLayer(updated.style === "bump" ? "bumps" : "ramps");
        scene.syncSelectionGizmo();
      };
      const applyCommit = (patch: {
        length?: number;
        width?: number;
        height?: number;
        style?: RampStyle;
      }) => {
        const updated = state.updateRampDimensions(target, patch, true);
        if (updated) {
          target = { kind: "addProp", editorId: updated.editorId };
        }
        state.endEdit();
        if (!updated) {
          state.updateRampDimensions(target, patch, false);
        }
        scene.rebuildLayer("ramps");
        scene.rebuildLayer("bumps");
        scene.syncSelectionGizmo();
        refresh();
      };

      const lengthSlider = rangeNumField("Length (m)", prop.length, {
        min: 3,
        max: isBump ? 16 : 30,
        step: 0.5,
        onLive: (v) => applyLive({ length: v }),
        onCommit: (v) => applyCommit({ length: v }),
      });
      const heightSlider = rangeNumField("Height (m)", prop.height, {
        min: isBump ? 0.2 : 0.5,
        max: isBump ? 3.5 : 10,
        step: isBump ? 0.05 : 0.1,
        onLive: (v) => applyLive({ height: v }),
        onCommit: (v) => applyCommit({ height: v }),
      });
      const widthSlider = rangeNumField("Width (m)", prop.width, {
        min: 2.5,
        max: 16,
        step: 0.25,
        onLive: (v) => applyLive({ width: v }),
        onCommit: (v) => applyCommit({ width: v }),
      });

      blocks.push(
        el(
          "div",
          { class: "ce-row", style: "justify-content:space-between" },
          el("strong", {}, headerLabel),
          gradeBadge,
        ),
        poseRow,
        el(
          "div",
          { class: "ce-row" },
          selectField<RampStyle>("Style", prop.style ?? "plaza", ["park", "plaza", "bump"], (v) =>
            applyCommit({ style: v }),
          ),
        ),
        ...(isBump
          ? [
              el("div", { class: "ce-row" }, heightSlider),
              el("div", { class: "ce-row" }, widthSlider),
              el("div", { class: "ce-row" }, lengthSlider),
            ]
          : [
              el("div", { class: "ce-row" }, lengthSlider),
              el("div", { class: "ce-row" }, heightSlider),
              el("div", { class: "ce-row" }, widthSlider),
            ]),
      );
    };

    switch (sel.kind) {
      case "addProp": {
        const prop = state.edits.addProps.find((p) => p.editorId === sel.editorId);
        if (!prop) break;
        const layer: EditorLayer =
          prop.kind === "ramp" ? (prop.style === "bump" ? "bumps" : "ramps") : "props";
        const poseRow = el(
          "div",
          { class: "ce-row" },
          numField("X", prop.position[0], 0.5, (v) =>
            updateAndRebuild(layer, (d) => {
              const p = d.addProps.find((x) => x.editorId === sel.editorId);
              if (p) p.position[0] = v;
            }),
          ),
          numField("Y", prop.position[1], 0.5, (v) =>
            updateAndRebuild(layer, (d) => {
              const p = d.addProps.find((x) => x.editorId === sel.editorId);
              if (p) p.position[1] = v;
            }),
          ),
          numField("Heading°", prop.heading * RAD_TO_DEG, rotStep, (v) =>
            updateAndRebuild(layer, (d) => {
              const p = d.addProps.find((x) => x.editorId === sel.editorId);
              if (p) p.heading = v * DEG_TO_RAD;
            }),
          ),
        );
        if (prop.kind === "ramp") {
          appendRampControls(prop, sel, prop.style === "bump" ? "Speed Bump" : "Ramp", poseRow);
          addCommonActions({ canSnap: true, canDup: true });
          break;
        }
        blocks.push(el("div", { class: "ce-row" }, el("strong", {}, prop.kind)), poseRow);
        if (prop.kind === "blockade") {
          blocks.push(
            el(
              "div",
              { class: "ce-row" },
              numField("Width", prop.width, 0.5, (v) =>
                updateAndRebuild("props", (d) => {
                  const p = d.addProps.find((x) => x.editorId === sel.editorId);
                  if (p && p.kind === "blockade" && v > 0) p.width = v;
                }),
              ),
            ),
          );
        } else {
          blocks.push(
            el(
              "div",
              { class: "ce-row" },
              selectField<SmashableKind>("Kind", prop.kind, SMASHABLE_KINDS, (v) =>
                updateAndRebuild("props", (d) => {
                  const p = d.addProps.find((x) => x.editorId === sel.editorId);
                  if (p && p.kind !== "ramp" && p.kind !== "blockade") p.kind = v;
                }),
              ),
            ),
          );
        }
        addCommonActions({ canSnap: true, canDup: true });
        break;
      }

      case "autoProp": {
        const prop = state.baseCity.props[sel.index];
        if (!prop) break;
        const patchAutoProp = (patch: {
          x?: number;
          y?: number;
          heading?: number;
          width?: number;
          smashKind?: SmashableKind;
        }) => {
          if (state.updatePropFields(sel, patch)) {
            scene.rebuildAllOverlays();
            refresh();
          }
        };
        const poseRow = el(
          "div",
          { class: "ce-row" },
          numField("X", prop.position[0], 0.5, (v) => patchAutoProp({ x: v })),
          numField("Y", prop.position[1], 0.5, (v) => patchAutoProp({ y: v })),
          numField("Heading°", prop.heading * RAD_TO_DEG, rotStep, (v) =>
            patchAutoProp({ heading: v * DEG_TO_RAD }),
          ),
        );
        if (prop.kind === "ramp") {
          appendRampControls(
            prop,
            sel,
            prop.style === "bump" ? "Auto Speed Bump" : "Auto Ramp",
            poseRow,
          );
          addCommonActions({ canSnap: true, canDup: true, deleteLabel: "Suppress" });
          break;
        }
        blocks.push(el("div", { class: "ce-row" }, el("strong", {}, `Auto ${prop.kind}`)), poseRow);
        if (prop.kind === "blockade") {
          blocks.push(
            el(
              "div",
              { class: "ce-row" },
              numField("Width", prop.width, 0.5, (v) => {
                if (v > 0) patchAutoProp({ width: v });
              }),
            ),
          );
        } else {
          blocks.push(
            el(
              "div",
              { class: "ce-row" },
              selectField<SmashableKind>("Kind", prop.kind, SMASHABLE_KINDS, (v) =>
                patchAutoProp({ smashKind: v }),
              ),
            ),
          );
        }
        addCommonActions({ canSnap: true, canDup: true, deleteLabel: "Suppress" });
        break;
      }

      case "addBridge":
      case "bridgeVertex": {
        const bridge = state.edits.addBridges.find((b) => b.editorId === sel.editorId);
        if (!bridge) break;
        blocks.push(
          el("div", { class: "ce-row" }, el("strong", {}, bridge.name ?? "Custom Bridge")),
          el(
            "div",
            { class: "ce-row" },
            textField("Name", bridge.name ?? "", (v) =>
              updateAndRebuild("bridges", (d) => {
                const b = d.addBridges.find((x) => x.editorId === sel.editorId);
                if (b) b.name = v || undefined;
              }),
            ),
          ),
          el(
            "div",
            { class: "ce-row" },
            selectField<RoadKind>(
              "Kind",
              bridge.kind,
              ["major", "minor", "service", "pedestrian"],
              (v) =>
                updateAndRebuild("bridges", (d) => {
                  const b = d.addBridges.find((x) => x.editorId === sel.editorId);
                  if (b) b.kind = v;
                }),
            ),
            numField("Width", bridge.width, 0.5, (v) =>
              updateAndRebuild("bridges", (d) => {
                const b = d.addBridges.find((x) => x.editorId === sel.editorId);
                if (b && v > 0) b.width = v;
              }),
            ),
          ),
          el(
            "div",
            { class: "ce-row" },
            selectField<"none" | "start" | "end">(
              "Cantilever",
              bridge.cantilever ?? "none",
              ["none", "start", "end"],
              (v) =>
                updateAndRebuild("bridges", (d) => {
                  const b = d.addBridges.find((x) => x.editorId === sel.editorId);
                  if (!b) return;
                  if (v === "none") delete b.cantilever;
                  else b.cantilever = v;
                }),
            ),
            numField("Cant. Height", bridge.cantileverHeight ?? 20, 0.5, (v) =>
              updateAndRebuild("bridges", (d) => {
                const b = d.addBridges.find((x) => x.editorId === sel.editorId);
                if (b) b.cantileverHeight = v;
              }),
            ),
          ),
        );
        const addVtxBtn = el("button", { type: "button", class: "ce-btn" }, "+ Vertex");
        addVtxBtn.addEventListener("click", () => {
          updateAndRebuild("bridges", (d) => {
            const b = d.addBridges.find((x) => x.editorId === sel.editorId);
            if (!b || b.points.length < 2) return;
            const last = b.points.at(-1)!;
            const prev = b.points.at(-2)!;
            b.points.push([
              Math.round((last[0] + (last[0] - prev[0]) * 0.5) * 10) / 10,
              Math.round((last[1] + (last[1] - prev[1]) * 0.5) * 10) / 10,
            ]);
          });
        });
        blocks.push(
          el(
            "div",
            { class: "ce-row" },
            el("span", { class: "ce-muted" }, `${bridge.points.length} vertices`),
            addVtxBtn,
          ),
        );
        addCommonActions({
          canDup: true,
          deleteLabel:
            sel.kind === "bridgeVertex" && bridge.points.length > 2
              ? "Del Vertex"
              : "Delete Bridge",
        });
        break;
      }

      case "autoBridge": {
        const road = state.baseCity.roads[sel.roadIndex];
        if (!road) break;
        blocks.push(
          el("div", { class: "ce-row" }, el("strong", {}, road.name ?? "Auto Bridge")),
          el("p", { class: "ce-muted" }, `Kind: ${road.kind} · Width: ${road.width}m`),
        );
        addCommonActions({ deleteLabel: "Suppress Bridge" });
        break;
      }

      case "streetAdd": {
        const sp = state.edits.streetProps.add.find((p) => p.editorId === sel.editorId);
        if (!sp) break;
        blocks.push(
          el("div", { class: "ce-row" }, el("strong", {}, `Street Prop: ${sp.kind}`)),
          el(
            "div",
            { class: "ce-row" },
            selectField<ScatterKind>("Kind", sp.kind, SCATTER_KINDS, (v) =>
              updateAndRebuild("streetProps", (d) => {
                const x = d.streetProps.add.find((i) => i.editorId === sel.editorId);
                if (x) x.kind = v;
              }),
            ),
          ),
          el(
            "div",
            { class: "ce-row" },
            numField("X", sp.position[0], 0.5, (v) =>
              updateAndRebuild("streetProps", (d) => {
                const x = d.streetProps.add.find((i) => i.editorId === sel.editorId);
                if (x) x.position[0] = v;
              }),
            ),
            numField("Y", sp.position[1], 0.5, (v) =>
              updateAndRebuild("streetProps", (d) => {
                const x = d.streetProps.add.find((i) => i.editorId === sel.editorId);
                if (x) x.position[1] = v;
              }),
            ),
            numField("Heading°", sp.heading * RAD_TO_DEG, rotStep, (v) =>
              updateAndRebuild("streetProps", (d) => {
                const x = d.streetProps.add.find((i) => i.editorId === sel.editorId);
                if (x) x.heading = v * DEG_TO_RAD;
              }),
            ),
          ),
        );
        addCommonActions({ canSnap: true, canDup: true });
        break;
      }

      case "autoStreetProp": {
        const item = scene.getAutoStreetItem(sel.index);
        if (!item) break;
        const patchAutoStreet = (patch: {
          kind?: ScatterKind;
          x?: number;
          y?: number;
          heading?: number;
        }) => {
          state.beginEdit();
          const promoted = state.promoteAutoStreetPropToEdit(item, true);
          state.mutateInPlace((draft) => {
            const entry = draft.streetProps.add.find((p) => p.editorId === promoted.editorId);
            if (!entry) return;
            if (patch.kind !== undefined) entry.kind = patch.kind;
            if (patch.x !== undefined) entry.position[0] = patch.x;
            if (patch.y !== undefined) entry.position[1] = patch.y;
            if (patch.heading !== undefined) entry.heading = patch.heading;
          });
          state.endEdit();
          scene.rebuildAllOverlays();
          refresh();
        };
        blocks.push(
          el("div", { class: "ce-row" }, el("strong", {}, `Auto Street Prop: ${item.kind}`)),
          el(
            "div",
            { class: "ce-row" },
            selectField<ScatterKind>("Kind", item.kind, SCATTER_KINDS, (v) =>
              patchAutoStreet({ kind: v }),
            ),
          ),
          el(
            "div",
            { class: "ce-row" },
            numField("X", item.position[0], 0.5, (v) => patchAutoStreet({ x: v })),
            numField("Y", item.position[1], 0.5, (v) => patchAutoStreet({ y: v })),
            numField("Heading°", item.heading * RAD_TO_DEG, rotStep, (v) =>
              patchAutoStreet({ heading: v * DEG_TO_RAD }),
            ),
          ),
        );
        addCommonActions({ canSnap: true, canDup: true, deleteLabel: "Delete [Del]" });
        break;
      }

      case "streetExclude": {
        const zone = state.edits.streetProps.exclude.find((p) => p.editorId === sel.editorId);
        if (!zone) break;
        blocks.push(
          el("div", { class: "ce-row" }, el("strong", {}, "Street Prop Exclusion")),
          el(
            "div",
            { class: "ce-row" },
            numField("X", zone.position[0], 0.5, (v) =>
              updateAndRebuild("streetExclusions", (d) => {
                const x = d.streetProps.exclude.find((i) => i.editorId === sel.editorId);
                if (x) x.position[0] = v;
              }),
            ),
            numField("Y", zone.position[1], 0.5, (v) =>
              updateAndRebuild("streetExclusions", (d) => {
                const x = d.streetProps.exclude.find((i) => i.editorId === sel.editorId);
                if (x) x.position[1] = v;
              }),
            ),
            numField("Radius", zone.radius, 0.5, (v) =>
              updateAndRebuild("streetExclusions", (d) => {
                const x = d.streetProps.exclude.find((i) => i.editorId === sel.editorId);
                if (x && v > 0) x.radius = v;
              }),
            ),
          ),
        );
        addCommonActions({ canDup: true });
        break;
      }

      case "podium": {
        const effective = state.effectiveCity();
        const anchor = resolvePodiumAnchor(effective, scene.groundAt);
        const cur = state.edits.podium;
        if (!cur) {
          const customizeBtn = el(
            "button",
            { type: "button", class: "ce-btn ce-btn--primary" },
            "Customize Stage Here",
          );
          customizeBtn.addEventListener("click", () => {
            const dx = anchor.landmark[0] - anchor.x;
            const dy = anchor.landmark[1] - anchor.y;
            state.setPodium({
              position: [anchor.x, anchor.y],
              heading: Math.atan2(dy, dx),
              lookAt: anchor.landmark,
            });
            scene.rebuildLayer("podium");
            scene.syncSelectionGizmo();
            refresh();
          });
          blocks.push(
            el("div", { class: "ce-row" }, el("strong", {}, "Default End Game Stage")),
            el(
              "p",
              { class: "ce-muted" },
              `Anchor: ${anchor.x.toFixed(1)}, ${anchor.y.toFixed(1)}`,
            ),
            el("div", { class: "ce-row" }, customizeBtn),
          );
          break;
        }
        const faceBigBenBtn = el("button", { type: "button", class: "ce-btn" }, "Face Big Ben");
        faceBigBenBtn.addEventListener("click", () => {
          const tower: Vec2 = projectLatLon(state.baseCity.origin, ELIZABETH_TOWER_AT);
          updateAndRebuild("podium", (d) => {
            if (!d.podium) return;
            d.podium.lookAt = [Math.round(tower[0] * 10) / 10, Math.round(tower[1] * 10) / 10];
            delete d.podium.heading;
          });
        });
        const previewBtn = el("button", { type: "button", class: "ce-btn" }, "Preview Shot");
        previewBtn.addEventListener("click", () => setCameraMode("podium"));

        blocks.push(
          el("div", { class: "ce-row" }, el("strong", {}, "End Game Stage")),
          el(
            "div",
            { class: "ce-row" },
            numField("X", cur.position[0], 0.5, (v) =>
              updateAndRebuild("podium", (d) => {
                if (d.podium) d.podium.position[0] = v;
              }),
            ),
            numField("Y", cur.position[1], 0.5, (v) =>
              updateAndRebuild("podium", (d) => {
                if (d.podium) d.podium.position[1] = v;
              }),
            ),
            numField("Heading°", (cur.heading ?? 0) * RAD_TO_DEG, rotStep, (v) =>
              updateAndRebuild("podium", (d) => {
                if (d.podium) {
                  d.podium.heading = v * DEG_TO_RAD;
                  delete d.podium.lookAt;
                }
              }),
            ),
          ),
          el("div", { class: "ce-row" }, faceBigBenBtn, previewBtn),
        );
        addCommonActions({ deleteLabel: "Reset Default" });
        break;
      }

      case "orb": {
        const orb = state.edits.orbSpawns.find((o) => o.editorId === sel.editorId);
        if (!orb) break;
        const airCheck = el("input", { type: "checkbox" }) as HTMLInputElement;
        airCheck.checked = Boolean(orb.airborne);
        airCheck.addEventListener("change", () => {
          updateAndRebuild("orbs", (d) => {
            const o = d.orbSpawns.find((x) => x.editorId === sel.editorId);
            if (!o) return;
            o.airborne = airCheck.checked || undefined;
            if (airCheck.checked && o.height === undefined) {
              o.height = Math.round((scene.groundAt(o.position[0], o.position[1]) + 8) * 10) / 10;
            }
          });
        });
        blocks.push(
          el("div", { class: "ce-row" }, el("strong", {}, `Chaos Orb: ${orb.name}`)),
          el(
            "div",
            { class: "ce-row" },
            textField("Name", orb.name, (v) =>
              updateAndRebuild("orbs", (d) => {
                const o = d.orbSpawns.find((x) => x.editorId === sel.editorId);
                if (o && v) o.name = v;
              }),
            ),
          ),
          el(
            "div",
            { class: "ce-row" },
            numField("X", orb.position[0], 0.5, (v) =>
              updateAndRebuild("orbs", (d) => {
                const o = d.orbSpawns.find((x) => x.editorId === sel.editorId);
                if (o) o.position[0] = v;
              }),
            ),
            numField("Y", orb.position[1], 0.5, (v) =>
              updateAndRebuild("orbs", (d) => {
                const o = d.orbSpawns.find((x) => x.editorId === sel.editorId);
                if (o) o.position[1] = v;
              }),
            ),
          ),
          el(
            "div",
            { class: "ce-row" },
            numField(
              "Height (m)",
              orb.height ?? scene.groundAt(orb.position[0], orb.position[1]) + 3.2,
              0.5,
              (v) =>
                updateAndRebuild("orbs", (d) => {
                  const o = d.orbSpawns.find((x) => x.editorId === sel.editorId);
                  if (o) o.height = v;
                }),
            ),
            numField("Claim R", orb.claimRadius ?? 6.5, 0.5, (v) =>
              updateAndRebuild("orbs", (d) => {
                const o = d.orbSpawns.find((x) => x.editorId === sel.editorId);
                if (o && v > 0) o.claimRadius = v;
              }),
            ),
          ),
          el("div", { class: "ce-row" }, el("label", { class: "ce-check" }, airCheck, "Airborne")),
        );
        addCommonActions({ canDup: true });
        break;
      }

      case "coin": {
        const coin = state.edits.coinSpawns.manual.find((c) => c.editorId === sel.editorId);
        if (!coin) break;
        blocks.push(
          el("div", { class: "ce-row" }, el("strong", {}, `Coin Spawn (${coin.shape})`)),
          el(
            "div",
            { class: "ce-row" },
            selectField<"trail" | "ring">("Shape", coin.shape, ["trail", "ring"], (v) =>
              updateAndRebuild("coins", (d) => {
                const c = d.coinSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (c) c.shape = v;
              }),
            ),
            selectField<CoinSiteKind>("Kind", coin.kind, COIN_SITE_KINDS, (v) =>
              updateAndRebuild("coins", (d) => {
                const c = d.coinSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (c) c.kind = v;
              }),
            ),
          ),
          el(
            "div",
            { class: "ce-row" },
            numField("X", coin.position[0], 0.5, (v) =>
              updateAndRebuild("coins", (d) => {
                const c = d.coinSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (c) c.position[0] = v;
              }),
            ),
            numField("Y", coin.position[1], 0.5, (v) =>
              updateAndRebuild("coins", (d) => {
                const c = d.coinSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (c) c.position[1] = v;
              }),
            ),
            numField("Heading°", coin.heading * RAD_TO_DEG, rotStep, (v) =>
              updateAndRebuild("coins", (d) => {
                const c = d.coinSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (c) c.heading = v * DEG_TO_RAD;
              }),
            ),
          ),
          el(
            "div",
            { class: "ce-row" },
            numField("Count", coin.count ?? (coin.shape === "ring" ? 6 : 5), 1, (v) =>
              updateAndRebuild("coins", (d) => {
                const c = d.coinSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (c) c.count = Math.max(1, Math.min(20, Math.round(v)));
              }),
            ),
            numField(
              coin.shape === "ring" ? "Radius" : "Spacing",
              coin.shape === "ring" ? (coin.radius ?? 2.6) : (coin.spacing ?? 4.5),
              0.25,
              (v) =>
                updateAndRebuild("coins", (d) => {
                  const c = d.coinSpawns.manual.find((x) => x.editorId === sel.editorId);
                  if (!c || v <= 0) return;
                  if (c.shape === "ring") c.radius = v;
                  else c.spacing = v;
                }),
            ),
          ),
        );
        addCommonActions({ canSnap: true, canDup: true });
        break;
      }

      case "autoCoin": {
        const anchor = scene.getAutoCoinAnchor(sel.siteIndex);
        blocks.push(
          el("div", { class: "ce-row" }, el("strong", {}, `Auto Coin Site #${sel.siteIndex}`)),
          el(
            "p",
            { class: "ce-muted" },
            anchor ? `Anchor: ${anchor[0].toFixed(1)}, ${anchor[1].toFixed(1)}` : "",
          ),
        );
        addCommonActions({ deleteLabel: "Suppress Auto Coins" });
        break;
      }

      case "parcel": {
        const parcel = state.edits.parcelSpawns.manual.find((p) => p.editorId === sel.editorId);
        if (!parcel) break;
        blocks.push(
          el("div", { class: "ce-row" }, el("strong", {}, "Gift / Parcel Spawn")),
          el(
            "div",
            { class: "ce-row" },
            textField("Label", parcel.label ?? "", (v) =>
              updateAndRebuild("parcels", (d) => {
                const p = d.parcelSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (p) p.label = v || undefined;
              }),
            ),
          ),
          el(
            "div",
            { class: "ce-row" },
            numField("X", parcel.position[0], 0.5, (v) =>
              updateAndRebuild("parcels", (d) => {
                const p = d.parcelSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (p) p.position[0] = v;
              }),
            ),
            numField("Y", parcel.position[1], 0.5, (v) =>
              updateAndRebuild("parcels", (d) => {
                const p = d.parcelSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (p) p.position[1] = v;
              }),
            ),
          ),
        );
        addCommonActions({ canSnap: true, canDup: true });
        break;
      }

      case "autoParcel": {
        const pt = state.baseCity.spawnPoints[sel.spawnIndex];
        blocks.push(
          el("div", { class: "ce-row" }, el("strong", {}, `Auto Spawn #${sel.spawnIndex}`)),
          el("p", { class: "ce-muted" }, pt ? `${pt[0].toFixed(1)}, ${pt[1].toFixed(1)}` : ""),
        );
        addCommonActions({ deleteLabel: "Suppress Gift Spot" });
        break;
      }

      case "event": {
        const ev = state.edits.eventSpawns.manual.find((e) => e.editorId === sel.editorId);
        if (!ev) break;
        blocks.push(
          el("div", { class: "ce-row" }, el("strong", {}, `City Event (${ev.kind})`)),
          el(
            "div",
            { class: "ce-row" },
            selectField<CityEventKind>("Kind", ev.kind, CITY_EVENT_KINDS, (v) =>
              updateAndRebuild("events", (d) => {
                const e = d.eventSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (e) e.kind = v;
              }),
            ),
            textField("Street", ev.street ?? "", (v) =>
              updateAndRebuild("events", (d) => {
                const e = d.eventSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (e) e.street = v || undefined;
              }),
            ),
          ),
          el(
            "div",
            { class: "ce-row" },
            numField("X", ev.position[0], 0.5, (v) =>
              updateAndRebuild("events", (d) => {
                const e = d.eventSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (e) e.position[0] = v;
              }),
            ),
            numField("Y", ev.position[1], 0.5, (v) =>
              updateAndRebuild("events", (d) => {
                const e = d.eventSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (e) e.position[1] = v;
              }),
            ),
            numField("Heading°", ev.heading * RAD_TO_DEG, rotStep, (v) =>
              updateAndRebuild("events", (d) => {
                const e = d.eventSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (e) e.heading = v * DEG_TO_RAD;
              }),
            ),
          ),
          el(
            "div",
            { class: "ce-row" },
            numField("Length", ev.length, 1, (v) =>
              updateAndRebuild("events", (d) => {
                const e = d.eventSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (e && v > 0) e.length = v;
              }),
            ),
            numField("Width", ev.roadWidth, 0.5, (v) =>
              updateAndRebuild("events", (d) => {
                const e = d.eventSpawns.manual.find((x) => x.editorId === sel.editorId);
                if (e && v > 0) e.roadWidth = v;
              }),
            ),
          ),
        );
        addCommonActions({ canSnap: true, canDup: true });
        break;
      }
    }

    const warnings = state.placementWarnings(state.effectiveCity(), scene.world, sel);
    if (warnings.length > 0) {
      blocks.push(
        el(
          "div",
          { class: "ce-warnings" },
          ...warnings.map((w) => el("div", { class: "ce-warning" }, `⚠ ${w}`)),
        ),
      );
    }

    if (actionsRow.childElementCount > 0) {
      blocks.push(actionsRow);
    }
    inspectorBody.replaceChildren(...blocks);
  };

  const refresh = (): void => {
    undoBtn.disabled = state.undoStack.length === 0;
    redoBtn.disabled = state.redoStack.length === 0;
    setText(dirtyStatus, state.dirty ? "● Unsaved" : "Saved");
    dirtyStatus.className = state.dirty ? "ce-dirty" : "ce-muted";
    setText(
      toolStatus,
      state.tool.mode === "place"
        ? `Tool: Place ${state.tool.preset.category} (click ground, Shift=multi, Esc=cancel)`
        : "Tool: Select",
    );
    renderLayers();
    renderPalette();
    renderLists();
    renderInspector();
  };

  const setCursor = (x: number, y: number, z: number): void => {
    const road = snapToNearestRoad(state.effectiveCity(), [x, y], 15);
    const roadTag = road?.name ? ` · ${road.name} (${road.width}m)` : "";
    setText(cursorStatus, `x: ${x.toFixed(1)}  y: ${y.toFixed(1)}  z: ${z.toFixed(1)}${roadTag}`);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if ((event.metaKey || event.ctrlKey) && event.code === "KeyS") {
      event.preventDefault();
      if (options.readOnlyReason) {
        toast(options.readOnlyReason, false);
        return;
      }
      void actions.onSave();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.code === "KeyD") {
      event.preventDefault();
      const sel = state.selection;
      if (sel?.kind === "autoStreetProp") {
        const item = scene.getAutoStreetItem(sel.index);
        if (item) {
          state.duplicateAutoStreetProp(item);
          scene.rebuildAllOverlays();
          refresh();
        }
        return;
      }
      if (state.duplicateSelected()) {
        scene.rebuildAllOverlays();
        refresh();
      }
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.code === "KeyZ") {
      event.preventDefault();
      if (event.shiftKey ? state.redo() : state.undo()) {
        scene.rebuildAllOverlays();
        refresh();
      }
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.code === "KeyY") {
      event.preventDefault();
      if (state.redo()) {
        scene.rebuildAllOverlays();
        refresh();
      }
      return;
    }
    if (isTyping(event.target)) return;

    if (event.code === "KeyG" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      setGridShown(!state.snap.showGrid);
    } else if (event.code === "KeyM" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      setMinimapVisible(!minimap.isVisible());
    } else if (event.code === "KeyH" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      setCleanView(!cleanView);
    } else if (event.code === "Tab") {
      event.preventDefault();
      setCameraMode(scene.camera.mode === "topdown" ? "fly" : "topdown");
    } else if (
      event.code === "Digit1" &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      state.selection
    ) {
      setGizmo("translate");
    } else if (
      event.code === "Digit2" &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      state.selection
    ) {
      setGizmo("rotate");
    } else if (
      event.code === "Digit3" &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      state.selection
    ) {
      setGizmo("scale");
    } else if (event.code === "KeyF" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      scene.focusSelected();
    } else if (event.code === "Delete" || event.code === "Backspace") {
      const sel = state.selection;
      if (!sel) return;
      event.preventDefault();
      if (sel.kind === "autoStreetProp") {
        const item = scene.getAutoStreetItem(sel.index);
        if (item && state.suppressAutoStreetProp(item)) {
          scene.rebuildAllOverlays();
          refresh();
        }
        return;
      }
      const anchor = sel.kind === "autoCoin" ? scene.getAutoCoinAnchor(sel.siteIndex) : undefined;
      if (state.suppressSelected(anchor)) {
        scene.rebuildAllOverlays();
        refresh();
      }
    } else if (
      event.code === "Enter" &&
      state.tool.mode === "place" &&
      state.tool.preset.category === "bridge"
    ) {
      finishBridgeDraft();
    } else if (event.code === "Escape") {
      if (state.tool.mode === "place") {
        state.tool = { mode: "select" };
        state.bridgeDraft = [];
        scene.rebuildLayer("bridges");
      } else {
        state.selection = null;
        scene.syncSelectionGizmo();
      }
      refresh();
    }
  };
  window.addEventListener("keydown", onKeyDown);

  const selectedWorldPos = (): Vec2 | undefined => {
    const sel = state.selection;
    if (!sel) return undefined;
    if (sel.kind === "autoStreetProp") {
      return scene.getAutoStreetItem(sel.index)?.position;
    }
    return state.selectionPose(state.effectiveCity(), scene.world)?.position;
  };

  const minimap = new EditorMinimap(state, {
    onTeleport: (x, y) => {
      scene.camera.teleportTo(x, y);
      if (scene.camera.mode === "podium") {
        camButtons.fly.setAttribute("aria-pressed", "true");
        camButtons.topdown.setAttribute("aria-pressed", "false");
        camButtons.podium.setAttribute("aria-pressed", "false");
      }
      scene.camera.applyToCamera(scene.surfaceHeightAt);
    },
    onClose: () => setMinimapVisible(false),
  });
  const setMinimapVisible = (visible: boolean): void => {
    minimap.setVisible(visible);
    mapToggleBtn.setAttribute("aria-pressed", String(visible));
    if (visible) minimap.draw(scene.camera.params, selectedWorldPos(), true);
  };
  mapToggleBtn.addEventListener("click", () => setMinimapVisible(!minimap.isVisible()));

  const updateMinimap = (force = false): void => {
    minimap.draw(scene.camera.params, selectedWorldPos(), force);
  };

  const shell = el(
    "div",
    { class: "ce-shell" },
    topbar,
    leftRail,
    rightRail,
    minimap.root,
    statusbar,
    toastEl,
  );
  const setCleanView = (next: boolean): void => {
    cleanView = next;
    shell.hidden = cleanView;
    showUiBtn.hidden = !cleanView;
    hideUiBtn.setAttribute("aria-pressed", String(cleanView));
    scene.setOverlaysVisible(!cleanView);
  };
  hideUiBtn.addEventListener("click", () => setCleanView(!cleanView));
  showUiBtn.addEventListener("click", () => setCleanView(false));

  document.body.append(shell, showUiBtn);
  setCameraMode("fly");
  setGizmo("translate");
  refresh();
  updateMinimap(true);

  return {
    refresh: () => {
      refresh();
      updateMinimap(true);
    },
    refreshInspector: () => {
      renderInspector();
      setText(dirtyStatus, state.dirty ? "● Unsaved" : "Saved");
      dirtyStatus.className = state.dirty ? "ce-dirty" : "ce-muted";
      updateMinimap(true);
    },
    updateMinimap,
    setCursor,
    toast,
    dispose: () => {
      window.removeEventListener("keydown", onKeyDown);
      minimap.dispose();
      shell.remove();
      showUiBtn.remove();
    },
  };
}
