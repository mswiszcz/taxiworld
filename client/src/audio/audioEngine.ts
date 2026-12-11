import { loadAudioSettings, saveAudioSettings } from "../app/storage.ts";
import { platform, type Unsubscribe } from "../platform/index.ts";
import {
  channelGain,
  effectiveMasterGain,
  setChannelEnabled as updateChannelEnabled,
  setChannelVolume as updateChannelVolume,
  type AudioChannel,
  type AudioSettings,
} from "./audioSettings.ts";
import { dbToGain, mixStore, type MixStore } from "./mix.ts";

const MASTER = 0.8;
const MUSIC = 0.55;
const DUCKED = 0.58;
const LEVEL_GLIDE = 0.05;

export interface AudioBuses {
  context: AudioContext;
  master: GainNode;
  sfx: GainNode;
  engine: GainNode;
  music: GainNode;
}

export interface AudioSettingsControl {
  readonly audioSettings: AudioSettings;
  setChannelEnabled(channel: AudioChannel, enabled: boolean): void;
  setChannelVolume(channel: AudioChannel, volume: number): void;
  onSettingsChange(listener: (settings: AudioSettings) => void): Unsubscribe;
}

type ReadyListener = (buses: AudioBuses) => void;

const GESTURES = ["keydown", "pointerdown", "touchend"] as const;

export class AudioEngine implements AudioSettingsControl {
  private built: AudioBuses | undefined;
  private limiterNode: DynamicsCompressorNode | undefined;
  private captureDest: MediaStreamAudioDestinationNode | undefined;
  private settings: AudioSettings = loadAudioSettings(import.meta.env.DEV);
  private adMuted = false;
  private readonly readyListeners = new Set<ReadyListener>();
  private readonly settingsListeners = new Set<(settings: AudioSettings) => void>();
  private readonly gestureListeners = new Set<() => void>();

  constructor(private readonly mix: MixStore = mixStore) {}

  get buses(): AudioBuses | undefined {
    return this.built;
  }

  get audioSettings(): AudioSettings {
    return this.settings;
  }

  /** Lazily taps the post-limiter master bus for dev video capture. */
  createCaptureStream(): MediaStream | undefined {
    if (!this.built) this.unlock();
    if (!this.built || !this.limiterNode) return undefined;
    if (!this.captureDest) {
      if (typeof this.built.context.createMediaStreamDestination !== "function") return undefined;
      this.captureDest = this.built.context.createMediaStreamDestination();
      this.limiterNode.connect(this.captureDest);
    }
    return this.captureDest.stream;
  }

  unlock(): void {
    if (!this.built) {
      try {
        this.built = this.build(new AudioContext());
      } catch {
        return;
      }
      const listeners = [...this.readyListeners];
      this.readyListeners.clear();
      for (const listener of listeners) listener(this.built);
    }
    const { context } = this.built;
    if (context.state !== "running") void context.resume();
  }

  onReady(listener: ReadyListener): Unsubscribe {
    if (this.built) {
      listener(this.built);
      return () => {};
    }
    this.readyListeners.add(listener);
    return () => this.readyListeners.delete(listener);
  }

  onGesture(listener: () => void): Unsubscribe {
    this.gestureListeners.add(listener);
    return () => this.gestureListeners.delete(listener);
  }

  install(target: Window): Unsubscribe {
    const onGesture = (): void => {
      this.unlock();
      for (const listener of [...this.gestureListeners]) listener();
    };
    const onVisibility = (): void => {
      const context = this.built?.context;
      if (!context) return;
      void (target.document.hidden ? context.suspend() : context.resume());
    };
    for (const type of GESTURES) target.addEventListener(type, onGesture);
    target.document.addEventListener("visibilitychange", onVisibility);
    const unsubscribeAd = platform.onAdPlaying((ad) => {
      this.adMuted = ad;
      this.applyMaster();
    });
    return () => {
      for (const type of GESTURES) target.removeEventListener(type, onGesture);
      target.document.removeEventListener("visibilitychange", onVisibility);
      unsubscribeAd();
    };
  }

  setChannelEnabled(channel: AudioChannel, enabled: boolean): void {
    this.settings = updateChannelEnabled(this.settings, channel, enabled);
    saveAudioSettings(this.settings);
    this.applyChannel(channel);
    this.notifySettings();
  }

  setChannelVolume(channel: AudioChannel, volume: number): void {
    this.settings = updateChannelVolume(this.settings, channel, volume);
    saveAudioSettings(this.settings);
    this.applyChannel(channel);
    this.notifySettings();
  }

  onSettingsChange(listener: (settings: AudioSettings) => void): Unsubscribe {
    this.settingsListeners.add(listener);
    return () => this.settingsListeners.delete(listener);
  }

  duckMusic(seconds: number): void {
    if (!this.built) return;
    const { context, music } = this.built;
    const now = context.currentTime;
    music.gain.cancelScheduledValues(now);
    music.gain.setTargetAtTime(this.musicLevel() * DUCKED, now, 0.03);
    music.gain.setTargetAtTime(this.musicLevel(), now + seconds, 0.25);
  }

  private notifySettings(): void {
    for (const listener of this.settingsListeners) listener(this.settings);
  }

  private applyChannel(channel: AudioChannel): void {
    switch (channel) {
      case "master":
        this.applyMaster();
        return;
      case "sfx":
        this.applySfx();
        return;
      case "engine":
        this.applyEngine();
        return;
      case "music":
        this.applyMusic();
        return;
    }
  }

  private applyMaster(): void {
    if (!this.built) return;
    const { context, master } = this.built;
    master.gain.setTargetAtTime(this.masterLevel(), context.currentTime, LEVEL_GLIDE);
  }

  private applySfx(): void {
    if (!this.built) return;
    const { context, sfx } = this.built;
    sfx.gain.setTargetAtTime(this.sfxLevel(), context.currentTime, LEVEL_GLIDE);
  }

  private applyEngine(): void {
    if (!this.built) return;
    const { context, engine } = this.built;
    engine.gain.setTargetAtTime(this.engineLevel(), context.currentTime, LEVEL_GLIDE);
  }

  private applyMusic(): void {
    if (!this.built) return;
    const { context, music } = this.built;
    const now = context.currentTime;
    music.gain.cancelScheduledValues(now);
    music.gain.setTargetAtTime(this.musicLevel(), now, LEVEL_GLIDE);
  }

  private applyLevels(): void {
    this.applyMaster();
    this.applySfx();
    this.applyEngine();
    this.applyMusic();
  }

  private masterLevel(): number {
    return (
      effectiveMasterGain(this.settings, this.adMuted) *
      MASTER *
      dbToGain(this.mix.levels.buses.master)
    );
  }

  private sfxLevel(): number {
    return channelGain(this.settings.sfx) * dbToGain(this.mix.levels.buses.sfx);
  }

  private engineLevel(): number {
    return channelGain(this.settings.engine) * dbToGain(this.mix.levels.buses.sfx);
  }

  private musicLevel(): number {
    return channelGain(this.settings.music) * MUSIC * dbToGain(this.mix.levels.buses.music);
  }

  private build(context: AudioContext): AudioBuses {
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 6;
    limiter.connect(context.destination);
    this.limiterNode = limiter;
    const master = context.createGain();
    master.gain.value = this.masterLevel();
    master.connect(limiter);
    const sfx = context.createGain();
    sfx.gain.value = this.sfxLevel();
    sfx.connect(master);
    const engine = context.createGain();
    engine.gain.value = this.engineLevel();
    engine.connect(master);
    const music = context.createGain();
    music.gain.value = this.musicLevel();
    music.connect(master);
    this.mix.onChange(() => this.applyLevels());
    return { context, master, sfx, engine, music };
  }
}

export const audioEngine = new AudioEngine();
