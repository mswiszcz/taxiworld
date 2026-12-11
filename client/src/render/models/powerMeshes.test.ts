import { Vector3, type BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import {
  hyperWingGeometry,
  oilBubbleGeometry,
  oilSlickGeometry,
  pinballBumperGeometry,
  pinballBumperMaterials,
  quakeRockGeometry,
  quakeRockMaterials,
  rocketSpringArrowGeometry,
  rocketSpringGeometry,
  rocketSpringMaterials,
  sirenStrobeGeometry,
  sirenWedgeGeometry,
  sirenWedgeMaterials,
  soapBubbleGeometry,
  superBumperGeometry,
  superBumperMaterials,
} from "./chaosPowerMeshes.ts";
import {
  escortPennantGeometry,
  escortProwGeometry,
  magnetBeaconGeometry,
  magnetBeaconMaterials,
  magnetWaveRingGeometry,
  midasSparkGeometry,
  rcAntennaGeometry,
  rcAntennaMaterials,
  rcWaveRingGeometry,
  teslaArcGeometry,
  tubeNoseGeometry,
  tubeNoseMaterials,
  tubeRailsGeometry,
} from "./powerMeshes.ts";

function signedVolume6(geometry: BufferGeometry): number {
  const position = geometry.getAttribute("position");
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const cross = new Vector3();
  let volume6 = 0;
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    volume6 += a.dot(cross.crossVectors(b, c));
  }
  return volume6;
}

function triangleCount(geometry: BufferGeometry): number {
  return (geometry.getIndex()?.count ?? geometry.getAttribute("position").count) / 3;
}

describe("power meshes", () => {
  const closedMeshes: [string, () => BufferGeometry, number, number][] = [
    ["magnetBeacon", magnetBeaconGeometry, 100, 320],
    ["midasSpark", midasSparkGeometry, 16, 48],
    ["teslaArc", teslaArcGeometry, 32, 96],
    ["tubeRails", tubeRailsGeometry, 80, 160],
    ["escortPennant", escortPennantGeometry, 40, 160],
    ["rcAntenna", rcAntennaGeometry, 50, 160],
    ["rocketSpring", rocketSpringGeometry, 240, 480],
    ["rocketSpringArrow", rocketSpringArrowGeometry, 36, 64],
    ["oilSlick", oilSlickGeometry, 80, 160],
    ["oilBubble", oilBubbleGeometry, 40, 120],
    ["soapBubble", soapBubbleGeometry, 40, 120],
    ["pinballBumper", pinballBumperGeometry, 100, 220],
    ["sirenStrobe", sirenStrobeGeometry, 30, 90],
    ["quakeRock", quakeRockGeometry, 20, 48],
    ["superBumper", superBumperGeometry, 240, 440],
  ];

  it.each(closedMeshes)(
    "%s has outward triangle winding and stays within low-poly budget",
    (_name, build, minTris, maxTris) => {
      const geometry = build();
      const tris = triangleCount(geometry);
      expect(tris).toBeGreaterThanOrEqual(minTris);
      expect(tris).toBeLessThanOrEqual(maxTris);
      expect(signedVolume6(geometry)).toBeGreaterThan(0);
      geometry.dispose();
    },
  );

  it("matches material group counts for every multi-material power mesh", () => {
    const pairs: [BufferGeometry, unknown[]][] = [
      [magnetBeaconGeometry(), magnetBeaconMaterials()],
      [tubeNoseGeometry(), tubeNoseMaterials()],
      [rcAntennaGeometry(), rcAntennaMaterials()],
      [rocketSpringGeometry(), rocketSpringMaterials()],
      [pinballBumperGeometry(), pinballBumperMaterials()],
      [sirenWedgeGeometry(), sirenWedgeMaterials()],
      [quakeRockGeometry(), quakeRockMaterials()],
      [superBumperGeometry(), superBumperMaterials()],
    ];
    for (const [geometry, materials] of pairs) {
      expect(geometry.groups.length).toBe(materials.length);
      geometry.dispose();
    }
  });

  it("keeps open holographic shells and rings cleanly sized", () => {
    const nose = tubeNoseGeometry();
    nose.computeBoundingBox();
    expect(nose.boundingBox!.max.x).toBeGreaterThan(3.5);

    const prow = escortProwGeometry();
    prow.computeBoundingBox();
    expect(prow.boundingBox!.max.x).toBeGreaterThan(4);
    expect(prow.boundingBox!.max.z).toBeGreaterThan(2.5);

    const wedge = sirenWedgeGeometry();
    wedge.computeBoundingBox();
    expect(wedge.boundingBox!.max.x).toBeGreaterThan(4);
    expect(wedge.boundingBox!.max.z).toBeGreaterThan(1.9);

    const wings = hyperWingGeometry();
    wings.computeBoundingBox();
    expect(wings.boundingBox!.max.x).toBeGreaterThan(3);
    expect(wings.boundingBox!.max.z).toBeGreaterThan(2.2);

    const magnetRing = magnetWaveRingGeometry();
    magnetRing.computeBoundingBox();
    expect(magnetRing.boundingBox!.max.x).toBeCloseTo(1, 3);

    const rcRing = rcWaveRingGeometry();
    rcRing.computeBoundingBox();
    expect(rcRing.boundingBox!.max.x).toBeGreaterThan(0.2);

    nose.dispose();
    prow.dispose();
    wedge.dispose();
    wings.dispose();
    magnetRing.dispose();
    rcRing.dispose();
  });
});
