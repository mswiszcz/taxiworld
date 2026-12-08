import { it } from "vitest";
import { readFileSync } from "node:fs";
import { roadMarkings } from "./streetMarkings.ts";
it("find", () => {
  const city = JSON.parse(readFileSync("shared/data/london.json", "utf8"));
  const m = roadMarkings(city.roads);
  const near = (p: number[]) => Math.hypot(p[0]! - 40, p[1]! + 493);
  const zebras = m.crossings.filter((c) => !c.bridge).sort((a, b) => near(a.centre) - near(b.centre)).slice(0, 5).map((c) => [c.centre.map((v) => +v.toFixed(1)), c.tangent.map((v) => +v.toFixed(2))]);
  const service = city.roads.filter((r: any) => r.kind === "service" && !r.bridge).map((r: any) => r.points[0]).sort((a: number[], b: number[]) => near(a) - near(b)).slice(0, 4);
  const bridges = city.roads.filter((r: any) => r.bridge && r.kind !== "pedestrian").map((r: any) => [r.name, r.points[0], r.points.at(-1)]).slice(0, 4);
  const plazas = city.areas.filter((a: any) => a.kind === "plaza").map((a: any) => a.polygon[0]).sort((a: number[], b: number[]) => near(a) - near(b)).slice(0, 4);
  const school = JSON.parse(readFileSync("shared/data/school.json", "utf8"));
  throw new Error(JSON.stringify({ zebras, service, bridges, plazas, schoolBounds: school.bounds, schoolRoad: school.roads.slice(0, 3).map((r: any) => [r.kind, r.width, r.points.slice(0, 2)]) }));
});
