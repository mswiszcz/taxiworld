export type AudioChannel = "master" | "music" | "sfx" | "engine";
export const AUDIO_CHANNELS: readonly AudioChannel[] = ["master", "music", "sfx", "engine"];

export interface ChannelSetting {
  enabled: boolean;
  /** Normalized slider position in [0, 1]. */
  volume: number;
}

export type AudioSettings = Record<AudioChannel, ChannelSetting>;

/** Builds default per-channel audio settings, respecting dev auto-mute for master. */
export function defaultAudioSettings(mutedByDefault: boolean): AudioSettings {
  return {
    master: { enabled: !mutedByDefault, volume: 1 },
    music: { enabled: true, volume: 1 },
    sfx: { enabled: true, volume: 1 },
    engine: { enabled: true, volume: 1 },
  };
}

/** Clamps a normalized volume slider value to [0, 1] rounded to 2 decimal places. */
export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 1;
  const clamped = Math.min(1, Math.max(0, value));
  return Math.round(clamped * 100) / 100;
}

/** Applies a perceptual quadratic taper to a normalized slider value. */
export function sliderToGain(volume: number): number {
  const v = clampVolume(volume);
  return v * v;
}

/** Computes linear gain for a single channel setting. */
export function channelGain(setting: ChannelSetting): number {
  return setting.enabled ? sliderToGain(setting.volume) : 0;
}

/** Computes effective master gain, forcing 0 while an ad is playing. */
export function effectiveMasterGain(settings: AudioSettings, adMuted: boolean): number {
  return adMuted ? 0 : channelGain(settings.master);
}

/** Toggles a channel on or off while preserving its volume, or restores 100% if volume was 0. */
export function setChannelEnabled(
  settings: AudioSettings,
  channel: AudioChannel,
  enabled: boolean,
): AudioSettings {
  const current = settings[channel];
  const next: ChannelSetting =
    enabled && current.volume <= 0 ? { enabled: true, volume: 1 } : { ...current, enabled };
  return { ...settings, [channel]: next };
}

/** Updates a channel's slider volume, automatically enabling when > 0 and disabling at 0. */
export function setChannelVolume(
  settings: AudioSettings,
  channel: AudioChannel,
  volume: number,
): AudioSettings {
  const clamped = clampVolume(volume);
  return { ...settings, [channel]: { enabled: clamped > 0, volume: clamped } };
}

/** Validates and normalizes untrusted stored audio settings into a complete AudioSettings object. */
export function normalizeAudioSettings(raw: unknown, mutedByDefault: boolean): AudioSettings {
  const defaults = defaultAudioSettings(mutedByDefault);
  if (typeof raw !== "object" || raw === null) return defaults;

  const record = raw as Record<string, unknown>;
  const result: AudioSettings = {
    master: { ...defaults.master },
    music: { ...defaults.music },
    sfx: { ...defaults.sfx },
    engine: { ...defaults.engine },
  };

  for (const channel of AUDIO_CHANNELS) {
    const entry = record[channel];
    if (typeof entry !== "object" || entry === null) continue;
    const candidate = entry as Record<string, unknown>;
    const volume =
      typeof candidate.volume === "number" && Number.isFinite(candidate.volume)
        ? clampVolume(candidate.volume)
        : defaults[channel].volume;
    const rawEnabled =
      typeof candidate.enabled === "boolean" ? candidate.enabled : defaults[channel].enabled;
    result[channel] = {
      enabled: volume === 0 ? false : rawEnabled,
      volume,
    };
  }

  return result;
}
