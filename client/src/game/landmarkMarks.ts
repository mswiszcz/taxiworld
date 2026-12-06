import type { Landmark, Vec2 } from "@taxiworld/shared";
import type { StampState } from "./garage.ts";
import type { Passport } from "./passport.ts";

export interface LandmarkMark {
  name: string;
  position: Vec2;
  state: StampState;
}

export function landmarkMarks(
  landmarks: readonly Landmark[],
  passport: Passport | null,
): LandmarkMark[] {
  const marks: LandmarkMark[] = [];
  for (const landmark of landmarks) {
    const state = passport ? passport.state(landmark.id) : "empty";
    if (state === undefined) continue;
    marks.push({ name: landmark.name, position: landmark.position, state });
  }
  return marks;
}

export interface NameLabel {
  anchor: Vec2;
  width: number;
}

export interface NameBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function placeNames(
  labels: readonly NameLabel[],
  area: { width: number; height: number },
  gap: number,
  height: number,
): (NameBox | undefined)[] {
  const placed: NameBox[] = [];
  return labels.map(({ anchor: [x, y], width }) => {
    const right = x + gap;
    const left = right + width > area.width ? x - gap - width : right;
    const box = {
      x: clamp(left, 0, area.width - width),
      y: clamp(y - height / 2, 0, area.height - height),
      width,
      height,
    };
    if (placed.some((other) => overlaps(other, box))) return undefined;
    placed.push(box);
    return box;
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(Math.max(min, max), value));
}

function overlaps(a: NameBox, b: NameBox): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
