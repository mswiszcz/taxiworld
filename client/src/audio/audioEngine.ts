import { loadMuted, saveMuted } from "../app/storage.ts";
import { platform, type Unsubscribe } from "../platform/index.ts";
import { effectiveMute, muteNotice, type MuteSources } from "./mute.ts";

const MASTER = 0.8;
const MUSIC = 0.35;
const DUCKED = 0.35;

export interface AudioBuses {
  context: AudioContext;
  master: GainNode;
  sfx: GainNode;
  music: GainNode;
}

type ReadyListener = (buses: AudioBuses) => void;

const GESTURES = ["keydown", "pointerdown", "touchend"] as const;

export class AudioEngine {
  private built: AudioBuses | undefined;
  private readonly mute: MuteSources = { player: loadMuted(import.meta.env.DEV), ad: false };
  private readonly readyListeners = new Set<ReadyListener>();
  private readonly muteListeners = new Set<(playerMuted: boolean) => void>();
  private readonly gestureListeners = new Set<() => void>();

  get buses(): AudioBuses | undefined {
    return this.built;
  }

  get playerMuted(): boolean {
    return this.mute.player;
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
      this.mute.ad = ad;
      this.applyMute();
    });
    return () => {
      for (const type of GESTURES) target.removeEventListener(type, onGesture);
      target.document.removeEventListener("visibilitychange", onVisibility);
      unsubscribeAd();
    };
  }

  setPlayerMuted(muted: boolean): string {
    this.mute.player = muted;
    saveMuted(muted);
    this.applyMute();
    for (const listener of this.muteListeners) listener(muted);
    return muteNotice(this.mute);
  }

  onMuteChange(listener: (playerMuted: boolean) => void): Unsubscribe {
    this.muteListeners.add(listener);
    return () => this.muteListeners.delete(listener);
  }

  duckMusic(seconds: number): void {
    if (!this.built) return;
    const { context, music } = this.built;
    const now = context.currentTime;
    music.gain.cancelScheduledValues(now);
    music.gain.setTargetAtTime(MUSIC * DUCKED, now, 0.03);
    music.gain.setTargetAtTime(MUSIC, now + seconds, 0.25);
  }

  private applyMute(): void {
    if (!this.built) return;
    const { context, master } = this.built;
    master.gain.setTargetAtTime(this.masterLevel(), context.currentTime, 0.05);
  }

  private masterLevel(): number {
    return effectiveMute(this.mute) ? 0 : MASTER;
  }

  private build(context: AudioContext): AudioBuses {
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 6;
    limiter.connect(context.destination);
    const master = context.createGain();
    master.gain.value = this.masterLevel();
    master.connect(limiter);
    const sfx = context.createGain();
    sfx.connect(master);
    const music = context.createGain();
    music.gain.value = MUSIC;
    music.connect(master);
    return { context, master, sfx, music };
  }
}

export const audioEngine = new AudioEngine();
