const SMOOTHING_SECONDS = 0.3;
const BRAKE_ON = 1;
const COASTING = 0.3;
const PULL_AWAY = 0.3;
const STANDING_SPEED = 0.6;

interface Motion {
  speed: number;
  acceleration: number;
  braking: boolean;
}

export class TrafficBrakes {
  private readonly motions = new Map<number, Motion>();

  update(id: number, vx: number, vy: number, dt: number): boolean {
    const speed = Math.hypot(vx, vy);
    const motion = this.motions.get(id);
    if (!motion) {
      this.motions.set(id, { speed, acceleration: 0, braking: false });
      return false;
    }
    if (dt <= 0) return motion.braking;
    const follow = 1 - Math.exp(-dt / SMOOTHING_SECONDS);
    motion.acceleration += ((speed - motion.speed) / dt - motion.acceleration) * follow;
    motion.speed = speed;
    if (!motion.braking) motion.braking = motion.acceleration < -BRAKE_ON;
    else if (speed < STANDING_SPEED) motion.braking = motion.acceleration < PULL_AWAY;
    else motion.braking = motion.acceleration < -COASTING;
    return motion.braking;
  }

  keep(ids: ReadonlyMap<number, unknown>): void {
    for (const id of this.motions.keys()) if (!ids.has(id)) this.motions.delete(id);
  }
}
