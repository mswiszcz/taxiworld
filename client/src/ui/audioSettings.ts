import type { AudioSettingsControl } from "../audio/audioEngine.ts";
import { AUDIO_CHANNELS, type AudioChannel, type AudioSettings } from "../audio/audioSettings.ts";
import type { Unsubscribe } from "../platform/index.ts";
import { el, setText } from "./dom.ts";
import "./audioSettings.css";

const CHANNEL_LABELS: Record<AudioChannel, string> = {
  master: "Master",
  music: "Music",
  sfx: "Sound FX",
  engine: "Engine",
};

interface ChannelRow {
  channel: AudioChannel;
  row: HTMLElement;
  toggle: HTMLButtonElement;
  slider: HTMLInputElement;
  value: HTMLElement;
  onToggle: () => void;
  onSlide: () => void;
}

export function createAudioSettings(control: AudioSettingsControl): {
  element: HTMLElement;
  dispose(): void;
} {
  let disposed = false;

  const rows: ChannelRow[] = AUDIO_CHANNELS.map((channel) => {
    const label = CHANNEL_LABELS[channel];
    const toggle = el("button", {
      type: "button",
      class: "audio-toggle",
      "aria-label": `${label} sound`,
      "aria-pressed": "true",
    });
    const slider = el("input", {
      type: "range",
      class: "audio-slider",
      min: 0,
      max: 100,
      step: 1,
      "aria-label": `${label} volume`,
    });
    const value = el("span", { class: "audio-value" });
    const row = el(
      "div",
      { class: "audio-row" },
      el("span", { class: "audio-row-label" }, label),
      toggle,
      slider,
      value,
    );

    const onToggle = (): void => {
      if (disposed) return;
      control.setChannelEnabled(channel, !control.audioSettings[channel].enabled);
    };
    const onSlide = (): void => {
      if (disposed) return;
      control.setChannelVolume(channel, Number(slider.value) / 100);
    };

    toggle.addEventListener("click", onToggle);
    slider.addEventListener("input", onSlide);

    return { channel, row, toggle, slider, value, onToggle, onSlide };
  });

  const render = (settings: AudioSettings): void => {
    const masterMuted = !settings.master.enabled;
    for (const { channel, row, toggle, slider, value } of rows) {
      const setting = settings[channel];
      const pct = Math.round(setting.volume * 100);
      toggle.setAttribute("aria-pressed", String(setting.enabled));
      setText(toggle, setting.enabled ? "On" : "Off");
      slider.value = String(pct);
      slider.style?.setProperty?.("--fill", `${setting.enabled ? pct : 0}%`);
      setText(value, setting.enabled ? `${pct}%` : "Off");
      row.setAttribute("data-muted", String(!setting.enabled));
      if (channel !== "master") {
        row.setAttribute("data-master-muted", String(masterMuted));
      }
    }
  };

  render(control.audioSettings);
  let unsubscribe: Unsubscribe | undefined = control.onSettingsChange(render);
  const element = el("div", { class: "audio-settings" }, ...rows.map((entry) => entry.row));

  return {
    element,
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe?.();
      unsubscribe = undefined;
      for (const { toggle, slider, onToggle, onSlide } of rows) {
        toggle.removeEventListener("click", onToggle);
        slider.removeEventListener("input", onSlide);
      }
    },
  };
}
