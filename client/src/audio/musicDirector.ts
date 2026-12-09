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
export const RUSH_START_SECONDS = 15;
export const RUSH_FULL_SECONDS = 5;
export const RUSH_MAX_RATE = 1.07;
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
const RUSH_GAIN = 0.12;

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

export function rushAmount(timeLeft: number | undefined, active: boolean): number {
  if (!active || timeLeft === undefined || !Number.isFinite(timeLeft)) return 0;
  if (timeLeft >= RUSH_START_SECONDS) return 0;
  if (timeLeft <= RUSH_FULL_SECONDS) return 1;
  return (RUSH_START_SECONDS - timeLeft) / (RUSH_START_SECONDS - RUSH_FULL_SECONDS);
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

  update(dt: number, drive: DriveState | undefined, paused: boolean, rush = 0): MixTarget {
    this.hold = Math.max(0, this.hold - Math.max(0, dt));

    let gain = 1;
    let cutoff = OPEN_CUTOFF;

    if (drive) {
      gain *= 1 - THROTTLE_DIP * clamp01(drive.throttle) * clamp01(drive.speedRatio);
      if (drive.boosting) gain *= BOOST_GAIN;
      if (drive.airborne) cutoff = Math.min(cutoff, AIR_CUTOFF);
    }

    if (rush > 0) gain *= 1 + RUSH_GAIN * clamp01(rush);

    if (this.hold > 0) {
      gain *= HIT_GAIN;
      cutoff = Math.min(cutoff, HIT_CUTOFF);
    }

    if (paused) cutoff = Math.min(cutoff, PAUSE_CUTOFF);

    return { gain, cutoff };
  }
}
