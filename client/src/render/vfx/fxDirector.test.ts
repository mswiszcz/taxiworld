import { BoxGeometry, Mesh, MeshBasicMaterial } from "three";
import { describe, expect, it } from "vitest";
import { FxDirector, HOLD_SECONDS } from "./fxDirector.ts";

const BOX_TRIANGLES = 12;
const STEP = 1 / 60;
const box = (): Mesh => new Mesh(new BoxGeometry(), new MeshBasicMaterial());
const quiet = (): Mesh => Object.assign(box(), { visible: false });

describe("FxDirector", () => {
  describe("with room for every effect", () => {
    it("grants every claim", () => {
      const director = new FxDirector({ calls: 5, triangles: 1000 }, false);
      const claims = [director.claim("drift", box()), director.claim("ambient", box())];
      director.resolve();
      expect(claims.map((claim) => claim.grant.shown)).toEqual([true, true]);
    });

    it("never wraps or hides the object", () => {
      const director = new FxDirector({ calls: 0, triangles: 0 }, false);
      const mesh = box();
      director.claim("ambient", mesh);
      director.resolve();
      expect(mesh.parent).toBeNull();
      expect(mesh.visible).toBe(true);
    });
  });

  describe("with one call short", () => {
    it("refuses the lower priority", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      const ambient = director.claim("ambient", box());
      const boost = director.claim("boost", box());
      director.resolve();
      expect(boost.grant.shown).toBe(true);
      expect(ambient.grant.shown).toBe(false);
    });

    it("asks again once calls free up", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      const boostMesh = box();
      director.claim("boost", boostMesh);
      const ambient = director.claim("ambient", box());
      director.resolve();
      boostMesh.visible = false;
      director.resolve(HOLD_SECONDS * 2);
      expect(ambient.grant.shown).toBe(true);
    });
  });

  describe("with an effect that is idle", () => {
    it("spends nothing", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      director.claim("delivery", quiet());
      const ambient = director.claim("ambient", box());
      director.resolve();
      expect(ambient.grant.shown).toBe(true);
    });

    it("needs as many calls as it used before", () => {
      const director = new FxDirector({ calls: 2, triangles: 1000 }, false);
      const smoke = new Mesh(new BoxGeometry(), [new MeshBasicMaterial(), new MeshBasicMaterial()]);
      director.claim("drift", smoke);
      const claim = director.claim("drift", box());
      director.resolve();
      expect(claim.grant.shown).toBe(false);
      smoke.visible = false;
      director.claim("boost", box());
      director.resolve(HOLD_SECONDS * 2);
      director.resolve(HOLD_SECONDS * 2);
      expect(claim.grant.shown).toBe(true);
    });
  });

  describe("with a watched object", () => {
    it("takes room from the lower priorities", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      director.watch("pickup", box());
      const drift = director.claim("drift", box());
      director.resolve();
      expect(drift.grant.shown).toBe(false);
    });

    it("counts it even when it does not fit", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      const two = new Mesh(new BoxGeometry(), [new MeshBasicMaterial(), new MeshBasicMaterial()]);
      director.watch("pickup", two);
      const lower = director.claim("ambient", box());
      director.resolve();
      expect(lower.grant.shown).toBe(false);
    });
  });

  describe("with a refused effect that is still drawn", () => {
    it("charges its real cost to the ones below", () => {
      const director = new FxDirector({ calls: 2, triangles: 1000 }, false);
      director.claim("boost", box());
      const live = new Mesh(new BoxGeometry(), [new MeshBasicMaterial(), new MeshBasicMaterial()]);
      director.claim("drift", live);
      const ambient = director.claim("ambient", box());
      director.resolve();
      expect(ambient.grant.shown).toBe(false);
    });
  });

  describe("with a growing pool", () => {
    it("grants the room that is left", () => {
      const director = new FxDirector({ calls: 5, triangles: 100 }, false);
      const claim = director.claim("drift", box());
      claim.growth = 500;
      director.resolve();
      expect(claim.grant.triangles).toBe(100);
    });

    it("grants less after a higher priority took some", () => {
      const director = new FxDirector({ calls: 5, triangles: 100 }, false);
      director.claim("boost", box());
      const claim = director.claim("drift", box());
      claim.growth = 500;
      director.resolve();
      expect(claim.grant.triangles).toBe(100 - BOX_TRIANGLES);
    });
  });

  describe("with two claims of one category", () => {
    const setup = (smokeRank: number, sparkRank: number) => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      const sparks = director.claim("drift", quiet(), "sparks", { rank: sparkRank });
      const smoke = director.claim("drift", quiet(), "smoke", { rank: smokeRank });
      director.resolve();
      return { sparks, smoke, director };
    };

    it("serves the lower rank first, not the first registered", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      const sparks = director.claim("drift", box(), "sparks", { rank: 1 });
      const smoke = director.claim("drift", box(), "smoke", { rank: 0 });
      director.resolve();
      expect(smoke.grant.shown).toBe(true);
      expect(sparks.grant.shown).toBe(false);
    });

    it("lists them in rank order", () => {
      const { director } = setup(0, 1);
      expect(director.report().map((entry) => entry.label)).toEqual(["smoke", "sparks"]);
    });
  });

  describe("with a budget that flips every frame", () => {
    const flips = (frames: number): number => {
      const director = new FxDirector({ calls: 2, triangles: 10_000 }, false);
      const watched = box();
      director.watch("pickup", watched);
      director.claim("boost", box());
      const drift = director.claim("drift", box());
      let last = drift.grant.shown;
      let changes = 0;
      for (let frame = 0; frame < frames; frame++) {
        watched.visible = frame % 2 === 0;
        director.resolve(STEP);
        if (drift.grant.shown !== last) changes++;
        last = drift.grant.shown;
      }
      return changes;
    };

    it("does not flip the claim within the hold", () => {
      expect(flips(Math.floor(HOLD_SECONDS / STEP) - 2)).toBeLessThanOrEqual(1);
    });

    it("flips at most once per hold afterwards", () => {
      const seconds = 3;
      expect(flips(Math.floor(seconds / STEP))).toBeLessThanOrEqual(
        Math.ceil(seconds / HOLD_SECONDS),
      );
    });

    it("does not flip the category either", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      const watched = box();
      director.watch("pickup", watched);
      let changes = 0;
      let last = director.admits("drift");
      for (let frame = 0; frame < 20; frame++) {
        watched.visible = frame % 2 === 0;
        director.resolve(STEP);
        if (director.admits("drift") !== last) changes++;
        last = director.admits("drift");
      }
      expect(changes).toBeLessThanOrEqual(1);
    });
  });

  describe("with a refusal that comes while the effect is live", () => {
    it("is held back until the hold has run out", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      const claim = director.claim("drift", box());
      director.resolve(STEP);
      director.watch("pickup", box());
      director.resolve(STEP);
      expect(claim.grant.shown).toBe(true);
      director.resolve(HOLD_SECONDS);
      expect(claim.grant.shown).toBe(false);
    });
  });

  describe("with emissions that ride another pool", () => {
    it("admits delivery while drift is refused", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      director.claim("boost", box());
      const drift = director.claim("drift", box());
      director.resolve();
      expect(drift.grant.shown).toBe(false);
      expect(director.admits("delivery")).toBe(true);
      expect(director.admits("drift")).toBe(false);
    });

    it("admits pickup ahead of boost and drift", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      director.resolve();
      expect(director.admits("pickup")).toBe(true);
    });

    it("admits ambient last", () => {
      const director = new FxDirector({ calls: 1, triangles: 10_000 }, false);
      director.claim("drift", box());
      director.resolve();
      expect(director.admits("ambient")).toBe(false);
    });
  });

  describe("with a gameplay object", () => {
    it("never touches it, however short the budget", () => {
      const director = new FxDirector({ calls: 0, triangles: 0 }, false);
      const mesh = box();
      director.measure(mesh, "route");
      director.claim("boost", box());
      director.resolve();
      expect(mesh.visible).toBe(true);
      expect(mesh.parent).toBeNull();
    });

    it("takes nothing from the effect budget", () => {
      const director = new FxDirector({ calls: 1, triangles: BOX_TRIANGLES }, false);
      director.measure(box(), "route");
      const boost = director.claim("boost", box());
      director.resolve();
      expect(boost.grant.shown).toBe(true);
    });

    it("is reported apart, with its own cost", () => {
      const director = new FxDirector({ calls: 5, triangles: 1000 }, false);
      director.measure(box(), "route");
      director.claim("boost", box(), "flame");
      director.resolve();
      const report = director.report();
      expect(report.find((entry) => entry.label === "route")).toMatchObject({
        gameplay: true,
        calls: 1,
        triangles: BOX_TRIANGLES,
        shown: true,
      });
      expect(report.find((entry) => entry.label === "flame")?.gameplay).toBe(false);
    });
  });
});
