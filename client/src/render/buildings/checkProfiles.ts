import type { PieceKind } from "../cityGeometry.ts";
import { ringCentroid } from "../cityMath.ts";
import type { CheckInput, Defect } from "./checkStore.ts";

const TOP_SLACK = 0.02;
const SHAPES: ReadonlySet<PieceKind> = new Set(["body", "plinth", "roof"]);

interface Shape {
  top: number;
  kinds: Set<PieceKind>;
}

export function profileDefects(drawings: readonly [name: string, input: CheckInput][]): Defect[] {
  const shapes = drawings.map(([, input]) => shapesOf(input));
  const buildings = new Set(shapes.flatMap((shape) => [...shape.keys()]));
  const footprints = drawings[0]![1].footprints;
  const defects: Defect[] = [];
  for (const building of buildings) {
    const seen = shapes.map((shape) => shape.get(building));
    const kinds = new Set(seen.flatMap((shape) => [...(shape?.kinds ?? [])]));
    const at = (top: number): Defect["at"] => {
      const ring = footprints[building] ?? [];
      const [x, y] = ring.length > 0 ? ringCentroid(ring as [number, number][]) : [0, 0];
      return [x, y, top];
    };
    let worst: Defect | undefined;
    seen.forEach((shape, n) => {
      const missing = [...kinds].find((kind) => !shape?.kinds.has(kind));
      if (missing && !worst)
        worst = {
          invariant: "I8",
          building,
          kind: missing,
          at: at(Math.max(...seen.map((other) => other?.top ?? -Infinity))),
          detail: `no ${missing} on ${drawings[n]![0]}`,
          size: Infinity,
        };
      const reference = seen[0];
      if (!shape || !reference) return;
      const gap = Math.abs(shape.top - reference.top);
      if (gap > TOP_SLACK && (!worst || gap > worst.size))
        worst = {
          invariant: "I8",
          building,
          kind: "body",
          at: at(reference.top),
          detail: `top ${shape.top.toFixed(2)} m on ${drawings[n]![0]}, ${reference.top.toFixed(2)} m on ${drawings[0]![0]}`,
          size: gap,
        };
    });
    if (worst) defects.push(worst);
  }
  return defects;
}

function shapesOf({ pieces }: CheckInput): Map<number, Shape> {
  const shapes = new Map<number, Shape>();
  for (const { building, kind, geometry } of pieces) {
    if (!SHAPES.has(kind)) continue;
    const shape = shapes.get(building) ?? { top: -Infinity, kinds: new Set<PieceKind>() };
    shape.kinds.add(kind);
    if (kind !== "plinth") {
      const position = geometry.getAttribute("position");
      for (let i = 0; i < position.count; i++) shape.top = Math.max(shape.top, position.getY(i));
    }
    shapes.set(building, shape);
  }
  return shapes;
}
