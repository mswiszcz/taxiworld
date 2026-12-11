import type { ChaosOrbKind, CityMood, ItemId } from "@taxiworld/shared";
import { mixStore } from "../audio/mix.ts";
import { music } from "../audio/musicPlayer.ts";
import { Sound } from "../audio/sound.ts";
import { audioMixerPanel } from "./audioMixerPanel.ts";
import { devBridge } from "./devBridge.ts";
import { isTyping, mountDevPanel, type DevPanelHandle } from "./devPanel.ts";
import { perfPanel } from "./perfPanel.ts";
import { powerToolsPanel } from "./powerToolsPanel.ts";
import { sceneToolsPanel } from "./sceneToolsPanel.ts";
import { captureAnnotatedCanvas } from "./screenshot.ts";

export function mountDevTools(): void {
  let preview: Sound | undefined;
  const panelRef: { current?: DevPanelHandle } = {};
  const toast = (message: string, ok?: boolean): void => {
    panelRef.current?.toast(message, ok);
  };

  const scene = sceneToolsPanel(devBridge, toast);
  const perf = perfPanel(devBridge, toast);
  const powers = powerToolsPanel(devBridge, toast);
  const audio = audioMixerPanel(mixStore, {
    sound: () => (preview ??= new Sound()),
    sting: (id) => music.sting(id),
  });

  const handle = mountDevPanel(
    [
      { label: "Inspect", element: scene.element },
      { label: "Perf", element: perf.element },
      { label: "Powers", element: powers.element },
      { label: "Audio", element: audio },
    ],
    [perf.hud],
  );
  panelRef.current = handle;

  const syncToggle = (): void => {
    handle.setWireframeActive(devBridge.wireframe.enabled);
  };
  devBridge.onChange(syncToggle);
  syncToggle();

  window.addEventListener("keydown", (event) => {
    if (
      !event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.repeat ||
      isTyping(event.target)
    ) {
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
    }
  });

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
  });
}
