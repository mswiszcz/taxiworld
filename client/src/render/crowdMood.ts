export type Mood = "idle" | "wave" | "cheer" | "scatter" | "hail" | "leap";

export interface Mover {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Reaction {
  mood: Mood;
  age: number;
  dx: number;
  dy: number;
}

export interface FigurePose {
  lift: number;
  armLeft: number;
  armRight: number;
}

export const WAVE_RADIUS = 22;
export const CHEER_RADIUS = 35;
export const SCATTER_SECONDS = 1.4;

const SCATTER_SPEED = 7;
const SCATTER_LOOKAHEAD = 1.3;
const SCATTER_WIDTH = 3.2;
const DODGE = 2.4;
const HOP_SECONDS = 0.5;
const HAIL_CYCLE = 1.6;

export function moodFor(x: number, y: number, cab: Mover, cheering: boolean): Mood {
  const dx = x - cab.x;
  const dy = y - cab.y;
  const speed = Math.hypot(cab.vx, cab.vy);
  if (speed >= SCATTER_SPEED) {
    const ahead = (dx * cab.vx + dy * cab.vy) / speed;
    const lateral = Math.abs(dx * cab.vy - dy * cab.vx) / speed;
    if (ahead > 0 && ahead < speed * SCATTER_LOOKAHEAD && lateral < SCATTER_WIDTH) return "scatter";
  }
  const distance = Math.hypot(dx, dy);
  if (cheering && distance < CHEER_RADIUS) return "cheer";
  return distance < WAVE_RADIUS ? "wave" : "idle";
}

interface Dodge {
  started: number;
  dirX: number;
  dirY: number;
}

export class Reactions {
  private readonly dodges = new Map<number, Dodge>();

  react(id: number, x: number, y: number, cab: Mover, time: number, cheering: boolean): Reaction {
    let dodge = this.dodges.get(id);
    if (dodge && time - dodge.started >= SCATTER_SECONDS) {
      this.dodges.delete(id);
      dodge = undefined;
    }
    const mood = moodFor(x, y, cab, cheering);
    if (!dodge && mood === "scatter") {
      const speed = Math.hypot(cab.vx, cab.vy) || 1;
      const side = Math.sign((x - cab.x) * cab.vy - (y - cab.y) * cab.vx) || 1;
      dodge = { started: time, dirX: (cab.vy / speed) * side, dirY: (-cab.vx / speed) * side };
      this.dodges.set(id, dodge);
    }
    if (dodge) {
      const age = time - dodge.started;
      const push = DODGE * Math.sin(Math.PI * Math.min(1, age / SCATTER_SECONDS));
      return { mood: "scatter", age, dx: dodge.dirX * push, dy: dodge.dirY * push };
    }
    return { mood, age: 0, dx: 0, dy: 0 };
  }

  prune(time: number): void {
    for (const [id, dodge] of this.dodges) {
      if (time - dodge.started >= SCATTER_SECONDS) this.dodges.delete(id);
    }
  }
}

function hop(cycle: number, height: number): number {
  return cycle < HOP_SECONDS ? Math.sin((Math.PI * cycle) / HOP_SECONDS) * height : 0;
}

export function facesCab(mood: Mood): boolean {
  return mood === "cheer";
}

export function figurePose(mood: Mood, time: number, phase: number, age = 0): FigurePose {
  const t = time + phase;
  switch (mood) {
    case "wave":
      return { lift: 0, armLeft: 0.1, armRight: 1.1 + 0.25 * Math.sin(t * 9) };
    case "cheer":
      return {
        lift: Math.abs(Math.sin(t * 6)) * 0.3,
        armLeft: 2.7 + 0.25 * Math.sin(t * 12),
        armRight: 2.7 + 0.25 * Math.sin(t * 12 + 1),
      };
    case "hail":
      return {
        lift: hop(t % HAIL_CYCLE, 0.45),
        armLeft: 0.15,
        armRight: 2.7 + 0.4 * Math.sin(t * 10),
      };
    case "scatter":
      return {
        lift: hop(age, 0.8),
        armLeft: 2.2 + 0.6 * Math.sin(t * 20),
        armRight: 2.2 + 0.6 * Math.sin(t * 20 + 2),
      };
    case "leap":
      return { lift: 0, armLeft: 2.4, armRight: 2.4 };
    case "idle":
      return { lift: 0, armLeft: 0.08 + 0.05 * Math.sin(t * 1.3), armRight: 0.08 };
  }
}
