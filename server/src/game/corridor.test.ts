import { CORRIDOR, type CityData, type Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { seededRandom } from "../test/fixtures.ts";
import { CorridorDirector } from "./corridor.ts";

function multiHubCity(): {
  data: Pick<CityData, "landmarks">;
  dropoffs: (Vec2 | null)[];
  hotspots: string[];
} {
  const specs: { id: string; pos: Vec2 }[] = [
    { id: "h0", pos: [-800, -400] },
    { id: "h1", pos: [700, -400] },
    { id: "h2", pos: [-700, 450] },
    { id: "h3", pos: [750, 450] },
    { id: "h4", pos: [0, 0] },
    { id: "h5", pos: [80, 60] }, // inside h4's hubRadius (<= 240 m)
  ];
  return {
    data: {
      landmarks: specs.map(({ id, pos }) => ({ id, name: id, position: pos })),
    },
    dropoffs: specs.map(({ pos }) => pos),
    hotspots: ["h0", "h1", "h2", "h3", "h4"],
  };
}

describe("CorridorDirector", () => {
  it("progresses Act 1 -> Act 2 -> Act 3 and resets origin on reset()", () => {
    const director = new CorridorDirector(multiHubCity(), true, seededRandom());
    expect(director.actAt(0)).toBe(1);
    expect(director.actAt(CORRIDOR.act2AtSeconds - 1)).toBe(1);
    expect(director.actAt(CORRIDOR.act2AtSeconds)).toBe(2);
    expect(director.actAt(CORRIDOR.finaleAtSeconds)).toBe(3);

    director.reset(180);
    expect(director.actAt(180)).toBe(1);
    expect(director.actAt(180 + CORRIDOR.act2AtSeconds)).toBe(2);
    expect(director.actAt(180 + CORRIDOR.finaleAtSeconds)).toBe(3);
  });

  it("rotates across distinct pairs in Acts 1 & 2 and converges on Finale hub in Act 3", () => {
    const city = multiHubCity();
    const director = new CorridorDirector(city, true, seededRandom(7));

    const act1Hubs = director.activeHubPositions(10);
    const act2Hubs = director.activeHubPositions(CORRIDOR.act2AtSeconds + 5);
    const act3Hubs = director.activeHubPositions(CORRIDOR.finaleAtSeconds + 5);

    expect(act1Hubs).toHaveLength(2);
    expect(act2Hubs).toHaveLength(2);
    expect(act2Hubs).not.toEqual(act1Hubs);
    expect(act3Hubs).toHaveLength(1);

    // Near the first Act 1 hub, preferred destinations point exclusively to the opposite hub
    const nearFirst = director.preferredDestinationsFor(act1Hubs[0]!, 10);
    expect(nearFirst).not.toBeNull();
    const expectedOpp = city.dropoffs.findIndex(
      (pos) => pos && pos[0] === act1Hubs[1]![0] && pos[1] === act1Hubs[1]![1],
    );
    expect(nearFirst!.indices).toContain(expectedOpp);
    expect(nearFirst!.gravity).toBe(CORRIDOR.destinationGravity);

    // Act 3 switches pickup zone to a 350-950 m ring around the Finale hub and raises gravity
    const zone3 = director.pickupZones(CORRIDOR.finaleAtSeconds + 5);
    expect(zone3).toEqual({
      kind: "ring",
      center: act3Hubs[0],
      minRadius: CORRIDOR.finalePickupMinDistance,
      maxRadius: CORRIDOR.finalePickupMaxDistance,
    });
    const finalePref = director.preferredDestinationsFor(
      [-800, -400],
      CORRIDOR.finaleAtSeconds + 5,
    );
    expect(finalePref?.gravity).toBe(CORRIDOR.finaleGravity);
    const finaleLandmark = director.surgeLandmarkFor("finale");
    expect(finaleLandmark).not.toBeNull();
    expect(finalePref?.indices).toContain(finaleLandmark);
  });

  it("returns null / empty hubs when disabled", () => {
    const director = new CorridorDirector(multiHubCity(), false, seededRandom());
    expect(director.activeHubPositions(10)).toEqual([]);
    expect(director.clusterHubPositions()).toEqual([]);
    expect(director.preferredDestinationsFor([0, 0], 10)).toBeNull();
    expect(director.pickupZones(10)).toBeNull();
    expect(director.surgeLandmarkFor("normal")).toBeNull();
  });
});
