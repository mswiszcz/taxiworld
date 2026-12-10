import { mulberry32 } from "@taxiworld/shared";
import { Color, Matrix4, ShaderLib, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { cameraFade, ChunkPool, puffScale, selfLitFragment } from "./chunks.ts";
import type { Chunk } from "./shatter.ts";

const STEP = 1 / 60;

const chunk = (overrides: Partial<Chunk> = {}): Chunk => ({
  x: 0,
  y: 0,
  z: 1,
  vx: 0,
  vy: 0,
  vz: 0,
  color: "#ffffff",
  size: 0.3,
  life: 1,
  ...overrides,
});

const uploads = (pool: ChunkPool): number[] => [
  pool.mesh.instanceMatrix.version,
  pool.mesh.instanceColor!.version,
];

describe("ChunkPool", () => {
  describe("when freshly built", () => {
    it("draws one invisible primer instance", () => {
      const pool = new ChunkPool(1, mulberry32(1));
      const scale = new Vector3().setFromMatrixScale(pool.mesh.getMatrixAt(0, new Matrix4()));
      expect(pool.mesh.count).toBe(1);
      expect(scale.length()).toBe(0);
    });

    it("drops the primer on the first update", () => {
      const pool = new ChunkPool(1, mulberry32(1));
      pool.update(STEP);
      expect(pool.mesh.count).toBe(0);
      expect(pool.mesh.visible).toBe(true);
    });
  });

  describe("with a slab chunk", () => {
    it("draws it at its own proportions", () => {
      const pool = new ChunkPool(1, mulberry32(1), "slab", 8);
      pool.emit([chunk({ size: 2, dims: [1, 0.5, 0.05] })], 0);
      pool.update(STEP);
      const scale = new Vector3().setFromMatrixScale(pool.mesh.getMatrixAt(0, new Matrix4()));
      expect(scale.x).toBeCloseTo(2);
      expect(scale.y).toBeCloseTo(1);
      expect(scale.z).toBeCloseTo(0.1);
    });

    it("tracks groundAt dynamically and settles flat onto lower ground", () => {
      const groundAt = (x: number) => (x < 2 ? 2.0 : 0.0);
      const pool = new ChunkPool(1, mulberry32(1), "slab", 8, false, false, groundAt);
      pool.emit(
        [chunk({ x: 0, z: 2.3, vx: 8, vz: 2, size: 1, life: 10, dims: [1, 0.67, 0.04] })],
        2.0,
      );
      for (let n = 0; n < 180; n++) pool.update(STEP);
      const pos = new Vector3().setFromMatrixPosition(matrixOf(pool, 0));
      expect(pos.x).toBeGreaterThan(2);
      expect(pos.y).toBeLessThan(0.1);
      expect(pos.y).toBeGreaterThanOrEqual(0);
    });
  });

  describe("without live chunks", () => {
    it("uploads nothing", () => {
      const pool = new ChunkPool(1, mulberry32(1));
      const before = uploads(pool);
      pool.update(STEP);
      pool.update(STEP);
      expect(uploads(pool)).toEqual(before);
    });
  });

  describe("with live chunks", () => {
    it("uploads only the live range", () => {
      const pool = new ChunkPool(1, mulberry32(1));
      pool.emit([chunk(), chunk({ x: 2 })], 0);
      pool.update(STEP);
      expect(pool.mesh.count).toBe(2);
      expect(pool.mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 32 }]);
      expect(pool.mesh.instanceColor!.updateRanges).toEqual([{ start: 0, count: 6 }]);
    });
  });

  describe("when the last chunk dies", () => {
    it("stays renderable with zero count", () => {
      const pool = new ChunkPool(1, mulberry32(1));
      pool.emit([chunk({ life: STEP / 2 })], 0);
      pool.update(STEP);
      expect(pool.mesh.count).toBe(0);
      expect(pool.mesh.visible).toBe(true);
    });
  });
});

describe("ChunkPool solid chunks", () => {
  describe("when thrown fast", () => {
    it("slows down in the air", () => {
      const pool = new ChunkPool(1, mulberry32(1), "rock", 1);
      pool.emit([chunk({ z: 1000, vx: 40, life: 5 })], 0);
      const x = (): number => new Vector3().setFromMatrixPosition(matrixOf(pool)).x;
      const run = (frames: number): void => {
        for (let n = 0; n < frames; n++) pool.update(STEP);
      };
      run(30);
      const early = x();
      run(30);
      expect(x() - early).toBeLessThan(early * 0.9);
    });
  });

  describe("after settling on the ground", () => {
    it("sleeps with zero GPU uploads until its final shrink", () => {
      const pool = new ChunkPool(1, mulberry32(1), "rock", 4);
      pool.emit([chunk({ z: 0.12, life: 3 })], 0);
      for (let n = 0; n < 20; n++) pool.update(STEP);
      const restingUploads = uploads(pool);
      for (let n = 0; n < 30; n++) pool.update(STEP);
      expect(uploads(pool)).toEqual(restingUploads);
      expect(pool.count).toBe(1);

      // Advance into SHRINK_SECONDS (0.4 s) -> wakes, shrinks, then dies
      for (let n = 0; n < 150; n++) pool.update(STEP);
      expect(uploads(pool)).not.toEqual(restingUploads);
      for (let n = 0; n < 40; n++) pool.update(STEP);
      expect(pool.count).toBe(0);
    });

    it("swaps a sleeping chunk cleanly when an earlier chunk expires", () => {
      const pool = new ChunkPool(1, mulberry32(1), "rock", 4);
      pool.emit([chunk({ x: 1, z: 0.12, life: 0.5, color: "#ff0000" })], 0);
      pool.emit([chunk({ x: 5, z: 0.12, life: 5, color: "#00ff00" })], 0);
      for (let n = 0; n < 40; n++) pool.update(STEP);
      expect(pool.count).toBe(1);
      const pos = new Vector3().setFromMatrixPosition(matrixOf(pool, 0));
      const col = new Color();
      pool.mesh.getColorAt(0, col);
      expect(pos.x).toBeCloseTo(5, 1);
      expect(col.getHexString()).toBe("00ff00");
    });
  });

  describe("when full", () => {
    it("recycles the shortest-lived chunk first", () => {
      const pool = new ChunkPool(1, mulberry32(1), "rock", 2);
      pool.emit([chunk({ x: 1, z: 0.12, life: 1 }), chunk({ x: 2, z: 0.12, life: 10 })], 0);
      pool.update(STEP);
      pool.emit([chunk({ x: 3, z: 0.12, life: 8 })], 0);
      pool.update(STEP);
      expect(pool.count).toBe(2);
      const xs = [0, 1].map((slot) =>
        Math.round(new Vector3().setFromMatrixPosition(matrixOf(pool, slot)).x),
      );
      expect(xs.sort()).toEqual([2, 3]);
    });
  });
});

describe("ChunkPool.expire", () => {
  it("drops every live chunk next update", () => {
    const pool = new ChunkPool(1, mulberry32(1));
    pool.emit([chunk(), chunk({ x: 2 })], 0);
    pool.update(STEP);
    pool.expire();
    pool.update(STEP);
    expect(pool.mesh.count).toBe(0);
  });
});

const puff = (overrides: Partial<Chunk> = {}): Chunk =>
  chunk({ z: 1, size: 1, life: 1, color: "#eeeae4", ...overrides });

const puffPool = (seed = 1, capacity = 8): ChunkPool =>
  new ChunkPool(1, mulberry32(seed), "puff", capacity);

const matrixOf = (pool: ChunkPool, slot = 0): Matrix4 => pool.mesh.getMatrixAt(slot, new Matrix4());

const heightOf = (pool: ChunkPool, slot = 0): number =>
  new Vector3().setFromMatrixPosition(matrixOf(pool, slot)).y;

const sizeOf = (pool: ChunkPool, slot = 0): number =>
  new Vector3().setFromMatrixScale(matrixOf(pool, slot)).length();

function run(pool: ChunkPool, seconds: number): void {
  for (let t = 0; t < seconds; t += STEP) pool.update(STEP);
}

describe("ChunkPool puffs", () => {
  describe("when emitted at rest", () => {
    it("rises without gravity", () => {
      const pool = puffPool();
      pool.emit([puff()], 0);
      pool.update(STEP);
      const start = heightOf(pool);
      run(pool, 0.3);
      expect(heightOf(pool)).toBeGreaterThan(start);
    });

    it("arcs back down to the floor when gravity is set", () => {
      const pool = puffPool();
      pool.emit([puff({ z: 0.1, vz: 3, life: 0.8, gravity: 16 })], 0);
      pool.update(STEP);
      const start = heightOf(pool);
      run(pool, 0.15);
      const peak = heightOf(pool);
      run(pool, 0.45);
      expect(peak).toBeGreaterThan(start);
      expect(heightOf(pool)).toBeCloseTo(0, 3);
    });
  });

  describe("when thrown sideways", () => {
    it("slows down under drag", () => {
      const pool = puffPool();
      pool.emit([puff({ vx: 4 })], 0);
      const travelled = (seconds: number): number => {
        const before = new Vector3().setFromMatrixPosition(matrixOf(pool)).x;
        run(pool, seconds);
        return new Vector3().setFromMatrixPosition(matrixOf(pool)).x - before;
      };
      pool.update(STEP);
      const early = travelled(0.2);
      const late = travelled(0.2);
      expect(late).toBeLessThan(early);
    });
  });

  describe("with puffs over their life", () => {
    it("grows, then shrinks to nothing", () => {
      const pool = puffPool();
      pool.emit([puff({ life: 1 })], 0);
      pool.update(STEP);
      const young = sizeOf(pool);
      run(pool, 0.25);
      const peak = sizeOf(pool);
      run(pool, 0.6);
      const old = sizeOf(pool);
      expect(peak).toBeGreaterThan(young);
      expect(old).toBeLessThan(peak / 2);
    });

    it("frees its slot when it ends", () => {
      const pool = puffPool();
      pool.emit([puff({ life: 0.5 })], 0);
      run(pool, 0.6);
      expect(pool.count).toBe(0);
      expect(pool.mesh.count).toBe(0);
    });

    it("keeps its colour as set", () => {
      const pool = puffPool();
      pool.emit([puff({ color: "#e8dcc2" })], 0);
      pool.update(STEP);
      const color = new Color();
      pool.mesh.getColorAt(0, color);
      expect(color.getHexString()).toBe("e8dcc2");
    });
  });

  describe("when full", () => {
    it("recycles slots instead of growing", () => {
      const pool = puffPool(1, 3);
      pool.emit(
        Array.from({ length: 10 }, () => puff()),
        0,
      );
      pool.update(STEP);
      expect(pool.count).toBe(3);
    });
  });

  describe("when full of longer-lived puffs", () => {
    it("replaces the one with least life left", () => {
      const pool = puffPool(1, 2);
      pool.emit([puff({ life: 0.1 }), puff({ life: 5 })], 0);
      pool.emit([puff({ life: 5 })], 0);
      run(pool, 0.2);
      expect(pool.count).toBe(2);
    });
  });

  describe("when calm", () => {
    it("swells less than a lively puff", () => {
      const peak = (calm: boolean): number => {
        const pool = new ChunkPool(1, mulberry32(1), "puff", 8, calm);
        pool.emit([puff({ life: 1 })], 0);
        run(pool, 0.5);
        return sizeOf(pool);
      };
      expect(peak(true)).toBeLessThan(peak(false));
    });
  });

  describe("with the same seed", () => {
    it("repeats pixel for pixel", () => {
      const frames = (seed: number): Float32Array => {
        const pool = puffPool(seed);
        pool.emit([puff({ vx: 1 }), puff({ x: 2 })], 0);
        run(pool, 0.3);
        return Float32Array.from(pool.mesh.instanceMatrix.array.slice(0, 32));
      };
      expect(frames(7)).toEqual(frames(7));
      expect(frames(7)).not.toEqual(frames(8));
    });
  });

  describe("with puffs near the camera", () => {
    it("shrinks to nothing", () => {
      const pool = puffPool();
      pool.emit([puff({ x: 0, y: 0, z: 1 })], 0);
      pool.fadeNearEye(new Vector3(0, 1.2, 0));
      pool.update(STEP);
      expect(sizeOf(pool)).toBe(0);
    });

    it("keeps full size when far away", () => {
      const pool = puffPool();
      pool.emit([puff()], 0);
      pool.fadeNearEye(new Vector3(0, 1, 30));
      pool.update(STEP);
      expect(sizeOf(pool)).toBeGreaterThan(0);
    });
  });
});

describe("ChunkPool screen coverage", () => {
  const view = { tanHalfFov: Math.tan((50 * Math.PI) / 360), aspect: 1.6 };
  const crowd = (count: number, view?: { tanHalfFov: number; aspect: number }): number => {
    const pool = puffPool(1, 400);
    pool.emit(
      Array.from({ length: count }, (_, i) => puff({ x: i * 0.01, y: 0, z: 1, size: 1.2 })),
      0,
    );
    pool.fadeNearEye(new Vector3(0, 7, 0), view);
    run(pool, STEP * 3);
    return sizeOf(pool);
  };

  describe("with few clumps in view", () => {
    it("leaves them at full size", () => {
      expect(crowd(1, view)).toBeCloseTo(crowd(1));
    });
  });

  describe("with clumps that fill the screen", () => {
    it("scales them down", () => {
      expect(crowd(400, view)).toBeLessThan(crowd(400) * 0.8);
    });
  });

  describe("with a crowd far from the eye", () => {
    it("leaves it alone, as it covers little", () => {
      const farCrowd = (withView: boolean): number => {
        const pool = puffPool(1, 400);
        pool.emit(
          Array.from({ length: 400 }, (_, i) => puff({ x: i * 0.01, y: 0, z: 1, size: 1.2 })),
          0,
        );
        pool.fadeNearEye(new Vector3(0, 60, 0), withView ? view : undefined);
        run(pool, STEP * 3);
        return sizeOf(pool);
      };
      expect(farCrowd(true)).toBeCloseTo(farCrowd(false));
    });
  });

  describe("when the pool refills after a crowd", () => {
    const refilled = (withView: boolean): number => {
      const pool = puffPool(1, 400);
      pool.fadeNearEye(new Vector3(0, 7, 0), withView ? view : undefined);
      const crowdOf = (life: number) =>
        Array.from({ length: 400 }, (_, i) => puff({ x: i * 0.01, y: 0, z: 1, size: 1.2, life }));
      pool.emit(crowdOf(0.05), 0);
      run(pool, STEP * 6);
      pool.update(STEP);
      pool.emit([puff({ x: 0, y: 0, z: 1, size: 1.2 })], 0);
      run(pool, STEP * 3);
      return sizeOf(pool);
    };

    it("starts at full size", () => {
      expect(refilled(true)).toBeCloseTo(refilled(false));
    });
  });
});

describe("puffScale", () => {
  it("swells to a peak, then to zero", () => {
    expect(puffScale(0.5)).toBeGreaterThan(puffScale(0));
    expect(puffScale(0.5)).toBeGreaterThan(puffScale(0.9));
    expect(puffScale(1)).toBe(0);
    expect(puffScale(1.5)).toBe(0);
  });

  it("starts larger and swells less when calm", () => {
    expect(puffScale(0, true)).toBeGreaterThan(puffScale(0));
    expect(puffScale(0.5, true)).toBeLessThan(puffScale(0.5));
  });
});

describe("cameraFade", () => {
  it("fades in with distance", () => {
    expect(cameraFade(0)).toBe(0);
    expect(cameraFade(2.75)).toBeGreaterThan(0);
    expect(cameraFade(2.75)).toBeLessThan(1);
    expect(cameraFade(10)).toBe(1);
  });
});

describe("selfLitFragment", () => {
  it("lifts the lit colour before the output", () => {
    const patched = selfLitFragment(ShaderLib.lambert.fragmentShader);
    expect(patched.indexOf("outgoingLight = mix(")).toBeGreaterThan(-1);
    expect(patched.indexOf("outgoingLight = mix(")).toBeLessThan(
      patched.indexOf("#include <opaque_fragment>"),
    );
  });

  it("refuses a shader that lost its anchor", () => {
    expect(() => selfLitFragment("void main() {}")).toThrow(/no longer matches/);
  });
});

describe("ChunkPool puff mesh", () => {
  const trianglesOf = (lean?: boolean): number => {
    const { geometry } = new ChunkPool(1, mulberry32(1), "puff", 8, false, lean).mesh;
    return (geometry.index ?? geometry.getAttribute("position")).count / 3;
  };

  it("has 80 faces by default", () => {
    expect(trianglesOf()).toBe(80);
  });

  it("has 32 faces when lean", () => {
    expect(trianglesOf(true)).toBe(32);
  });
});
