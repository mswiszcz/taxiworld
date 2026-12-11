import type { ChaosOrbKind, CityMood, ItemId } from "@taxiworld/shared";
import { mixStore } from "../audio/mix.ts";
import { music } from "../audio/musicPlayer.ts";
import { Sound } from "../audio/sound.ts";
import { audioMixerPanel } from "./audioMixerPanel.ts";
import { CapsLockToggle } from "./capsLock.ts";
import { capturePanel } from "./capturePanel.ts";
import { devBridge } from "./devBridge.ts";
import { isTyping, mountDevPanel, type DevPanelHandle } from "./devPanel.ts";
import type { PhotoResolution } from "./mediaCapture.ts";
import { perfPanel } from "./perfPanel.ts";
import { powerToolsPanel } from "./powerToolsPanel.ts";
import { sceneToolsPanel } from "./sceneToolsPanel.ts";
import { captureAnnotatedCanvas } from "./screenshot.ts";
import type { TrailerPostConfig, TrailerPresetId } from "./trailerPost.ts";

export interface DevToolsOptions {
  startSolo?: () => void;
}

export function mountDevTools(options: DevToolsOptions = {}): void {
  let preview: Sound | undefined;
  const panelRef: { current?: DevPanelHandle } = {};
  const toast = (message: string, ok?: boolean): void => {
    panelRef.current?.toast(message, ok);
  };

  const scene = sceneToolsPanel(devBridge, toast);
  const capture = capturePanel(devBridge, toast, {
    startSolo: options.startSolo,
    onBadgeChange: (state) => panelRef.current?.setCaptureBadge(state),
  });
  const perf = perfPanel(devBridge, toast);
  const powers = powerToolsPanel(devBridge, toast);
  const audio = audioMixerPanel(mixStore, {
    sound: () => (preview ??= new Sound()),
    sting: (id) => music.sting(id),
  });

  const handle = mountDevPanel(
    [
      { label: "Inspect", element: scene.element },
      { label: "Capture", element: capture.element },
      { label: "Perf", element: perf.element },
      { label: "Powers", element: powers.element },
      { label: "Audio", element: audio },
    ],
    [perf.hud, ...capture.extras],
    {
      onBeforeOpen: () => {
        if (!capture.actions.isAllUiHidden()) return false;
        capture.actions.setAllUiHidden(false);
        return true;
      },
    },
  );
  panelRef.current = handle;

  const capsLock = new CapsLockToggle();
  const syncToggle = (): void => {
    handle.setWireframeActive(devBridge.wireframe.enabled);
  };
  devBridge.onChange(syncToggle);
  syncToggle();

  window.addEventListener("keydown", (event) => {
    if (isTyping(event.target)) return;

    if (capsLock.onKeyDown(event)) {
      event.preventDefault();
      capture.actions.toggleFreeze();
      return;
    }

    if (
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.repeat &&
      devBridge.director()?.frozen
    ) {
      if (event.code === "BracketLeft" || event.code === "Comma") {
        event.preventDefault();
        capture.actions.stepFrame(event.shiftKey ? -5 : -1);
        return;
      }
      if (event.code === "BracketRight" || event.code === "Period") {
        event.preventDefault();
        capture.actions.stepFrame(event.shiftKey ? 5 : 1);
        return;
      }
    }

    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) {
      return;
    }
    if (event.code === "Digit1") {
      event.preventDefault();
      scene.actions.toggleWireframe();
    } else if (event.code === "Digit2") {
      event.preventDefault();
      void scene.actions.saveScreenshot();
    } else if (event.code === "Digit3") {
      event.preventDefault();
      void scene.actions.copyPosition();
    } else if (event.code === "Digit4") {
      event.preventDefault();
      perf.toggleHud();
    } else if (event.code === "Digit5") {
      event.preventDefault();
      scene.actions.nextMood();
    } else if (event.code === "Digit6") {
      event.preventDefault();
      capture.actions.toggleFreeze();
    } else if (event.code === "Digit7") {
      event.preventDefault();
      capture.actions.toggleDetach();
    } else if (event.code === "Digit8") {
      event.preventDefault();
      capture.actions.toggleInputMode();
    } else if (event.code === "Digit9") {
      event.preventDefault();
      void capture.actions.takeScreenshot().catch(() => undefined);
    } else if (event.code === "Digit0") {
      event.preventDefault();
      void capture.actions.toggleVideo();
    } else if (event.code === "KeyH") {
      event.preventDefault();
      capture.actions.toggleHideUi();
    }
  });

  window.addEventListener("keyup", (event) => {
    if (isTyping(event.target)) return;
    if (capsLock.onKeyUp(event)) {
      event.preventDefault();
      capture.actions.toggleFreeze();
    }
  });
  window.addEventListener("blur", () => capsLock.reset());

  const host = ((window as unknown as Record<string, Record<string, unknown>>).__taxiworld ??= {});
  Object.assign(host, {
    position: () => devBridge.positionReport(window.location.origin),
    wireframe: (on?: boolean) =>
      on === undefined ? devBridge.wireframe.enabled : devBridge.setWireframe(on),
    hitches: () => devBridge.hitchReport(),
    markFreeze: (note?: string) => devBridge.markFreeze(note),
    clearHitches: () => devBridge.clearHitches(),
    screenshot: async (opts?: { overlay?: boolean }) => {
      const captured = await captureAnnotatedCanvas(devBridge, {
        overlay: opts?.overlay ?? true,
        originUrl: window.location.origin,
      });
      return {
        dataUrl: captured.canvas.toDataURL("image/png"),
        filename: captured.filename,
        position: captured.report,
      };
    },
    power: (item: ItemId) => devBridge.powers()?.trigger(item),
    grantPower: (item: ItemId) => devBridge.powers()?.grant(item),
    spawnOrb: (orb: ChaosOrbKind) => devBridge.powers()?.spawnOrb(orb),
    triggerOrb: (orb: ChaosOrbKind) => devBridge.powers()?.triggerOrb(orb),
    clearPowers: () => devBridge.powers()?.clear(),
    mood: (mood?: CityMood, rushBlend?: number) => {
      if (mood === undefined && rushBlend === undefined) return devBridge.mood()?.get();
      const current = devBridge.mood()?.get();
      if (!current) return undefined;
      return devBridge.setMood(mood ?? current.mood, rushBlend);
    },
    nextMood: () => devBridge.nextMood(),
    freeze: (on?: boolean) => {
      const dir = devBridge.director();
      if (!dir) return false;
      if (on === undefined) return capture.actions.toggleFreeze();
      if (dir.frozen !== on) return capture.actions.toggleFreeze();
      return dir.frozen;
    },
    stepFrame: (delta = 1) => capture.actions.stepFrame(delta),
    seekFrame: (index: number) => capture.actions.seekFrame(index),
    frameHistory: () => capture.actions.frameHistory(),
    hideUi: (on?: boolean) => {
      if (on === undefined) return capture.actions.toggleHideUi();
      capture.actions.setAllUiHidden(on);
      return on;
    },
    detachCamera: (on?: boolean) => {
      const dir = devBridge.director();
      if (!dir) return false;
      if (on === undefined) return capture.actions.toggleDetach();
      if (dir.detached !== on) return capture.actions.toggleDetach();
      return dir.detached;
    },
    photoFreeze: () => capture.actions.photoFreeze(),
    detachAndStart: () => capture.actions.detachAndStart(),
    trailerPreset: (preset: TrailerPresetId) => {
      capture.actions.setPreset(preset);
      return capture.actions.getPost();
    },
    trailerPost: (patch?: Partial<TrailerPostConfig>) =>
      patch ? capture.actions.patchPost(patch) : capture.actions.getPost(),
    takeScreenshot: (opts?: { resolution?: PhotoResolution; download?: boolean }) =>
      capture.actions.takeScreenshot(opts),
    startVideo: () => capture.actions.startVideo(),
    stopVideo: () => capture.actions.stopVideo(),
  });
}
