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

const IMPACT_MIN = 0.35;
const IMPACT_SECONDS = 0.4;
const SPIN_SECONDS = 0.9;
const HIT_GAIN = 0.63;
const HIT_CUTOFF = 1200;
const AIR_CUTOFF = 800;
const PAUSE_CUTOFF = 1500;
const THROTTLE_DIP = 0.29;
const BOOST_GAIN = 1.19;

const SCENE_ROLES: Partial<Record<MusicScene, SongRole>> = {
  menu: "menu",
  shift: "shift",
  school: "shift",
};

export function songRole(scene: MusicScene): SongRole | undefined {
  return SCENE_ROLES[scene];
}

export function nextSong(
  pool: readonly string[],
  last: string | undefined,
  random: () => number,
): string | undefined {
  if (pool.length === 0) return undefined;
  if (pool.length === 1) return pool[0];
  const fresh = pool.filter((id) => id !== last);
  const candidates = fresh.length > 0 ? fresh : pool;
  const index = Math.min(Math.floor(random() * candidates.length), candidates.length - 1);
  return candidates[index];
}

export function panicState(wasPanic: boolean, timeLeft: number | undefined): boolean {
  if (timeLeft === undefined) return false;
  if (timeLeft <= 0) return wasPanic;
  const threshold = wasPanic ? PANIC_EXIT_SECONDS : PANIC_ENTER_SECONDS;
  return timeLeft <= threshold;
}

function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export class MixEnvelope {
  private hold = 0;

  impact(strength: number): void {
    if (!Number.isFinite(strength) || strength < IMPACT_MIN) return;
    this.hold = Math.max(this.hold, IMPACT_SECONDS);
  }

  spin(): void {
    this.hold = Math.max(this.hold, SPIN_SECONDS);
  }

  update(dt: number, drive: DriveState | undefined, paused: boolean): MixTarget {
    this.hold = Math.max(0, this.hold - Math.max(0, dt));

    let gain = 1;
    let cutoff = OPEN_CUTOFF;

    if (drive) {
      gain *= 1 - THROTTLE_DIP * clamp01(drive.throttle) * clamp01(drive.speedRatio);
      if (drive.boosting) gain *= BOOST_GAIN;
      if (drive.airborne) cutoff = Math.min(cutoff, AIR_CUTOFF);
    }

    if (this.hold > 0) {
      gain *= HIT_GAIN;
      cutoff = Math.min(cutoff, HIT_CUTOFF);
    }

    if (paused) cutoff = Math.min(cutoff, PAUSE_CUTOFF);

    return { gain, cutoff };
  }
}
