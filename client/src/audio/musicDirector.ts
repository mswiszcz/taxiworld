export type MusicScene = "menu" | "shift" | "school" | "results" | "silent";

export type SongRole = "menu" | "shift";

export interface DriveState {
  throttle: number;
  speedRatio: number;
  airborne: boolean;
  boosting: boolean;
}

export interface MixTarget {
  gain: number;
  cutoff: number;
}

export const PANIC_ENTER_SECONDS = 10;
export const PANIC_EXIT_SECONDS = 15;
export const OPEN_CUTOFF = 20000;

export function songRole(_scene: MusicScene): SongRole | undefined {
  throw new Error("not implemented");
}

export function nextSong(
  _pool: readonly string[],
  _last: string | undefined,
  _random: () => number,
): string | undefined {
  throw new Error("not implemented");
}

export function panicState(_wasPanic: boolean, _timeLeft: number | undefined): boolean {
  throw new Error("not implemented");
}

export class MixEnvelope {
  impact(_strength: number): void {
    throw new Error("not implemented");
  }

  spin(): void {
    throw new Error("not implemented");
  }

  update(_dt: number, _drive: DriveState | undefined, _paused: boolean): MixTarget {
    throw new Error("not implemented");
  }
}
