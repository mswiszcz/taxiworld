import { mulberry32, type CityData } from "@taxiworld/shared";
import { BatchedMesh, Matrix4, Points, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { flyerGeometry, leafGeometry, trashGeometry } from "./streetLitter.ts";
import { StreetParticles, type StreetParticlesSite } from "./streetParticles.ts";

const BARE_CITY: Pick<CityData, "roads" | "areas"> = {
  roads: [
    {
      kind: "major",
      width: 10,
      bridge: false,
      points: [
        [-100, 0],
        [100, 0],
      ],
    },
  ],
  areas: [],
};

const OPEN_SITE: StreetParticlesSite = {
  insideBuilding: () => false,
  isInWater: () => false,
  groundHeight: () => 2,
};

describe("StreetParticles", () => {
  it("disables everything on low profile and reducedMotion", () => {
    const low = new StreetParticles({
      city: BARE_CITY,
      items: [],
      site: OPEN_SITE,
      quality: "low",
      reducedMotion: false,
      random: mulberry32(1),
    });
    expect(low.root.visible).toBe(false);
    expect(low.root.children).toHaveLength(0);
    expect(low.count).toBe(0);
    low.update(1, 1 / 60, { x: 0, y: 0, z: 2 }, [], new Vector3(0, 10, 10));
    expect(low.count).toBe(0);
    low.dispose();

    const calm = new StreetParticles({
      city: BARE_CITY,
      items: [],
      site: OPEN_SITE,
      quality: "desktop",
      reducedMotion: true,
      random: mulberry32(2),
    });
    expect(calm.root.visible).toBe(false);
    expect(calm.root.children).toHaveLength(0);
    expect(calm.count).toBe(0);
    calm.dispose();
  });

  it("uses 2 non-shadow-casting drawables on desktop and 1 on phone", () => {
    const desktop = new StreetParticles({
      city: BARE_CITY,
      items: [],
      site: OPEN_SITE,
      quality: "desktop",
      reducedMotion: false,
      random: mulberry32(3),
    });
    expect(desktop.root.children).toHaveLength(2);
    expect(desktop.root.children[0]).toBeInstanceOf(BatchedMesh);
    expect(desktop.root.children[1]).toBeInstanceOf(Points);
    for (const child of desktop.root.children) {
      expect(child.castShadow).toBe(false);
      expect(child.receiveShadow).toBe(false);
    }
    desktop.dispose();

    const phone = new StreetParticles({
      city: BARE_CITY,
      items: [],
      site: OPEN_SITE,
      quality: "phone",
      reducedMotion: false,
      random: mulberry32(4),
    });
    expect(phone.root.children).toHaveLength(1);
    expect(phone.root.children[0]).toBeInstanceOf(BatchedMesh);
    phone.dispose();
  });

  it("builds consistent non-indexed procedural geometries with position and normal only", () => {
    for (const geo of [flyerGeometry(), trashGeometry(), leafGeometry()]) {
      expect(geo.getIndex()).toBeNull();
      expect(Object.keys(geo.attributes).sort()).toEqual(["normal", "position"]);
      geo.dispose();
    }
  });

  it("spawns zero leaves away from parks and trees, and spawns leaves in parks/near trees", () => {
    const noTrees = new StreetParticles({
      city: BARE_CITY,
      items: [],
      site: OPEN_SITE,
      quality: "desktop",
      reducedMotion: false,
      random: mulberry32(10),
    });
    noTrees.update(0, 1 / 60, { x: 0, y: 0, z: 2 }, [], new Vector3(0, 12, 12));
    expect(noTrees.litterCounts.leaf).toBe(0);
    expect(noTrees.litterCounts.flyer + noTrees.litterCounts.trash).toBeGreaterThan(0);
    noTrees.dispose();

    const parkCity: Pick<CityData, "roads" | "areas"> = {
      roads: [],
      areas: [
        {
          kind: "park",
          polygon: [
            [-60, -60],
            [60, -60],
            [60, 60],
            [-60, 60],
          ],
        },
      ],
    };
    const withPark = new StreetParticles({
      city: parkCity,
      items: [{ kind: "tree_autumn", position: [0, 0] }],
      site: OPEN_SITE,
      quality: "desktop",
      reducedMotion: false,
      random: mulberry32(11),
    });
    withPark.update(0, 1 / 60, { x: 0, y: 0, z: 2 }, [], new Vector3(0, 12, 12));
    expect(withPark.litterCounts.leaf).toBeGreaterThan(0);
    withPark.dispose();
  });

  it("never spawns litter inside buildings or water", () => {
    const restricted: StreetParticlesSite = {
      insideBuilding: (x, y) => x >= 0 && y >= 0,
      isInWater: (x, y) => x < 0 && y < 0,
      groundHeight: () => 1,
    };
    const particles = new StreetParticles({
      city: BARE_CITY,
      items: [],
      site: restricted,
      quality: "desktop",
      reducedMotion: false,
      random: mulberry32(12),
    });
    particles.update(0, 1 / 60, { x: 0, y: 0, z: 1 }, [], new Vector3(0, 12, 12));

    const batch = particles.root.children[0] as BatchedMesh;
    const m = new Matrix4();
    const pos = new Vector3();
    for (let i = 0; i < batch.instanceCount; i++) {
      if (!batch.getVisibleAt(i)) continue;
      batch.getMatrixAt(i, m);
      pos.setFromMatrixPosition(m);
      const worldX = pos.x;
      const worldY = -pos.z;
      expect(restricted.insideBuilding(worldX, worldY)).toBe(false);
      expect(restricted.isInWater(worldX, worldY)).toBe(false);
    }
    particles.dispose();
  });

  it("spawns denser flyers and trash on commercial/major streets than quiet streets", () => {
    const busy = new StreetParticles({
      city: {
        roads: [
          {
            kind: "major",
            width: 14,
            bridge: false,
            points: [
              [-60, 0],
              [60, 0],
            ],
          },
        ],
        areas: [
          {
            kind: "plaza",
            polygon: [
              [-50, -50],
              [50, -50],
              [50, 50],
              [-50, 50],
            ],
          },
        ],
      },
      items: [],
      site: OPEN_SITE,
      quality: "desktop",
      reducedMotion: false,
      random: mulberry32(20),
    });

    const quiet = new StreetParticles({
      city: {
        roads: [
          {
            kind: "minor",
            width: 6,
            bridge: false,
            points: [
              [-60, 0],
              [60, 0],
            ],
          },
        ],
        areas: [],
      },
      items: [],
      site: OPEN_SITE,
      quality: "desktop",
      reducedMotion: false,
      random: mulberry32(20),
    });

    busy.update(0, 1 / 60, { x: 0, y: 0, z: 2 }, [], new Vector3(0, 12, 12));
    quiet.update(0, 1 / 60, { x: 0, y: 0, z: 2 }, [], new Vector3(0, 12, 12));

    const busyTotal = busy.litterCounts.flyer + busy.litterCounts.trash;
    const quietTotal = quiet.litterCounts.flyer + quiet.litterCounts.trash;
    expect(busyTotal).toBeGreaterThan(quietTotal);
    busy.dispose();
    quiet.dispose();
  });

  it("kicks grounded litter into the air when traffic or cabs pass nearby", () => {
    const particles = new StreetParticles({
      city: BARE_CITY,
      items: [],
      site: OPEN_SITE,
      quality: "desktop",
      reducedMotion: false,
      random: mulberry32(30),
    });
    const eye = new Vector3(0, 20, 20);
    particles.update(0, 1 / 60, { x: 0, y: 0, z: 2 }, [], eye);

    const batch = particles.root.children[0] as BatchedMesh;
    const m = new Matrix4();
    const pos = new Vector3();

    // Find a visible grounded instance
    let targetIdx = -1;
    let targetX = 0;
    let targetY = 0;
    let startZ = 0;
    for (let i = 0; i < batch.instanceCount; i++) {
      if (!batch.getVisibleAt(i)) continue;
      batch.getMatrixAt(i, m);
      pos.setFromMatrixPosition(m);
      if (pos.y < 2.2) {
        targetIdx = i;
        targetX = pos.x;
        targetY = -pos.z;
        startZ = pos.y;
        break;
      }
    }
    expect(targetIdx).toBeGreaterThanOrEqual(0);

    // Parked car nearby does not loft it
    particles.update(
      0.1,
      1 / 60,
      { x: 0, y: 0, z: 2 },
      [{ x: targetX, y: targetY, vx: 0, vy: 0, heading: 0 }],
      eye,
    );
    batch.getMatrixAt(targetIdx, m);
    pos.setFromMatrixPosition(m);
    expect(pos.y).toBeCloseTo(startZ, 1);

    // Fast traffic car driving through lifts it well above ground
    for (let step = 1; step <= 4; step++) {
      particles.update(
        0.1 + step / 60,
        1 / 60,
        { x: 0, y: 0, z: 2 },
        [{ x: targetX, y: targetY, vx: 22, vy: 0, heading: 0 }],
        eye,
      );
    }
    batch.getMatrixAt(targetIdx, m);
    pos.setFromMatrixPosition(m);
    expect(pos.y).toBeGreaterThan(startZ + 0.12);

    particles.reset();
    expect(particles.litterCounts).toEqual({ flyer: 0, trash: 0, leaf: 0 });
    particles.dispose();
  });
});
