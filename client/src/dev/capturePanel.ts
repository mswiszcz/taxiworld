import { audioEngine } from "../audio/audioEngine.ts";
import { el, setText } from "../ui/dom.ts";
import type { DevBridge, DevFrameHistoryInfo, DevSceneHandle } from "./devBridge.ts";
import {
  FreeCameraRig,
  type CameraInputMode,
  type CameraRigMode,
  type DollyEasing,
} from "./freeCamera.ts";
import {
  TrailerVideoRecorder,
  captureTrailerScreenshot,
  copyTrailerScreenshot,
  downloadTrailerScreenshot,
  formatBytes,
  formatDuration,
  triggerBlobDownload,
  type PhotoResolution,
  type VideoFormatPreference,
  type VideoResolution,
} from "./mediaCapture.ts";
import {
  TRAILER_PRESET_IDS,
  TRAILER_PRESET_LABELS,
  TrailerPostProcessor,
  trailerPresetConfig,
  type LetterboxMode,
  type TrailerPostConfig,
  type TrailerPresetId,
} from "./trailerPost.ts";

export interface CaptureBadgeState {
  frozen: boolean;
  detached: boolean;
  recording: boolean;
}

export interface CapturePanelOptions {
  startSolo?: () => void;
  onBadgeChange?: (state: CaptureBadgeState) => void;
}

export interface CapturePanelActions {
  toggleFreeze(): boolean;
  stepFrame(delta?: number): boolean;
  seekFrame(index: number): boolean;
  frameHistory(): DevFrameHistoryInfo | undefined;
  toggleDetach(): boolean;
  toggleInputMode(): CameraInputMode;
  photoFreeze(): boolean;
  detachAndStart(): boolean;
  takeScreenshot(opts?: {
    resolution?: PhotoResolution;
    download?: boolean;
  }): Promise<{ dataUrl: string; filename: string; width: number; height: number }>;
  toggleVideo(): Promise<void>;
  startVideo(): boolean;
  stopVideo(): Promise<void>;
  setPreset(preset: TrailerPresetId): void;
  patchPost(patch: Partial<TrailerPostConfig>): TrailerPostConfig;
  getPost(): TrailerPostConfig;
  setHudHidden(hidden: boolean): void;
  isAllUiHidden(): boolean;
  toggleHideUi(): boolean;
  setAllUiHidden(hidden: boolean): void;
  dispose(): void;
}

export interface CapturePanelResult {
  element: HTMLElement;
  extras: HTMLElement[];
  actions: CapturePanelActions;
}

interface SliderSpec {
  key: keyof TrailerPostConfig;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
}

const POST_SLIDERS: readonly SliderSpec[] = [
  {
    key: "exposure",
    label: "Exposure",
    min: -0.4,
    max: 0.4,
    step: 0.02,
    format: (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}`,
  },
  {
    key: "contrast",
    label: "Contrast",
    min: 0.85,
    max: 1.35,
    step: 0.01,
    format: (v) => v.toFixed(2),
  },
  {
    key: "vibrance",
    label: "Vibrance",
    min: -0.3,
    max: 0.55,
    step: 0.02,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: "saturation",
    label: "Saturation",
    min: 0.7,
    max: 1.35,
    step: 0.02,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: "warmth",
    label: "Sun / Cool Split",
    min: -0.3,
    max: 0.4,
    step: 0.02,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: "bloomIntensity",
    label: "Trailer Glow",
    min: 0,
    max: 0.75,
    step: 0.02,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: "clarity",
    label: "Crispness",
    min: 0,
    max: 0.9,
    step: 0.02,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: "vignette",
    label: "Vignette",
    min: 0,
    max: 0.6,
    step: 0.02,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: "chromatic",
    label: "Lens Fringe",
    min: 0,
    max: 0.8,
    step: 0.02,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: "tiltShift",
    label: "Tilt-Shift Blur",
    min: 0,
    max: 1,
    step: 0.02,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: "focusCenter",
    label: "Focus Height",
    min: 0.2,
    max: 0.8,
    step: 0.02,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: "grain",
    label: "Anti-Band Grain",
    min: 0,
    max: 0.16,
    step: 0.005,
    format: (v) => `${Math.round(v * 1000) / 10}%`,
  },
];

const RIG_MODES: readonly { id: CameraRigMode; label: string }[] = [
  { id: "free", label: "Free / Tripod" },
  { id: "track", label: "Track Cab" },
  { id: "orbit", label: "Orbit Cab" },
  { id: "dolly", label: "Dolly A→B" },
];

const LETTERBOX_MODES: readonly { id: LetterboxMode; label: string }[] = [
  { id: "none", label: "16:9 Full" },
  { id: "2.0", label: "2.0:1" },
  { id: "2.39", label: "2.39:1" },
];

const REFRESH_MS = 150;

function makeOption(value: string, label: string): HTMLOptionElement {
  const opt = el("option", { value }, label);
  return opt;
}

function setStatus(node: HTMLElement, message: string, ok?: boolean): void {
  if (ok === undefined) delete node.dataset.ok;
  else node.dataset.ok = String(ok);
  setText(node, message);
}

export function capturePanel(
  bridge: DevBridge,
  onToast: (message: string, ok?: boolean) => void,
  options: CapturePanelOptions = {},
): CapturePanelResult {
  const rig = new FreeCameraRig();
  const recorder = new TrailerVideoRecorder();
  let photoProcessor: TrailerPostProcessor | undefined;
  let previewProcessor: TrailerPostProcessor | undefined;
  let previewHost: HTMLElement | undefined;
  let attachedHandle: DevSceneHandle | undefined;

  let postConfig: TrailerPostConfig = trailerPresetConfig("arcade");
  let livePreview = false;
  let inputMode: CameraInputMode = "camera";
  let hudHidden = false;
  let allUiHidden = false;
  let showGuides = false;
  let photoResolution: PhotoResolution = "1080p";
  let videoResolution: VideoResolution = "1080p";
  let videoFormat: VideoFormatPreference = "auto";
  let includeAudio = true;
  let pendingDetachOnLoad = false;
  let autoStopVideoOnDolly = false;
  let previewStartedAt = performance.now();

  // --- Non-captured viewport overlays (guides + shutter flash + floating director bar) ---
  const guidesEl = el(
    "div",
    { class: "dev-capture-guides", hidden: true, "aria-hidden": "true" },
    el("div", { class: "dev-capture-guides__frame" }),
  );
  const shutterEl = el("div", { class: "dev-shutter-flash", hidden: true, "aria-hidden": "true" });

  const barStateEl = el("span", { class: "dev-director-bar__state" });
  const barFreezeBtn = el("button", { type: "button", class: "dev-btn" }, "Freeze");
  const barStepBackBtn = el(
    "button",
    { type: "button", class: "dev-btn", title: "Step Back 1 Frame ([)" },
    "-1f",
  );
  const barStepFwdBtn = el(
    "button",
    { type: "button", class: "dev-btn", title: "Step Forward 1 Frame (])" },
    "+1f",
  );
  const barInputBtn = el("button", { type: "button", class: "dev-btn" }, "Drive");
  const barSnapBtn = el("button", { type: "button", class: "dev-btn" }, "Snap");
  const barRecBtn = el("button", { type: "button", class: "dev-btn" }, "REC");
  const barHideUiBtn = el(
    "button",
    { type: "button", class: "dev-btn", title: "Hide All UI (Alt+H, ` to restore)" },
    "Hide UI",
  );
  const barAttachBtn = el("button", { type: "button", class: "dev-btn" }, "Attach");
  const directorBar = el(
    "div",
    { class: "dev-director-bar", hidden: true, role: "region", "aria-label": "Director controls" },
    barStateEl,
    barFreezeBtn,
    barStepBackBtn,
    barStepFwdBtn,
    barInputBtn,
    barSnapBtn,
    barRecBtn,
    barHideUiBtn,
    barAttachBtn,
  );

  // --- Panel controls: Section 1 (Director Time & Camera) ---
  const freezeBtn = el(
    "button",
    {
      type: "button",
      class: "dev-btn",
      "aria-pressed": "false",
      title: "Freeze / Pause Game (CapsLock or Alt+6)",
    },
    "Freeze Game ",
    el("kbd", { class: "dev-kbd" }, "CapsLock"),
  );
  const stepBackBtn = el(
    "button",
    { type: "button", class: "dev-btn", title: "Step Back 1 Frame ([ or ,)" },
    "-1 Frame",
  );
  const stepFwdBtn = el(
    "button",
    { type: "button", class: "dev-btn", title: "Step Forward 1 Frame (] or .)" },
    "+1 Frame",
  );
  const detachBtn = el(
    "button",
    { type: "button", class: "dev-btn", "aria-pressed": "false", title: "Unlock Camera (Alt+7)" },
    "Unlock Camera ",
    el("kbd", { class: "dev-kbd" }, "Alt+7"),
  );
  const photoFreezeBtn = el(
    "button",
    {
      type: "button",
      class: "dev-btn",
      title: "Freeze game, unlock camera, hide HUD, and preview trailer post-FX",
    },
    "Photo Freeze",
  );
  const detachPlayBtn = el(
    "button",
    {
      type: "button",
      class: "dev-btn",
      title: "Keep camera detached and start/resume the game in Drive mode to shoot video",
    },
    "Detach & Play",
  );
  const snapBehindBtn = el("button", { type: "button", class: "dev-btn" }, "Snap to Cab");
  const hideUiBtn = el(
    "button",
    {
      type: "button",
      class: "dev-btn",
      "aria-pressed": "false",
      title: "Hide all UI including HUD and Dev Panel (Alt+H, press ` to restore)",
    },
    "Hide UI ",
    el("kbd", { class: "dev-kbd" }, "Alt+H"),
  );
  const scrubBack5Btn = el("button", { type: "button", class: "dev-btn" }, "-5f");
  const scrubBack1Btn = el("button", { type: "button", class: "dev-btn" }, "-1f");
  const scrubRange = el("input", {
    type: "range",
    class: "dev-scrubber__range",
    min: "0",
    max: "0",
    step: "1",
    value: "0",
    "aria-label": "Frame history scrubber",
  });
  const scrubFwd1Btn = el("button", { type: "button", class: "dev-btn" }, "+1f");
  const scrubFwd5Btn = el("button", { type: "button", class: "dev-btn" }, "+5f");
  const scrubCountEl = el("span", {}, "0 / 0");
  const scrubTimeEl = el("span", {}, "LIVE");
  const scrubberBox = el(
    "div",
    { class: "dev-scrubber", hidden: true },
    el(
      "div",
      { class: "dev-scrubber__row" },
      scrubBack5Btn,
      scrubBack1Btn,
      scrubRange,
      scrubFwd1Btn,
      scrubFwd5Btn,
    ),
    el("div", { class: "dev-scrubber__info" }, scrubCountEl, scrubTimeEl),
  );
  const directorHint = el("p", { class: "dev-hint" });

  // --- Section 2 (Camera Rig) ---
  const rigModeButtons = RIG_MODES.map((entry) => ({
    id: entry.id,
    button: el(
      "button",
      {
        type: "button",
        class: "dev-btn",
        "data-rig-mode": entry.id,
        "aria-pressed": String(entry.id === "free"),
      },
      entry.label,
    ),
  }));
  const inputDriveBtn = el(
    "button",
    { type: "button", class: "dev-btn", "aria-pressed": "false", title: "WASD drives cab (Alt+8)" },
    "Drive Cab",
  );
  const inputFlyBtn = el(
    "button",
    {
      type: "button",
      class: "dev-btn",
      "aria-pressed": "true",
      title: "WASD flies camera (Alt+8)",
    },
    "Fly Camera ",
    el("kbd", { class: "dev-kbd" }, "Alt+8"),
  );

  const fovSlider = el("input", { type: "range", min: "18", max: "105", step: "1", value: "60" });
  const fovVal = el("span", { class: "dev-slider-val" }, "60°");
  const rollSlider = el("input", { type: "range", min: "-35", max: "35", step: "1", value: "0" });
  const rollVal = el("span", { class: "dev-slider-val" }, "0°");
  const speedSlider = el("input", { type: "range", min: "2", max: "120", step: "2", value: "24" });
  const speedVal = el("span", { class: "dev-slider-val" }, "24 m/s");
  const smoothSlider = el("input", {
    type: "range",
    min: "0",
    max: "0.95",
    step: "0.05",
    value: "0.35",
  });
  const smoothVal = el("span", { class: "dev-slider-val" }, "35%");

  // Orbit sub-controls
  const orbitDistSlider = el("input", {
    type: "range",
    min: "4",
    max: "60",
    step: "0.5",
    value: "11",
  });
  const orbitDistVal = el("span", { class: "dev-slider-val" }, "11m");
  const orbitSpeedSlider = el("input", {
    type: "range",
    min: "-45",
    max: "45",
    step: "3",
    value: "18",
  });
  const orbitSpeedVal = el("span", { class: "dev-slider-val" }, "18°/s");
  const orbitBox = el(
    "div",
    { class: "dev-subbox", hidden: true },
    el(
      "label",
      { class: "dev-slider-row" },
      el("span", {}, "Orbit Dist"),
      orbitDistSlider,
      orbitDistVal,
    ),
    el(
      "label",
      { class: "dev-slider-row" },
      el("span", {}, "Auto-Orbit"),
      orbitSpeedSlider,
      orbitSpeedVal,
    ),
  );

  // Dolly sub-controls
  const dollySetABtn = el("button", { type: "button", class: "dev-btn" }, "Set A");
  const dollySetBBtn = el("button", { type: "button", class: "dev-btn" }, "Set B");
  const dollyPlayBtn = el("button", { type: "button", class: "dev-btn" }, "Preview A→B");
  const dollyRecBtn = el("button", { type: "button", class: "dev-btn" }, "Dolly + Record");
  const dollyDurSlider = el("input", {
    type: "range",
    min: "1",
    max: "15",
    step: "0.5",
    value: "5",
  });
  const dollyDurVal = el("span", { class: "dev-slider-val" }, "5.0s");
  const dollyEaseSelect = el(
    "select",
    { class: "dev-select", "aria-label": "Dolly easing" },
    makeOption("smooth", "Smooth"),
    makeOption("linear", "Linear"),
    makeOption("easeIn", "Ease In"),
    makeOption("easeOut", "Ease Out"),
  );
  const dollyTrackCheck = el("input", { type: "checkbox" });
  const dollyLoopCheck = el("input", { type: "checkbox" });
  const dollyStatus = el(
    "p",
    { class: "dev-hint" },
    "Set Point A and Point B to glide the camera.",
  );
  const dollyBox = el(
    "div",
    { class: "dev-subbox", hidden: true },
    el("div", { class: "dev-actions" }, dollySetABtn, dollySetBBtn, dollyPlayBtn, dollyRecBtn),
    el(
      "label",
      { class: "dev-slider-row" },
      el("span", {}, "Duration"),
      dollyDurSlider,
      dollyDurVal,
    ),
    el(
      "div",
      { class: "dev-actions" },
      el("label", { class: "dev-inline-field" }, el("span", {}, "Ease"), dollyEaseSelect),
      el("label", { class: "dev-check" }, dollyTrackCheck, el("span", {}, "Track Cab")),
      el("label", { class: "dev-check" }, dollyLoopCheck, el("span", {}, "Loop")),
    ),
    dollyStatus,
  );

  const hideHudCheck = el("input", { type: "checkbox" });
  const hideNavCheck = el("input", { type: "checkbox" });
  const guidesCheck = el("input", { type: "checkbox" });

  // --- Section 3 (Screenshot & Video Capture) ---
  const takeShotBtn = el(
    "button",
    {
      type: "button",
      class: "dev-btn dev-btn--primary",
      title: "Take Post-Processed Screenshot (Alt+9)",
    },
    "Take Screenshot ",
    el("kbd", { class: "dev-kbd" }, "Alt+9"),
  );
  const copyShotBtn = el("button", { type: "button", class: "dev-btn" }, "Copy PNG");
  const takeVideoBtn = el(
    "button",
    {
      type: "button",
      class: "dev-btn dev-btn--primary",
      title: "Start / Stop Post-Processed Video (Alt+0)",
    },
    "Take Video ",
    el("kbd", { class: "dev-kbd" }, "Alt+0"),
  );
  const playRecordBtn = el(
    "button",
    {
      type: "button",
      class: "dev-btn",
      title: "Start/unfreeze the game with detached camera and record trailer video",
    },
    "Play & Record",
  );

  const photoResSelect = el(
    "select",
    { class: "dev-select", "aria-label": "Screenshot resolution" },
    makeOption("1080p", "1080p (16:9)"),
    makeOption("4k", "4K (3840×2160)"),
    makeOption("viewport", "Viewport"),
  );
  photoResSelect.value = photoResolution;

  const videoResSelect = el(
    "select",
    { class: "dev-select", "aria-label": "Video resolution" },
    makeOption("1080p", "1080p (16:9)"),
    makeOption("viewport", "Viewport"),
  );
  videoResSelect.value = videoResolution;

  const formatSelect = el(
    "select",
    { class: "dev-select", "aria-label": "Video format" },
    makeOption("auto", "Auto (MP4/WebM)"),
    makeOption("mp4", "MP4 (H.264)"),
    makeOption("webm", "WebM (VP9)"),
  );
  formatSelect.value = videoFormat;

  const audioCheck = el("input", { type: "checkbox" });
  audioCheck.checked = includeAudio;
  const captureStatus = el("p", { class: "dev-status", role: "status" });

  // --- Section 4 (Trailer Post-Processing) ---
  const postEnableCheck = el("input", { type: "checkbox" });
  postEnableCheck.checked = postConfig.enabled;
  const livePreviewCheck = el("input", { type: "checkbox" });
  livePreviewCheck.checked = livePreview;

  const presetButtons = TRAILER_PRESET_IDS.map((id) => ({
    id,
    button: el(
      "button",
      {
        type: "button",
        class: "dev-btn",
        "data-trailer-preset": id,
        "aria-pressed": String(id === postConfig.preset),
      },
      TRAILER_PRESET_LABELS[id],
    ),
  }));

  const letterboxButtons = LETTERBOX_MODES.map((entry) => ({
    id: entry.id,
    button: el(
      "button",
      {
        type: "button",
        class: "dev-btn",
        "data-letterbox": entry.id,
        "aria-pressed": String(entry.id === postConfig.letterbox),
      },
      entry.label,
    ),
  }));

  const postSliderControls = POST_SLIDERS.map((spec) => {
    const input = el("input", {
      type: "range",
      min: String(spec.min),
      max: String(spec.max),
      step: String(spec.step),
      value: String(postConfig[spec.key]),
    });
    const valueEl = el(
      "span",
      { class: "dev-slider-val" },
      spec.format(postConfig[spec.key] as number),
    );
    const row = el(
      "label",
      { class: "dev-slider-row" },
      el("span", {}, spec.label),
      input,
      valueEl,
    );
    return { spec, input, valueEl, row };
  });
  const resetGradeBtn = el("button", { type: "button", class: "dev-btn" }, "Reset Preset");

  // --- Helpers ---
  const flashShutter = (): void => {
    shutterEl.hidden = false;
    shutterEl.classList.remove("is-flash");
    void shutterEl.offsetWidth;
    shutterEl.classList.add("is-flash");
    setTimeout(() => {
      shutterEl.hidden = true;
      shutterEl.classList.remove("is-flash");
    }, 220);
  };

  const syncHudClass = (): void => {
    if (typeof document !== "undefined" && document.documentElement?.classList) {
      document.documentElement.classList.toggle("dev-hide-hud", hudHidden);
      document.documentElement.classList.toggle("dev-hide-all-ui", allUiHidden);
    }
    hideHudCheck.checked = hudHidden;
    hideUiBtn.setAttribute("aria-pressed", String(allUiHidden));
  };

  const unmountPreview = (): void => {
    if (previewProcessor?.canvas.parentElement) {
      previewProcessor.canvas.remove();
    }
    previewHost = undefined;
  };

  const syncPreviewMount = (handle: DevSceneHandle | undefined): void => {
    const active = Boolean(handle && livePreview && postConfig.enabled);
    if (!active || !handle) {
      unmountPreview();
      return;
    }
    if (!previewProcessor) {
      previewProcessor = new TrailerPostProcessor();
      previewProcessor.canvas.className = "dev-trailer-preview";
      previewProcessor.canvas.setAttribute("aria-hidden", "true");
    }
    const parent = handle.canvas.parentElement;
    if (parent && previewHost !== parent) {
      if (typeof handle.canvas.insertAdjacentElement === "function") {
        handle.canvas.insertAdjacentElement("afterend", previewProcessor.canvas);
      } else {
        parent.append(previewProcessor.canvas);
      }
      previewHost = parent;
    }
  };

  const syncQualityLock = (): void => {
    const dir = bridge.director();
    if (!dir) return;
    dir.setQualityLock(dir.frozen || dir.detached || recorder.recording || livePreview);
  };

  const syncInputRouting = (): void => {
    const dir = bridge.director();
    if (!dir) return;
    const owns = dir.detached && (dir.frozen || inputMode === "camera");
    dir.setOwnsInput(owns);
    rig.setKeyboardEnabled(owns);
  };

  const ensureRigAttached = (handle: DevSceneHandle): void => {
    if (attachedHandle === handle) return;
    rig.attach(handle.camera, handle.canvas, handle.cab?.());
    attachedHandle = handle;
    fovSlider.value = String(Math.round(rig.fov));
    setText(fovVal, `${Math.round(rig.fov)}°`);
    rollSlider.value = String(Math.round(rig.rollDeg));
    setText(rollVal, `${Math.round(rig.rollDeg)}°`);
  };

  const detachRig = (): void => {
    if (!attachedHandle) return;
    rig.detach();
    attachedHandle = undefined;
  };

  const wireCameraUpdater = (): void => {
    const handle = bridge.active();
    const dir = handle?.director?.();
    if (!handle || !dir) {
      detachRig();
      return;
    }
    if (dir.detached) {
      ensureRigAttached(handle);
      dir.setCameraUpdater((realDt) => {
        const allowKeys = dir.frozen || inputMode === "camera";
        rig.update(handle.camera, realDt, handle.cab?.(), allowKeys);
      });
    } else {
      dir.setCameraUpdater(undefined);
      detachRig();
    }
  };

  const syncPostUi = (): void => {
    postEnableCheck.checked = postConfig.enabled;
    livePreviewCheck.checked = livePreview;
    for (const { id, button } of presetButtons) {
      button.setAttribute("aria-pressed", String(postConfig.preset === id));
    }
    for (const { id, button } of letterboxButtons) {
      button.setAttribute("aria-pressed", String(postConfig.letterbox === id));
    }
    for (const { spec, input, valueEl } of postSliderControls) {
      const value = postConfig[spec.key] as number;
      input.value = String(value);
      setText(valueEl, spec.format(value));
    }
    syncPreviewMount(bridge.active());
    syncQualityLock();
  };

  const syncDollyStatus = (): void => {
    const hasA = Boolean(rig.dolly.a);
    const hasB = Boolean(rig.dolly.b);
    dollyPlayBtn.disabled = !(hasA && hasB);
    dollyRecBtn.disabled = !(hasA && hasB) || recorder.recording;
    setText(dollyPlayBtn, rig.dolly.playing ? "Stop Glide" : "Preview A→B");
    if (rig.dolly.playing) {
      setText(dollyStatus, `Gliding A→B (${Math.round(rig.dolly.progress * 100)}%)…`);
    } else if (hasA && hasB) {
      setText(
        dollyStatus,
        `Ready: A & B set · ${rig.dolly.duration.toFixed(1)}s ${rig.dolly.easing}`,
      );
    } else if (hasA) {
      setText(dollyStatus, "Point A captured. Move camera and click Set B.");
    } else if (hasB) {
      setText(dollyStatus, "Point B captured. Move camera and click Set A.");
    } else {
      setText(dollyStatus, "Set Point A and Point B for a smooth cinematic camera glide.");
    }
  };

  const emitBadge = (): void => {
    const dir = bridge.director();
    options.onBadgeChange?.({
      frozen: Boolean(dir?.frozen),
      detached: Boolean(dir?.detached),
      recording: recorder.recording,
    });
  };

  const refresh = (): void => {
    const handle = bridge.active();
    const dir = handle?.director?.();
    const hasScene = Boolean(handle);
    const hasDirector = Boolean(dir);
    const frozen = Boolean(dir?.frozen);
    const detached = Boolean(dir?.detached);
    const recording = recorder.recording;

    if (handle && dir) {
      wireCameraUpdater();
      syncInputRouting();
    } else {
      detachRig();
    }
    syncPreviewMount(handle);
    syncQualityLock();

    freezeBtn.disabled = !hasDirector;
    freezeBtn.setAttribute("aria-pressed", String(frozen));
    freezeBtn.dataset.active = frozen ? "true" : "false";
    freezeBtn.replaceChildren(
      frozen ? "Resume Game " : "Freeze Game ",
      el("kbd", { class: "dev-kbd" }, "CapsLock"),
    );

    const historyInfo = hasDirector ? dir?.frameHistory?.() : undefined;
    const canStepBack = Boolean(hasDirector && frozen && historyInfo && historyInfo.index > 0);
    stepBackBtn.disabled = !canStepBack;
    stepFwdBtn.disabled = !hasDirector || !frozen;

    scrubberBox.hidden = !(hasDirector && frozen && historyInfo && historyInfo.count > 0);
    if (historyInfo && historyInfo.count > 0) {
      scrubRange.min = "0";
      scrubRange.max = String(historyInfo.count - 1);
      if (document.activeElement !== scrubRange) scrubRange.value = String(historyInfo.index);
      scrubBack5Btn.disabled = historyInfo.index <= 0;
      scrubBack1Btn.disabled = historyInfo.index <= 0;
      scrubFwd1Btn.disabled = false;
      scrubFwd5Btn.disabled = false;
      setText(scrubCountEl, `${historyInfo.index + 1} / ${historyInfo.count}`);
      setText(
        scrubTimeEl,
        historyInfo.index >= historyInfo.count - 1
          ? "HEAD"
          : `${historyInfo.offsetSeconds.toFixed(2)}s`,
      );
    }

    detachBtn.disabled = !hasDirector;
    detachBtn.setAttribute("aria-pressed", String(detached));
    detachBtn.replaceChildren(
      detached ? "Attach Camera " : "Unlock Camera ",
      el("kbd", { class: "dev-kbd" }, "Alt+7"),
    );

    photoFreezeBtn.disabled = !hasDirector;
    if (!hasDirector && options.startSolo) {
      detachPlayBtn.disabled = false;
      setText(detachPlayBtn, "Start Solo (Detached)");
    } else {
      detachPlayBtn.disabled = !hasDirector;
      const startShift = dir?.canStartShift?.() ?? false;
      setText(
        detachPlayBtn,
        startShift ? "Detach & Start Shift" : frozen ? "Play (Keep Detached)" : "Detach & Play",
      );
    }
    snapBehindBtn.disabled = !hasDirector || !detached || !handle?.cab?.();
    hideUiBtn.setAttribute("aria-pressed", String(allUiHidden));

    if (!hasScene) {
      setText(directorHint, "No active 3D scene yet.");
    } else if (!hasDirector) {
      setText(
        directorHint,
        "Garage showroom active — screenshots, video & trailer post-FX work here. Enter Solo/Match for freeze & free camera.",
      );
    } else if (detached && (frozen || inputMode === "camera")) {
      setText(
        directorHint,
        "FLY: WASD/Arrows move · Q/E down/up · Drag look · Shift+Drag pan · Wheel FOV · Z/X roll · R level · Shift fast",
      );
    } else if (detached) {
      setText(
        directorHint,
        "DRIVE: WASD/Arrows drive cab · Drag aims camera · Wheel FOV · Alt+8 switch to Fly Camera",
      );
    } else if (frozen) {
      setText(directorHint, "Game frozen — click Unlock Camera (Alt+7) to fly around the shot.");
    } else {
      setText(
        directorHint,
        "Click Photo Freeze for instant screenshots, or Detach & Play to film live trailer clips.",
      );
    }

    for (const { id, button } of rigModeButtons) {
      button.disabled = !hasDirector || !detached;
      button.setAttribute("aria-pressed", String(rig.mode === id));
    }
    const canToggleInput = hasDirector && detached && !frozen;
    inputDriveBtn.disabled = !canToggleInput;
    inputFlyBtn.disabled = !canToggleInput;
    inputDriveBtn.setAttribute("aria-pressed", String(!frozen && inputMode === "drive"));
    inputFlyBtn.setAttribute("aria-pressed", String(frozen || inputMode === "camera"));

    fovSlider.disabled = !detached;
    rollSlider.disabled = !detached;
    speedSlider.disabled = !detached;
    smoothSlider.disabled = !detached;
    if (detached) {
      const f = Math.round(rig.fov);
      if (document.activeElement !== fovSlider) fovSlider.value = String(f);
      setText(fovVal, `${f}°`);
      const r = Math.round(rig.rollDeg);
      if (document.activeElement !== rollSlider) rollSlider.value = String(r);
      setText(rollVal, `${r}°`);
      const s = Math.round(rig.flySpeed);
      if (document.activeElement !== speedSlider) speedSlider.value = String(s);
      setText(speedVal, `${s} m/s`);
    }

    orbitBox.hidden = !(detached && rig.mode === "orbit");
    dollyBox.hidden = !(detached && rig.mode === "dolly");
    if (!dollyBox.hidden) syncDollyStatus();

    hideNavCheck.disabled = !hasDirector;
    hideNavCheck.checked = Boolean(dir?.navHidden);
    guidesCheck.checked = showGuides;
    guidesEl.hidden = !showGuides;

    takeShotBtn.disabled = !hasScene;
    copyShotBtn.disabled = !hasScene;
    takeVideoBtn.disabled = !hasScene;
    takeVideoBtn.dataset.rec = recording ? "true" : "false";
    takeVideoBtn.replaceChildren(
      recording ? `Stop Video (${formatDuration(recorder.elapsedSeconds)}) ` : "Take Video ",
      el("kbd", { class: "dev-kbd" }, "Alt+0"),
    );

    playRecordBtn.disabled = !hasDirector || recording;

    if (recording) {
      setStatus(
        captureStatus,
        `REC ${formatDuration(recorder.elapsedSeconds)} · ${recorder.resolutionLabel} · ${recorder.frameCount}f${recorder.audioRecorded ? " · Audio" : ""}`,
        true,
      );
    }

    // Floating director bar
    const showBar = frozen || detached || recording;
    directorBar.hidden = !showBar;
    if (showBar) {
      const parts: string[] = [];
      if (recording) parts.push(`REC ${formatDuration(recorder.elapsedSeconds)}`);
      if (frozen) parts.push("FROZEN");
      if (detached) parts.push(frozen || inputMode === "camera" ? "CAM FLY" : "CAM DRIVE");
      setText(barStateEl, parts.join(" · "));
      barStateEl.dataset.rec = recording ? "true" : "false";
      setText(barFreezeBtn, frozen ? "Play" : "Freeze");
      barFreezeBtn.hidden = !hasDirector;
      barStepBackBtn.hidden = !(hasDirector && frozen);
      barStepBackBtn.disabled = !canStepBack;
      barStepFwdBtn.hidden = !(hasDirector && frozen);
      barInputBtn.hidden = !(hasDirector && detached && !frozen);
      setText(barInputBtn, inputMode === "drive" ? "Fly Cam" : "Drive Cab");
      barRecBtn.dataset.rec = recording ? "true" : "false";
      setText(barRecBtn, recording ? "Stop" : "REC");
      barHideUiBtn.setAttribute("aria-pressed", String(allUiHidden));
      barAttachBtn.hidden = !detached;
    }

    emitBadge();
  };

  // --- Core actions ---
  const enableLivePreview = (): void => {
    if (!postConfig.enabled) return;
    if (!livePreview) {
      livePreview = true;
      previewStartedAt = performance.now();
      syncPostUi();
    }
  };

  const setFrozen = (on: boolean): boolean => {
    const dir = bridge.director();
    if (!dir) {
      onToast("Freeze requires an active city scene.", false);
      return false;
    }
    dir.setFrozen(on);
    if (on && dir.detached) {
      inputMode = "camera";
    } else if (!on && dir.detached) {
      inputMode = "drive";
    }
    syncInputRouting();
    refresh();
    onToast(on ? "Game frozen" : "Game resumed", true);
    return dir.frozen;
  };

  const toggleFreeze = (): boolean => {
    const dir = bridge.director();
    if (!dir) {
      onToast("Freeze requires an active city scene.", false);
      return false;
    }
    return setFrozen(!dir.frozen);
  };

  const stepFrame = (delta = 1): boolean => {
    const dir = bridge.director();
    if (!dir) {
      onToast("Step frame requires an active city scene.", false);
      return false;
    }
    const moved = dir.stepFrame(delta);
    refresh();
    return moved;
  };

  const seekFrame = (index: number): boolean => {
    const dir = bridge.director();
    if (!dir) return false;
    const moved = dir.seekFrame(index);
    refresh();
    return moved;
  };

  const setAllUiHidden = (hidden: boolean): void => {
    if (allUiHidden === hidden) return;
    allUiHidden = hidden;
    syncHudClass();
    refresh();
    if (!hidden) onToast("UI visible", true);
  };

  const toggleHideUi = (): boolean => {
    setAllUiHidden(!allUiHidden);
    return allUiHidden;
  };

  const setDetached = (on: boolean): boolean => {
    const dir = bridge.director();
    if (!dir) {
      onToast("Camera unlock requires an active city scene.", false);
      return false;
    }
    dir.setDetached(on);
    if (on) {
      inputMode = dir.frozen ? "camera" : "drive";
      enableLivePreview();
    } else {
      rig.stopDolly();
    }
    wireCameraUpdater();
    syncInputRouting();
    refresh();
    onToast(
      on
        ? dir.frozen
          ? "Camera unlocked — WASD + drag to fly"
          : "Camera detached — WASD drives cab, drag aims camera"
        : "Camera reattached to cab",
      true,
    );
    return dir.detached;
  };

  const toggleDetach = (): boolean => {
    const dir = bridge.director();
    if (!dir) {
      onToast("Camera unlock requires an active city scene.", false);
      return false;
    }
    return setDetached(!dir.detached);
  };

  const toggleInputMode = (): CameraInputMode => {
    const dir = bridge.director();
    if (!dir || !dir.detached || dir.frozen) return inputMode;
    inputMode = inputMode === "drive" ? "camera" : "drive";
    syncInputRouting();
    refresh();
    onToast(
      inputMode === "drive"
        ? "Input: Drive Cab (WASD drives, drag aims camera)"
        : "Input: Fly Camera (WASD flies camera)",
      true,
    );
    return inputMode;
  };

  const photoFreeze = (): boolean => {
    const dir = bridge.director();
    if (!dir) {
      onToast("Enter a city (Solo / Match / School) to freeze.", false);
      return false;
    }
    dir.setFrozen(true);
    dir.setDetached(true);
    inputMode = "camera";
    hudHidden = true;
    syncHudClass();
    enableLivePreview();
    wireCameraUpdater();
    syncInputRouting();
    refresh();
    onToast("Photo Freeze ON — fly camera & snap a trailer shot!", true);
    return true;
  };

  const detachAndStart = (): boolean => {
    const dir = bridge.director();
    if (!dir) {
      if (options.startSolo) {
        pendingDetachOnLoad = true;
        hudHidden = true;
        syncHudClass();
        enableLivePreview();
        options.startSolo();
        onToast("Starting Solo with detached camera…", true);
        return true;
      }
      onToast("Enter a city scene first.", false);
      return false;
    }
    if (!dir.detached) dir.setDetached(true);
    inputMode = "drive";
    enableLivePreview();
    dir.startGame();
    wireCameraUpdater();
    syncInputRouting();
    refresh();
    onToast("Game running with detached camera — drive into frame!", true);
    return true;
  };

  const takeScreenshot = async (opts?: {
    resolution?: PhotoResolution;
    download?: boolean;
  }): Promise<{ dataUrl: string; filename: string; width: number; height: number }> => {
    setStatus(captureStatus, "Rendering trailer screenshot…");
    try {
      if (!photoProcessor) photoProcessor = new TrailerPostProcessor();
      const res = opts?.resolution ?? photoResolution;
      const shouldDownload = opts?.download ?? true;
      if (shouldDownload) {
        const result = await downloadTrailerScreenshot(bridge, {
          config: postConfig,
          resolution: res,
          processor: photoProcessor,
        });
        flashShutter();
        const msg = `Saved ${result.filename} (${result.width}×${result.height}, ${formatBytes(result.bytes)})`;
        setStatus(captureStatus, msg, true);
        onToast(msg, true);
        return {
          dataUrl: "",
          filename: result.filename,
          width: result.width,
          height: result.height,
        };
      }
      const shot = await captureTrailerScreenshot(bridge, {
        config: postConfig,
        resolution: res,
        processor: photoProcessor,
      });
      flashShutter();
      const msg = `Captured ${shot.filename} (${shot.width}×${shot.height})`;
      setStatus(captureStatus, msg, true);
      return {
        dataUrl: shot.canvas.toDataURL("image/png"),
        filename: shot.filename,
        width: shot.width,
        height: shot.height,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setStatus(captureStatus, msg, false);
      onToast(msg, false);
      throw error;
    }
  };

  const handleCopyScreenshot = async (): Promise<void> => {
    setStatus(captureStatus, "Rendering trailer screenshot…");
    try {
      if (!photoProcessor) photoProcessor = new TrailerPostProcessor();
      const result = await copyTrailerScreenshot(bridge, {
        config: postConfig,
        resolution: photoResolution,
        processor: photoProcessor,
      });
      flashShutter();
      const msg = `Copied trailer PNG (${result.width}×${result.height}) to clipboard.`;
      setStatus(captureStatus, msg, true);
      onToast(msg, true);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setStatus(captureStatus, msg, false);
      onToast(msg, false);
    }
  };

  const startVideo = (): boolean => {
    if (recorder.recording) return true;
    try {
      enableLivePreview();
      const info = recorder.start(bridge, {
        resolution: videoResolution,
        format: videoFormat,
        includeAudio,
        getConfig: () => postConfig,
        getAudioStream: () => audioEngine.createCaptureStream(),
      });
      syncQualityLock();
      const msg = `Recording ${info.width}×${info.height} @ 60fps${info.hasAudio ? " + audio" : ""}…`;
      setStatus(captureStatus, msg, true);
      onToast(msg, true);
      refresh();
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setStatus(captureStatus, msg, false);
      onToast(msg, false);
      return false;
    }
  };

  const stopVideo = async (): Promise<void> => {
    if (!recorder.recording) return;
    autoStopVideoOnDolly = false;
    setStatus(captureStatus, "Finalizing video…");
    try {
      const result = await recorder.stop();
      triggerBlobDownload(result.blob, result.filename);
      const msg = `Saved ${result.filename} (${result.width}×${result.height}, ${result.durationSec.toFixed(1)}s, ${formatBytes(result.blob.size)})`;
      setStatus(captureStatus, msg, true);
      onToast(msg, true);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setStatus(captureStatus, msg, false);
      onToast(msg, false);
    } finally {
      refresh();
    }
  };

  const toggleVideo = async (): Promise<void> => {
    if (recorder.recording) await stopVideo();
    else startVideo();
  };

  const startPlayAndRecord = (): void => {
    const dir = bridge.director();
    if (!dir) {
      onToast("Enter a city scene first.", false);
      return;
    }
    if (!dir.detached) dir.setDetached(true);
    inputMode = "drive";
    enableLivePreview();
    if (!startVideo()) return;
    if (rig.mode === "dolly" && rig.dolly.a && rig.dolly.b) {
      rig.playDolly();
    }
    dir.startGame();
    wireCameraUpdater();
    syncInputRouting();
    refresh();
  };

  const setPreset = (preset: TrailerPresetId): void => {
    postConfig = trailerPresetConfig(preset);
    if (preset !== "raw") livePreview = true;
    syncPostUi();
    onToast(`Trailer look: ${TRAILER_PRESET_LABELS[preset]}`, true);
  };

  const patchPost = (patch: Partial<TrailerPostConfig>): TrailerPostConfig => {
    postConfig = { ...postConfig, ...patch };
    if (postConfig.enabled && patch.enabled !== false) livePreview = true;
    syncPostUi();
    return { ...postConfig };
  };

  rig.onDollyComplete = () => {
    if (autoStopVideoOnDolly && recorder.recording) {
      autoStopVideoOnDolly = false;
      void stopVideo();
    }
    refresh();
  };

  // --- Wire UI events ---
  freezeBtn.addEventListener("click", () => toggleFreeze());
  stepBackBtn.addEventListener("click", () => stepFrame(-1));
  stepFwdBtn.addEventListener("click", () => stepFrame(1));
  scrubBack5Btn.addEventListener("click", () => stepFrame(-5));
  scrubBack1Btn.addEventListener("click", () => stepFrame(-1));
  scrubFwd1Btn.addEventListener("click", () => stepFrame(1));
  scrubFwd5Btn.addEventListener("click", () => stepFrame(5));
  scrubRange.addEventListener("input", () => {
    seekFrame(Number(scrubRange.value));
  });
  detachBtn.addEventListener("click", () => toggleDetach());
  photoFreezeBtn.addEventListener("click", () => photoFreeze());
  detachPlayBtn.addEventListener("click", () => detachAndStart());
  snapBehindBtn.addEventListener("click", () => {
    const cab = bridge.active()?.cab?.();
    if (!cab) return;
    rig.snapBehindCab(cab);
    onToast("Snapped camera behind cab", true);
  });
  hideUiBtn.addEventListener("click", () => toggleHideUi());

  barFreezeBtn.addEventListener("click", () => toggleFreeze());
  barStepBackBtn.addEventListener("click", () => stepFrame(-1));
  barStepFwdBtn.addEventListener("click", () => stepFrame(1));
  barInputBtn.addEventListener("click", () => toggleInputMode());
  barSnapBtn.addEventListener("click", () => void takeScreenshot());
  barRecBtn.addEventListener("click", () => void toggleVideo());
  barHideUiBtn.addEventListener("click", () => toggleHideUi());
  barAttachBtn.addEventListener("click", () => {
    const dir = bridge.director();
    if (dir?.detached) setDetached(false);
    if (dir?.frozen) setFrozen(false);
  });
  directorBar.addEventListener("click", (event) => {
    const target = event.target;
    if (typeof HTMLButtonElement !== "undefined" && target instanceof HTMLButtonElement) {
      target.blur();
    }
  });

  for (const { id, button } of rigModeButtons) {
    button.addEventListener("click", () => {
      rig.setMode(id, bridge.active()?.cab?.());
      refresh();
    });
  }
  inputDriveBtn.addEventListener("click", () => {
    inputMode = "drive";
    syncInputRouting();
    refresh();
  });
  inputFlyBtn.addEventListener("click", () => {
    inputMode = "camera";
    syncInputRouting();
    refresh();
  });

  fovSlider.addEventListener("input", () => {
    const v = Number(fovSlider.value);
    rig.setFov(v);
    setText(fovVal, `${Math.round(v)}°`);
  });
  rollSlider.addEventListener("input", () => {
    const v = Number(rollSlider.value);
    rig.setRollDeg(v);
    setText(rollVal, `${Math.round(v)}°`);
  });
  speedSlider.addEventListener("input", () => {
    const v = Number(speedSlider.value);
    rig.setFlySpeed(v);
    setText(speedVal, `${Math.round(v)} m/s`);
  });
  smoothSlider.addEventListener("input", () => {
    const v = Number(smoothSlider.value);
    rig.setSmoothing(v);
    setText(smoothVal, `${Math.round(v * 100)}%`);
  });
  orbitDistSlider.addEventListener("input", () => {
    const v = Number(orbitDistSlider.value);
    rig.orbit.distance = v;
    setText(orbitDistVal, `${v.toFixed(1)}m`);
  });
  orbitSpeedSlider.addEventListener("input", () => {
    const v = Number(orbitSpeedSlider.value);
    rig.orbit.autoSpeedDeg = v;
    setText(orbitSpeedVal, `${Math.round(v)}°/s`);
  });

  dollySetABtn.addEventListener("click", () => {
    rig.captureKeyframe("a");
    syncDollyStatus();
    onToast("Captured Dolly Point A", true);
  });
  dollySetBBtn.addEventListener("click", () => {
    rig.captureKeyframe("b");
    syncDollyStatus();
    onToast("Captured Dolly Point B", true);
  });
  dollyPlayBtn.addEventListener("click", () => {
    if (rig.dolly.playing) rig.stopDolly();
    else rig.playDolly();
    syncDollyStatus();
  });
  dollyRecBtn.addEventListener("click", () => {
    if (!rig.dolly.a || !rig.dolly.b) return;
    autoStopVideoOnDolly = !rig.dolly.loop;
    if (!startVideo()) {
      autoStopVideoOnDolly = false;
      return;
    }
    rig.playDolly();
    refresh();
  });
  dollyDurSlider.addEventListener("input", () => {
    const v = Number(dollyDurSlider.value);
    rig.dolly.duration = v;
    setText(dollyDurVal, `${v.toFixed(1)}s`);
    syncDollyStatus();
  });
  dollyEaseSelect.addEventListener("change", () => {
    rig.dolly.easing = dollyEaseSelect.value as DollyEasing;
    syncDollyStatus();
  });
  dollyTrackCheck.addEventListener("change", () => {
    rig.dolly.trackCab = dollyTrackCheck.checked;
  });
  dollyLoopCheck.addEventListener("change", () => {
    rig.dolly.loop = dollyLoopCheck.checked;
  });

  hideHudCheck.addEventListener("change", () => {
    hudHidden = hideHudCheck.checked;
    syncHudClass();
  });
  hideNavCheck.addEventListener("change", () => {
    bridge.director()?.setNavHidden(hideNavCheck.checked);
    refresh();
  });
  guidesCheck.addEventListener("change", () => {
    showGuides = guidesCheck.checked;
    guidesEl.hidden = !showGuides;
  });

  takeShotBtn.addEventListener("click", () => void takeScreenshot().catch(() => undefined));
  copyShotBtn.addEventListener("click", () => void handleCopyScreenshot());
  takeVideoBtn.addEventListener("click", () => void toggleVideo());
  playRecordBtn.addEventListener("click", () => startPlayAndRecord());

  photoResSelect.addEventListener("change", () => {
    photoResolution = photoResSelect.value as PhotoResolution;
  });
  videoResSelect.addEventListener("change", () => {
    videoResolution = videoResSelect.value as VideoResolution;
  });
  formatSelect.addEventListener("change", () => {
    videoFormat = formatSelect.value as VideoFormatPreference;
  });
  audioCheck.addEventListener("change", () => {
    includeAudio = audioCheck.checked;
  });

  postEnableCheck.addEventListener("change", () => {
    postConfig = { ...postConfig, enabled: postEnableCheck.checked };
    if (postConfig.enabled) livePreview = true;
    syncPostUi();
  });
  livePreviewCheck.addEventListener("change", () => {
    livePreview = livePreviewCheck.checked;
    if (livePreview) previewStartedAt = performance.now();
    syncPostUi();
  });
  for (const { id, button } of presetButtons) {
    button.addEventListener("click", () => setPreset(id));
  }
  for (const { id, button } of letterboxButtons) {
    button.addEventListener("click", () => {
      postConfig = { ...postConfig, letterbox: id, enabled: true };
      livePreview = true;
      syncPostUi();
    });
  }
  for (const { spec, input, valueEl } of postSliderControls) {
    input.addEventListener("input", () => {
      const value = Number(input.value);
      postConfig = { ...postConfig, [spec.key]: value, enabled: true };
      livePreview = true;
      setText(valueEl, spec.format(value));
      syncPostUi();
    });
  }
  resetGradeBtn.addEventListener("click", () => {
    setPreset(postConfig.preset);
  });

  // --- Assemble Panel DOM ---
  const fineTuneDetails = el(
    "details",
    { class: "dev-details" },
    el("summary", {}, "Fine-tune grade & lens"),
    el("div", { class: "dev-slider-list" }, ...postSliderControls.map((c) => c.row)),
    el("div", { class: "dev-actions" }, resetGradeBtn),
  );

  const element = el(
    "div",
    { class: "dev-capture" },
    el(
      "section",
      { class: "dev-section" },
      el("h3", {}, "Director · Freeze & Camera"),
      el("div", { class: "dev-actions" }, freezeBtn, stepBackBtn, stepFwdBtn, detachBtn),
      el("div", { class: "dev-actions" }, photoFreezeBtn, detachPlayBtn, snapBehindBtn, hideUiBtn),
      scrubberBox,
      directorHint,
    ),
    el(
      "section",
      { class: "dev-section" },
      el("h3", {}, "Camera Rig"),
      el("div", { class: "dev-actions" }, ...rigModeButtons.map((entry) => entry.button)),
      el("div", { class: "dev-actions" }, inputDriveBtn, inputFlyBtn),
      el(
        "div",
        { class: "dev-slider-list" },
        el("label", { class: "dev-slider-row" }, el("span", {}, "Lens FOV"), fovSlider, fovVal),
        el("label", { class: "dev-slider-row" }, el("span", {}, "Dutch Roll"), rollSlider, rollVal),
        el(
          "label",
          { class: "dev-slider-row" },
          el("span", {}, "Fly Speed"),
          speedSlider,
          speedVal,
        ),
        el(
          "label",
          { class: "dev-slider-row" },
          el("span", {}, "Smoothing"),
          smoothSlider,
          smoothVal,
        ),
      ),
      orbitBox,
      dollyBox,
      el(
        "div",
        { class: "dev-actions" },
        el("label", { class: "dev-check" }, hideHudCheck, el("span", {}, "Hide HUD")),
        el("label", { class: "dev-check" }, hideNavCheck, el("span", {}, "Hide 3D GPS")),
        el("label", { class: "dev-check" }, guidesCheck, el("span", {}, "16:9 Grid")),
      ),
    ),
    el(
      "section",
      { class: "dev-section" },
      el("h3", {}, "Capture · Screenshot & Video"),
      el("div", { class: "dev-actions" }, takeShotBtn, copyShotBtn),
      el("div", { class: "dev-actions" }, takeVideoBtn, playRecordBtn),
      el(
        "div",
        { class: "dev-select-grid" },
        el("label", { class: "dev-inline-field" }, el("span", {}, "Photo"), photoResSelect),
        el("label", { class: "dev-inline-field" }, el("span", {}, "Video"), videoResSelect),
        el("label", { class: "dev-inline-field" }, el("span", {}, "Format"), formatSelect),
      ),
      el("label", { class: "dev-check" }, audioCheck, el("span", {}, "Record game audio")),
      captureStatus,
    ),
    el(
      "section",
      { class: "dev-section" },
      el("h3", {}, "Trailer Post-Processing"),
      el(
        "div",
        { class: "dev-actions" },
        el("label", { class: "dev-check" }, postEnableCheck, el("span", {}, "Trailer Post-FX")),
        el("label", { class: "dev-check" }, livePreviewCheck, el("span", {}, "Live Preview")),
      ),
      el("div", { class: "dev-actions" }, ...presetButtons.map((entry) => entry.button)),
      el("div", { class: "dev-actions" }, ...letterboxButtons.map((entry) => entry.button)),
      fineTuneDetails,
    ),
  );

  // --- Bridge subscriptions ---
  let lastSceneHandle: DevSceneHandle | undefined;
  const offChange = bridge.onChange(() => {
    const active = bridge.active();
    if (active !== lastSceneHandle) {
      if (recorder.recording) {
        void stopVideo();
      }
      detachRig();
      unmountPreview();
      lastSceneHandle = active;
      if (pendingDetachOnLoad && active?.kind === "level" && active.director?.()) {
        pendingDetachOnLoad = false;
        const dir = active.director();
        if (dir) {
          dir.setDetached(true);
          inputMode = "drive";
          enableLivePreview();
          dir.startGame();
          onToast("Game started with detached camera — WASD drives, drag aims!", true);
        }
      }
    }
    refresh();
  });

  const offAfterRender = bridge.addAfterRender((handle) => {
    if (!livePreview || !postConfig.enabled || handle !== bridge.active()) return;
    syncPreviewMount(handle);
    if (!previewProcessor) return;
    const elapsed = (performance.now() - previewStartedAt) / 1000;
    previewProcessor.process(handle.canvas, postConfig, elapsed);
  });

  const refreshTimer = setInterval(() => {
    if (!recorder.recording && !rig.dolly.playing) {
      if (!element.isConnected || element.closest?.(".dev-panel[hidden]")) return;
    }
    refresh();
  }, REFRESH_MS);

  refresh();

  return {
    element,
    extras: [guidesEl, shutterEl, directorBar],
    actions: {
      toggleFreeze,
      stepFrame,
      seekFrame,
      frameHistory: () => bridge.director()?.frameHistory?.(),
      toggleDetach,
      toggleInputMode,
      photoFreeze,
      detachAndStart,
      takeScreenshot,
      toggleVideo,
      startVideo,
      stopVideo,
      setPreset,
      patchPost,
      getPost: () => ({ ...postConfig }),
      setHudHidden: (hidden) => {
        hudHidden = hidden;
        syncHudClass();
      },
      isAllUiHidden: () => allUiHidden,
      toggleHideUi,
      setAllUiHidden,
      dispose: () => {
        clearInterval(refreshTimer);
        offChange();
        offAfterRender();
        detachRig();
        recorder.dispose();
        photoProcessor?.dispose();
        previewProcessor?.dispose();
        unmountPreview();
        hudHidden = false;
        allUiHidden = false;
        syncHudClass();
      },
    },
  };
}
