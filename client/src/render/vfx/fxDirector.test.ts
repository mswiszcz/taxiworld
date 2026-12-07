import { BoxGeometry, InstancedMesh, Mesh, MeshBasicMaterial } from "three";
import { describe, expect, it } from "vitest";
import { FxDirector, HOLD_SECONDS, type FxPool } from "./fxDirector.ts";

const BOX_TRIANGLES = 12;
const STEP = 1 / 60;
const box = (): Mesh => new Mesh(new BoxGeometry(), new MeshBasicMaterial());
const quiet = (): Mesh => Object.assign(box(), { visible: false });
const states = (pools: FxPool[]): string[] => pools.map((pool) => pool.state);

describe("FxDirector", () => {
  describe("with room for every pool", () => {
    it("reserves each one asked", () => {
      const director = new FxDirector({ calls: 5, triangles: 1000 }, false);
      const pools = [director.pool("drift", quiet()), director.pool("ambient", quiet())];
      expect(pools.map((pool) => director.ask(pool))).toEqual([true, true]);
    });

    it("never wraps or hides the object", () => {
      const director = new FxDirector({ calls: 0, triangles: 0 }, false);
      const mesh = box();
      director.ask(director.pool("ambient", mesh));
      director.resolve();
      expect(mesh.parent).toBeNull();
      expect(mesh.visible).toBe(true);
    });
  });

  describe("with a pool's fixed cost", () => {
    it("charges its whole capacity", () => {
      const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 10);
      mesh.count = 0;
      const director = new FxDirector({ calls: 5, triangles: 1000 }, false);
      expect(director.pool("drift", mesh).cost).toEqual({
        calls: 1,
        triangles: 10 * BOX_TRIANGLES,
      });
    });

    it("refuses a pool that cannot fit whole", () => {
      const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 10);
      const director = new FxDirector({ calls: 5, triangles: 9 * BOX_TRIANGLES }, false);
      expect(director.ask(director.pool("drift", mesh))).toBe(false);
    });
  });

  describe("with idle pools and one free call", () => {
    it("reserves only the first to ask", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      const pools = [0, 1, 2].map(() => director.pool("ambient", quiet()));
      expect(pools.map((pool) => director.ask(pool))).toEqual([true, false, false]);
    });

    it("keeps refusing the others while held", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      const meshes = [quiet(), quiet(), quiet()];
      const pools = meshes.map((mesh) => director.pool("ambient", mesh));
      let worst = 0;
      for (let frame = 0; frame < 60; frame++) {
        pools.forEach((pool, i) => {
          if (director.ask(pool)) meshes[i]!.visible = true;
        });
        director.resolve(STEP);
        worst = Math.max(worst, meshes.filter((mesh) => mesh.visible).length);
      }
      expect(worst).toBe(1);
    });
  });

  describe("with a lower pool asking", () => {
    it("refuses it when higher ones hold room", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      director.ask(director.pool("boost", box()));
      expect(director.ask(director.pool("drift", quiet()))).toBe(false);
    });
  });

  describe("with a higher pool asking", () => {
    const crowded = () => {
      const director = new FxDirector({ calls: 2, triangles: 10_000 }, false);
      const smoke = director.pool("drift", box(), "smoke", { rank: 0 });
      const sparks = director.pool("drift", box(), "sparks", { rank: 1 });
      const rings = director.pool("ambient", box(), "rings");
      const flame = director.pool("boost", quiet(), "flame");
      [smoke, rings].forEach((pool) => director.ask(pool));
      return { director, smoke, sparks, rings, flame };
    };

    it("grants it at once", () => {
      const { director, flame } = crowded();
      expect(director.ask(flame)).toBe(true);
    });

    it("revokes the lowest priority first", () => {
      const { director, flame, smoke, rings } = crowded();
      director.ask(flame);
      expect(states([smoke, rings])).toEqual(["reserved", "revoked"]);
    });

    it("then the lowest rank", () => {
      const { director, flame, smoke, sparks, rings } = crowded();
      director.ask(sparks);
      director.ask(flame);
      expect(states([smoke, sparks, rings])).toEqual(["reserved", "revoked", "revoked"]);
    });
  });

  describe("with a higher pool empty in its hold", () => {
    const held = () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      const sparks = director.pool("drift", quiet(), "sparks");
      director.ask(sparks);
      director.resolve(STEP);
      return { director, sparks, debris: director.pool("ambient", quiet(), "debris") };
    };

    it("yields it to a lower asker", () => {
      const { director, sparks, debris } = held();
      expect(director.ask(debris)).toBe(true);
      expect(sparks.state).toBe("idle");
    });

    it("keeps it when asked this frame", () => {
      const { director, sparks, debris } = held();
      director.ask(sparks);
      expect(director.ask(debris)).toBe(false);
    });

    it("revokes the lower one when asked again", () => {
      const { director, sparks, debris } = held();
      director.ask(debris);
      expect(director.ask(sparks)).toBe(true);
      expect(debris.state).toBe("revoked");
    });
  });

  describe("with a higher pool still drawing", () => {
    it("never yields it", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      director.ask(director.pool("drift", box(), "sparks"));
      director.resolve(STEP);
      expect(director.ask(director.pool("ambient", quiet(), "debris"))).toBe(false);
    });
  });

  describe("with a revoked pool", () => {
    const revoked = () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      const mesh = box();
      const drift = director.pool("drift", mesh);
      director.ask(drift);
      director.ask(director.pool("delivery", quiet()));
      return { director, drift, mesh };
    };

    it("refuses it while it still draws", () => {
      const { director, drift } = revoked();
      director.resolve(HOLD_SECONDS * 4);
      expect(director.ask(drift)).toBe(false);
    });

    it("lets a forced emission through", () => {
      const { director, drift } = revoked();
      expect(director.ask(drift, "pickup")).toBe(true);
      expect(drift.state).toBe("revoked");
    });

    it("releases it the frame it is empty", () => {
      const { director, drift, mesh } = revoked();
      mesh.visible = false;
      director.resolve(STEP);
      expect(drift.state).toBe("idle");
    });
  });

  describe("with delivery or pickup", () => {
    it("grants it past the limit", () => {
      const director = new FxDirector({ calls: 0, triangles: 0 }, false);
      expect(director.ask(director.pool("delivery", box()))).toBe(true);
      expect(director.ask(director.pool("pickup", box()))).toBe(true);
    });

    it("is never revoked", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      const pickup = director.pool("pickup", box());
      director.ask(pickup);
      director.ask(director.pool("delivery", box()));
      expect(pickup.state).toBe("reserved");
    });

    it("reserves a pool found drawing unasked", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      const drift = director.pool("drift", box());
      director.ask(drift);
      const particles = director.pool("pickup", box());
      director.resolve(STEP);
      expect(states([particles, drift])).toEqual(["reserved", "revoked"]);
    });
  });

  describe("with a lower pool found drawing unasked", () => {
    it("lets it end without a reservation", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      director.ask(director.pool("boost", box()));
      const ambient = director.pool("ambient", box());
      director.resolve(STEP);
      expect(ambient.state).toBe("revoked");
    });
  });

  describe("with a reservation that goes empty", () => {
    it("keeps it for the hold", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      const drift = director.pool("drift", quiet());
      director.ask(drift);
      director.resolve(HOLD_SECONDS / 2);
      expect(drift.state).toBe("reserved");
      director.resolve(HOLD_SECONDS);
      expect(drift.state).toBe("idle");
    });

    it("keeps it while anything lives", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      const drift = director.pool("drift", box());
      director.ask(drift);
      for (let t = 0; t < HOLD_SECONDS * 4; t += STEP) director.resolve(STEP);
      expect(drift.state).toBe("reserved");
    });
  });

  describe("with a cost that flips every frame", () => {
    it("never flips a reservation in a hold", () => {
      const director = new FxDirector({ calls: 3, triangles: 10_000 }, false);
      const flicker = box();
      const pickup = director.pool("pickup", flicker);
      director.ask(director.pool("boost", box()));
      const drift = director.pool("drift", box());
      director.ask(drift);
      const seen = { pickup: [] as string[], drift: [] as string[] };
      for (let frame = 0; frame < 3 / STEP; frame++) {
        flicker.visible = frame % 2 === 0;
        director.resolve(STEP);
        seen.pickup.push(pickup.state);
        seen.drift.push(drift.state);
      }
      const flips = (trace: string[]) =>
        trace.filter((state, i) => i > 0 && state !== trace[i - 1]);
      expect(flips(seen.pickup)).toHaveLength(0);
      expect(flips(seen.drift)).toHaveLength(0);
    });
  });

  describe("when reset", () => {
    it("releases every reservation", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      const pools = [director.pool("boost", box()), director.pool("drift", box())];
      pools.forEach((pool) => director.ask(pool));
      director.reset();
      expect(states(pools)).toEqual(["idle", "idle"]);
    });
  });

  describe("with a gameplay object", () => {
    it("never touches it", () => {
      const director = new FxDirector({ calls: 0, triangles: 0 }, false);
      const mesh = box();
      director.measure(mesh, "route");
      director.ask(director.pool("boost", box()));
      director.resolve();
      expect(mesh.visible).toBe(true);
      expect(mesh.parent).toBeNull();
    });

    it("takes nothing from the effect budget", () => {
      const director = new FxDirector({ calls: 1, triangles: BOX_TRIANGLES }, false);
      director.measure(box(), "route");
      director.resolve();
      expect(director.ask(director.pool("boost", box()))).toBe(true);
    });

    it("is reported apart, with its own cost", () => {
      const director = new FxDirector({ calls: 5, triangles: 1000 }, false);
      director.measure(box(), "route");
      director.ask(director.pool("boost", box(), "flame"));
      director.resolve();
      const report = director.report();
      expect(report.find((entry) => entry.label === "route")).toMatchObject({
        measured: true,
        calls: 1,
        triangles: BOX_TRIANGLES,
      });
      expect(report.find((entry) => entry.label === "flame")).toMatchObject({
        measured: false,
        state: "reserved",
        fixed: { calls: 1, triangles: BOX_TRIANGLES },
      });
    });
  });
});
