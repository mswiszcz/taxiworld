import { describe, expect, it } from "vitest";
import type { Road } from "@taxiworld/shared";
import { scatterStreetLife, type ScatterWorld } from "./scatter.ts";
import { emptyScatterCity, openWorld } from "./scatterWorlds.ts";

describe("embankment rhythm", () => {
  const embankment: Road = {
    kind: "major",
    width: 8,
    bridge: false,
    points: [
      [-200, 0],
      [200, 0],
    ],
  };
  const waterAt = (distance: number): ScatterWorld => ({
    isFree: () => true,
    isWater: (_x, y) => y > 4 + distance,
  });
  const dry = scatterStreetLife({ ...emptyScatterCity, roads: [embankment] }, openWorld);
  const wet = (distance: number) =>
    scatterStreetLife({ ...emptyScatterCity, roads: [embankment] }, waterAt(distance));
  const kinds = (items: ReturnType<typeof scatterStreetLife>) => items.map((item) => item.kind);

  it("repeats a lamp and a bench along a river wall", () => {
    const walk = (items: ReturnType<typeof scatterStreetLife>, kind: string) =>
      items.filter((item) => item.kind === kind && Math.abs(item.position[1]) < 14).length;
    expect(walk(wet(9), "bench")).toBeGreaterThan(walk(dry, "bench"));
    expect(walk(wet(9), "lamp_post")).toBeGreaterThan(walk(dry, "lamp_post"));
  });

  it("backs each new bench onto the water", () => {
    const known = new Set(dry.map((item) => `${item.kind}${item.position}`));
    const added = wet(9).filter(
      (item) => item.kind === "bench" && !known.has(`${item.kind}${item.position}`),
    );
    expect(added.length).toBeGreaterThan(0);
    for (const { heading, position } of added) {
      expect(Math.sin(heading) * Math.sign(position[1])).toBeLessThan(-0.99);
    }
  });

  it("never sets out a bin that the server does not count", () => {
    expect(kinds(wet(9))).not.toContain("bin");
  });

  it("sets out nothing without water behind the road", () => {
    expect(kinds(dry)).not.toContain("bin");
  });

  it("sets out nothing where the water is too close to walk beside", () => {
    expect(dry).toEqual(expect.arrayContaining(wet(2.5)));
  });

  it("sets out nothing when the world has no water data", () => {
    const blind: ScatterWorld = { isFree: () => true };
    expect(scatterStreetLife({ ...emptyScatterCity, roads: [embankment] }, blind)).toEqual(dry);
  });

  it("sets out nothing on a bridge", () => {
    const bridge: Road = { ...embankment, bridge: true };
    const items = scatterStreetLife({ ...emptyScatterCity, roads: [bridge] }, waterAt(9));
    expect(items).toEqual(scatterStreetLife({ ...emptyScatterCity, roads: [bridge] }, openWorld));
  });
});
