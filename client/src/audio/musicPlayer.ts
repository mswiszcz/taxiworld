import type { AudioEngine } from "./audioEngine.ts";
import { cachedMusic } from "./musicCache.ts";
import type { DriveState, MusicScene } from "./musicDirector.ts";
import { MUSIC, type MusicCatalogue, type StingId } from "./tracks.ts";

export class MusicPlayer {
  constructor(
    _engine: AudioEngine,
    _catalogue: MusicCatalogue = MUSIC,
    _load: (url: string) => Promise<Blob | undefined> = cachedMusic,
    _random: () => number = Math.random,
  ) {}

  start(): void {
    throw new Error("not implemented");
  }

  setScene(_scene: MusicScene): void {
    throw new Error("not implemented");
  }

  setTimeLeft(_seconds: number | undefined): void {
    throw new Error("not implemented");
  }

  drive(_state: DriveState | undefined): void {
    throw new Error("not implemented");
  }

  impact(_strength: number): void {
    throw new Error("not implemented");
  }

  spin(): void {
    throw new Error("not implemented");
  }

  setPaused(_paused: boolean): void {
    throw new Error("not implemented");
  }

  sting(_id: StingId): void {
    throw new Error("not implemented");
  }
}
