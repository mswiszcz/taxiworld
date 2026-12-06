import { segmentsCross, type Vec2 } from "@taxiworld/shared";
import { CHASE_FRAMINGS } from "../../game/framings.ts";
import { BASE_FOV } from "../../render/chaseCamera.ts";

export const VIEW_ASPECT = 16 / 9;
export const VIEW_RANGE = 60;
const NEAR = 0.5;
const CELL = 32;

export interface CabPose {
  x: number;
  y: number;
  heading: number;
}

export interface View {
  eye: readonly [number, number, number];
  forward: readonly [number, number, number];
  right: readonly [number, number, number];
  up: readonly [number, number, number];
  tanVertical: number;
  tanHorizontal: number;
}

function normalised(v: [number, number, number]): [number, number, number] {
  const length = Math.hypot(...v);
  return [v[0] / length, v[1] / length, v[2] / length];
}

export function chaseView(cab: CabPose, framing = CHASE_FRAMINGS.close): View {
  const cos = Math.cos(cab.heading);
  const sin = Math.sin(cab.heading);
  const eye: [number, number, number] = [
    cab.x - cos * framing.distance,
    cab.y - sin * framing.distance,
    framing.height,
  ];
  const forward = normalised([
    cab.x + cos * framing.lookAhead - eye[0],
    cab.y + sin * framing.lookAhead - eye[1],
    framing.lookHeight - eye[2],
  ]);
  const right = normalised([forward[1], -forward[0], 0]);
  const up: [number, number, number] = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  const tanVertical = Math.tan((BASE_FOV * Math.PI) / 360);
  return { eye, forward, right, up, tanVertical, tanHorizontal: tanVertical * VIEW_ASPECT };
}

export function inView(view: View, x: number, y: number, z: number, range = VIEW_RANGE): boolean {
  const dx = x - view.eye[0];
  const dy = y - view.eye[1];
  const dz = z - view.eye[2];
  if (Math.hypot(dx, dy, dz) > range) return false;
  const depth = dx * view.forward[0] + dy * view.forward[1] + dz * view.forward[2];
  if (depth < NEAR) return false;
  const across = dx * view.right[0] + dy * view.right[1] + dz * view.right[2];
  const rise = dx * view.up[0] + dy * view.up[1] + dz * view.up[2];
  return (
    Math.abs(across) <= depth * view.tanHorizontal && Math.abs(rise) <= depth * view.tanVertical
  );
}

export class Occluders {
  private readonly cells = new Map<string, Vec2[][]>();

  constructor(rings: readonly Vec2[][]) {
    for (const ring of rings) {
      const xs = ring.map(([x]) => x);
      const ys = ring.map(([, y]) => y);
      for (
        let cx = Math.floor(Math.min(...xs) / CELL);
        cx <= Math.floor(Math.max(...xs) / CELL);
        cx++
      ) {
        for (
          let cy = Math.floor(Math.min(...ys) / CELL);
          cy <= Math.floor(Math.max(...ys) / CELL);
          cy++
        ) {
          const key = `${cx},${cy}`;
          const list = this.cells.get(key);
          if (list) list.push(ring);
          else this.cells.set(key, [ring]);
        }
      }
    }
  }

  blocks(ax: number, ay: number, bx: number, by: number): boolean {
    const from: Vec2 = [ax, ay];
    const to: Vec2 = [bx, by];
    const seen = new Set<Vec2[]>();
    for (
      let cx = Math.floor(Math.min(ax, bx) / CELL);
      cx <= Math.floor(Math.max(ax, bx) / CELL);
      cx++
    ) {
      for (
        let cy = Math.floor(Math.min(ay, by) / CELL);
        cy <= Math.floor(Math.max(ay, by) / CELL);
        cy++
      ) {
        for (const ring of this.cells.get(`${cx},${cy}`) ?? []) {
          if (seen.has(ring)) continue;
          seen.add(ring);
          for (let k = 0; k < ring.length; k++) {
            if (segmentsCross(from, to, ring[k]!, ring[(k + 1) % ring.length]!)) return true;
          }
        }
      }
    }
    return false;
  }
}
