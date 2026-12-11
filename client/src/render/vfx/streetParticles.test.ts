import { mulberry32, type CityData } from "@taxiworld/shared";
import { BatchedMesh, Matrix4, Mesh, MeshLambertMaterial, Points, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { FLYER_CREATIVES } from "./flyerAtlas.ts";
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

const silentLoader = () => Promise.resolve(undefined);

describe("StreetParticles", () => {
  it("disables everything on low profile and reducedMotion", () => {
    const low = new StreetParticles({
      city: BARE_CITY,
      items: [],
      site: OPEN_SITE,
      quality: "low",
      reducedMotion: false,
      random: mulberry32(1),
      flyerLoader: silentLoader,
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
      flyerLoader: silentLoader,
    });
    expect(calm.root.visible).toBe(false);
    expect(calm.root.children).toHaveLength(0);
    expect(calm.count).toBe(0);
    calm.dispose();
  });

  it("uses 4 non-shadow-casting drawables on desktop and 3 on phone (rain hidden until active)", () => {
    const desktop = new StreetParticles({
      city: BARE_CITY,
      items: [],
      site: OPEN_SITE,
      quality: "desktop",
      reducedMotion: false,
      random: mulberry32(3),
      flyerLoader: silentLoader,
    });
    expect(desktop.root.children).toHaveLength(4);
    expect(desktop.root.children[0]).toBeInstanceOf(BatchedMesh);
    expect(desktop.root.children[1]).toBeInstanceOf(BatchedMesh);
    expect(desktop.root.children[2]).toBeInstanceOf(Points);
    expect(desktop.root.children[3]).toBeInstanceOf(Mesh);
    expect(desktop.root.children[3]!.visible).toBe(false);
    desktop.setMood({ rainIntensity: 1, starStrength: 0 });
    expect(desktop.root.children[2]!.visible).toBe(false);
    expect(desktop.root.children[3]!.visible).toBe(true);
    desktop.setMood({ rainIntensity: 0, starStrength: 1 });
    expect(desktop.root.children[2]!.visible).toBe(false);
    expect(desktop.root.children[3]!.visible).toBe(false);
    desktop.setMood({ rainIntensity: 0, starStrength: 0 });
    expect(desktop.root.children[2]!.visible).toBe(true);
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
      flyerLoader: silentLoader,
    });
    expect(phone.root.children).toHaveLength(3);
    expect(phone.root.children[0]).toBeInstanceOf(BatchedMesh);
    expect(phone.root.children[1]).toBeInstanceOf(BatchedMesh);
    expect(phone.root.children[2]).toBeInstanceOf(Mesh);
    expect(phone.root.children[2]!.visible).toBe(false);
    phone.dispose();
  });

  it("builds textured non-indexed flyer geometry and untextured trash/leaf geometry", () => {
    const flyer = flyerGeometry(1, 1, 4, 2);
    expect(flyer.getIndex()).toBeNull();
    expect(Object.keys(flyer.attributes).sort()).toEqual(["normal", "position", "uv"]);
    flyer.dispose();

    for (const geo of [trashGeometry(), leafGeometry()]) {
      expect(geo.getIndex()).toBeNull();
      expect(Object.keys(geo.attributes).sort()).toEqual(["normal", "position"]);
      geo.dispose();
    }
  });

  it("loads parody ad creatives for flyers and attaches a texture map", () => {
    const loader = vi.fn().mockResolvedValue(undefined);
    const particles = new StreetParticles({
      city: BARE_CITY,
      items: [],
      site: OPEN_SITE,
      quality: "desktop",
      reducedMotion: false,
      random: mulberry32(7),
      flyerLoader: loader,
    });
    const flyerMesh = particles.root.children[0] as BatchedMesh;
    const mat = flyerMesh.material as MeshLambertMaterial;
    expect(mat.map).toBeTruthy();
    expect(loader).toHaveBeenCalledTimes(FLYER_CREATIVES.length);
    for (const creative of FLYER_CREATIVES) {
      expect(loader).toHaveBeenCalledWith(expect.stringContaining(creative));
    }
    particles.dispose();
  });

  it("spawns zero leaves away from parks and trees, and spawns leaves in parks/near trees", () => {
    const noTrees = new StreetParticles({
      city: BARE_CITY,
      items: [],
      site: OPEN_SITE,
      quality: "desktop",
      reducedMotion: false,
      random: mulberry32(10),
      flyerLoader: silentLoader,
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
      flyerLoader: silentLoader,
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
      flyerLoader: silentLoader,
    });
    particles.update(0, 1 / 60, { x: 0, y: 0, z: 1 }, [], new Vector3(0, 12, 12));

    const flyerMesh = particles.root.children[0] as BatchedMesh;
    const propMesh = particles.root.children[1] as BatchedMesh;
    const m = new Matrix4();
    const pos = new Vector3();
    for (const batch of [flyerMesh, propMesh]) {
      for (let i = 0; i < batch.instanceCount; i++) {
        if (!batch.getVisibleAt(i)) continue;
        batch.getMatrixAt(i, m);
        pos.setFromMatrixPosition(m);
        const worldX = pos.x;
        const worldY = -pos.z;
        expect(restricted.insideBuilding(worldX, worldY)).toBe(false);
        expect(restricted.isInWater(worldX, worldY)).toBe(false);
      }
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
      flyerLoader: silentLoader,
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
      flyerLoader: silentLoader,
    });

    busy.update(0, 1 / 60, { x: 0, y: 0, z: 2 }, [], new Vector3(0, 12, 12));
    quiet.update(0, 1 / 60, { x: 0, y: 0, z: 2 }, [], new Vector3(0, 12, 12));

    const busyTotal = busy.litterCounts.flyer + busy.litterCounts.trash;
    const quietTotal = quiet.litterCounts.flyer + quiet.litterCounts.trash;
    expect(busyTotal).toBeGreaterThan(quietTotal);
    busy.dispose();
    quiet.dispose();
  });

  it("kicks grounded flyers and props into the air when traffic or cabs pass nearby", () => {
    const particles = new StreetParticles({
      city: BARE_CITY,
      items: [],
      site: OPEN_SITE,
      quality: "desktop",
      reducedMotion: false,
      random: mulberry32(30),
      flyerLoader: silentLoader,
    });
    const eye = new Vector3(0, 20, 20);
    particles.update(0, 1 / 60, { x: 0, y: 0, z: 2 }, [], eye);

    const flyerMesh = particles.root.children[0] as BatchedMesh;
    const propMesh = particles.root.children[1] as BatchedMesh;
    const m = new Matrix4();
    const pos = new Vector3();

    const findGrounded = (batch: BatchedMesh) => {
      for (let i = 0; i < batch.instanceCount; i++) {
        if (!batch.getVisibleAt(i)) continue;
        batch.getMatrixAt(i, m);
        pos.setFromMatrixPosition(m);
        if (pos.y < 2.2) return { idx: i, x: pos.x, y: -pos.z, startZ: pos.y };
      }
      return undefined;
    };

    const flyerTarget = findGrounded(flyerMesh)!;
    const propTarget = findGrounded(propMesh)!;
    expect(flyerTarget).toBeDefined();
    expect(propTarget).toBeDefined();

    // Parked car nearby does not loft flyer
    particles.update(
      0.1,
      1 / 60,
      { x: 0, y: 0, z: 2 },
      [{ x: flyerTarget.x, y: flyerTarget.y, vx: 0, vy: 0, heading: 0 }],
      eye,
    );
    flyerMesh.getMatrixAt(flyerTarget.idx, m);
    pos.setFromMatrixPosition(m);
    expect(pos.y).toBeCloseTo(flyerTarget.startZ, 1);

    // Fast traffic car driving through lifts both flyer and prop well above ground
    for (let step = 1; step <= 4; step++) {
      particles.update(
        0.1 + step / 60,
        1 / 60,
        { x: 0, y: 0, z: 2 },
        [
          { x: flyerTarget.x, y: flyerTarget.y, vx: 22, vy: 0, heading: 0 },
          { x: propTarget.x, y: propTarget.y, vx: 22, vy: 0, heading: 0 },
        ],
        eye,
      );
    }
    flyerMesh.getMatrixAt(flyerTarget.idx, m);
    pos.setFromMatrixPosition(m);
    expect(pos.y).toBeGreaterThan(flyerTarget.startZ + 0.12);

    propMesh.getMatrixAt(propTarget.idx, m);
    pos.setFromMatrixPosition(m);
    expect(pos.y).toBeGreaterThan(propTarget.startZ + 0.12);

    particles.reset();
    expect(particles.litterCounts).toEqual({ flyer: 0, trash: 0, leaf: 0 });
    particles.dispose();
  });
});
