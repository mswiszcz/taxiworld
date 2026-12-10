import { describe, expect, it } from "vitest";
import {
  channelGain,
  clampVolume,
  defaultAudioSettings,
  effectiveMasterGain,
  normalizeAudioSettings,
  setChannelEnabled,
  setChannelVolume,
  sliderToGain,
} from "./audioSettings.ts";

describe("defaultAudioSettings", () => {
  it("enables all channels when not muted by default", () => {
    expect(defaultAudioSettings(false)).toEqual({
      master: { enabled: true, volume: 1 },
      music: { enabled: true, volume: 1 },
      sfx: { enabled: true, volume: 1 },
      engine: { enabled: true, volume: 1 },
    });
  });

  it("mutes only master when muted by default while keeping music, sfx, and engine enabled", () => {
    expect(defaultAudioSettings(true)).toEqual({
      master: { enabled: false, volume: 1 },
      music: { enabled: true, volume: 1 },
      sfx: { enabled: true, volume: 1 },
      engine: { enabled: true, volume: 1 },
    });
  });
});

describe("clampVolume & sliderToGain", () => {
  it("clamps and rounds normalized volumes to 2 decimals", () => {
    expect(clampVolume(-0.4)).toBe(0);
    expect(clampVolume(1.5)).toBe(1);
    expect(clampVolume(0.345)).toBe(0.35);
    expect(clampVolume(Number.NaN)).toBe(1);
    expect(clampVolume(Infinity)).toBe(1);
  });

  it("applies a quadratic perceptual taper", () => {
    expect(sliderToGain(0)).toBe(0);
    expect(sliderToGain(0.5)).toBe(0.25);
    expect(sliderToGain(1)).toBe(1);
  });
});

describe("channelGain & effectiveMasterGain", () => {
  it("returns 0 when the channel is disabled regardless of volume", () => {
    expect(channelGain({ enabled: false, volume: 0.8 })).toBe(0);
    expect(channelGain({ enabled: true, volume: 0.5 })).toBe(0.25);
  });

  it("forces master gain to 0 while an ad is playing", () => {
    const settings = defaultAudioSettings(false);
    expect(effectiveMasterGain(settings, false)).toBe(1);
    expect(effectiveMasterGain(settings, true)).toBe(0);
  });
});

describe("setChannelEnabled & setChannelVolume", () => {
  it("preserves stored volume when toggling a channel off and back on", () => {
    const base = setChannelVolume(defaultAudioSettings(false), "music", 0.4);
    const muted = setChannelEnabled(base, "music", false);
    expect(muted.music).toEqual({ enabled: false, volume: 0.4 });
    expect(setChannelEnabled(muted, "music", true).music).toEqual({ enabled: true, volume: 0.4 });
  });

  it("restores 100% volume when enabling a channel whose volume was 0", () => {
    const zeroed = setChannelVolume(defaultAudioSettings(false), "sfx", 0);
    expect(zeroed.sfx).toEqual({ enabled: false, volume: 0 });
    expect(setChannelEnabled(zeroed, "sfx", true).sfx).toEqual({ enabled: true, volume: 1 });
  });

  it("auto-enables when sliding above 0 and auto-disables at 0", () => {
    const muted = defaultAudioSettings(true);
    const raised = setChannelVolume(muted, "master", 0.6);
    expect(raised.master).toEqual({ enabled: true, volume: 0.6 });
    expect(setChannelVolume(raised, "master", 0).master).toEqual({ enabled: false, volume: 0 });
  });
});

describe("normalizeAudioSettings", () => {
  it("falls back to defaults for non-object inputs", () => {
    expect(normalizeAudioSettings(undefined, false)).toEqual(defaultAudioSettings(false));
    expect(normalizeAudioSettings("bad", true)).toEqual(defaultAudioSettings(true));
    expect(normalizeAudioSettings(null, true)).toEqual(defaultAudioSettings(true));
  });

  it("merges partial channel entries, clamps invalid volumes, and disables 0-volume channels", () => {
    const normalized = normalizeAudioSettings(
      {
        master: { enabled: true, volume: 2 },
        music: { enabled: true, volume: 0 },
        sfx: { enabled: "yes", volume: Number.NaN },
        engine: { enabled: false, volume: 0.4 },
      },
      true,
    );
    expect(normalized).toEqual({
      master: { enabled: true, volume: 1 },
      music: { enabled: false, volume: 0 },
      sfx: { enabled: true, volume: 1 },
      engine: { enabled: false, volume: 0.4 },
    });
  });
});
