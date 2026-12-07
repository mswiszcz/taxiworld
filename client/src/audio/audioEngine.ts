import type { Unsubscribe } from "../platform/index.ts";

export interface AudioBuses {
  context: AudioContext;
  master: GainNode;
  sfx: GainNode;
  music: GainNode;
}

export class AudioEngine {
  get buses(): AudioBuses | undefined {
    throw new Error("not implemented");
  }

  unlock(): void {
    throw new Error("not implemented");
  }

  onReady(_listener: (buses: AudioBuses) => void): Unsubscribe {
    throw new Error("not implemented");
  }

  install(_target: Window): Unsubscribe {
    throw new Error("not implemented");
  }

  get playerMuted(): boolean {
    throw new Error("not implemented");
  }

  setPlayerMuted(_muted: boolean): string {
    throw new Error("not implemented");
  }

  onMuteChange(_listener: (playerMuted: boolean) => void): Unsubscribe {
    throw new Error("not implemented");
  }

  duckMusic(_seconds: number): void {
    throw new Error("not implemented");
  }
}

export const audioEngine = new AudioEngine();
