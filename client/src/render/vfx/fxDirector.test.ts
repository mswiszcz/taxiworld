import { BoxGeometry, Mesh, MeshBasicMaterial } from "three";
import { describe, expect, it } from "vitest";
import { FxDirector } from "./fxDirector.ts";

const BOX_TRIANGLES = 12;
const box = (): Mesh => new Mesh(new BoxGeometry(), new MeshBasicMaterial());

describe("FxDirector", () => {
  describe("with room for every effect", () => {
    it("leaves every gate open", () => {
      const director = new FxDirector({ calls: 5, triangles: 1000 }, false);
      const drift = director.claim("drift", box()).gate;
      const ambient = director.claim("ambient", box()).gate;
      director.resolve();
      expect([drift.visible, ambient.visible]).toEqual([true, true]);
    });
  });

  describe("with one call short", () => {
    it("closes the gate of the lower priority", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      const ambient = director.claim("ambient", box()).gate;
      const boost = director.claim("boost", box()).gate;
      director.resolve();
      expect(boost.visible).toBe(true);
      expect(ambient.visible).toBe(false);
    });

    it("leaves the effect's own flag alone", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      const mesh = box();
      director.claim("ambient", box());
      director.claim("ambient", mesh);
      director.resolve();
      expect(mesh.visible).toBe(true);
    });

    it("opens the gate again once calls free up", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      const boostMesh = box();
      director.claim("boost", boostMesh);
      const ambient = director.claim("ambient", box()).gate;
      director.resolve();
      boostMesh.visible = false;
      director.resolve();
      expect(ambient.visible).toBe(true);
    });
  });

  describe("with triangles short", () => {
    it("closes a gate whose mesh cannot shrink", () => {
      const director = new FxDirector({ calls: 5, triangles: BOX_TRIANGLES + 5 }, false);
      director.claim("boost", box());
      const drift = director.claim("drift", box()).gate;
      director.resolve();
      expect(drift.visible).toBe(false);
    });
  });

  describe("with an effect that is idle", () => {
    it("spends nothing", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      const idle = box();
      idle.visible = false;
      director.claim("delivery", idle);
      const ambient = director.claim("ambient", box()).gate;
      director.resolve();
      expect(ambient.visible).toBe(true);
    });
  });

  describe("with a watched object", () => {
    it("spends its calls but is never closed", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      const watched = box();
      director.watch("ambient", watched);
      const delivery = director.claim("delivery", box()).gate;
      director.resolve();
      expect(watched.visible).toBe(true);
      expect(delivery.visible).toBe(true);
    });

    it("takes room from the lower priorities", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      director.watch("pickup", box());
      const drift = director.claim("drift", box()).gate;
      director.resolve();
      expect(drift.visible).toBe(false);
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

  describe("with a gameplay object", () => {
    it("never closes it, however short the budget", () => {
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
      const boost = director.claim("boost", box()).gate;
      director.resolve();
      expect(boost.visible).toBe(true);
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

  describe("with a claim that finishes what it has live", () => {
    const setup = () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 }, false);
      director.claim("boost", box());
      const mesh = box();
      const claim = director.claim("drift", mesh, "smoke", { finish: true });
      director.resolve();
      return { mesh, claim, director };
    };

    it("refuses it, so it may not start anything new", () => {
      const { claim } = setup();
      expect(claim.grant.shown).toBe(false);
    });

    it("keeps the gate open while it is live", () => {
      expect(setup().claim.gate.visible).toBe(true);
    });

    it("is granted again once nothing is live", () => {
      const { mesh, claim, director } = setup();
      mesh.visible = false;
      director.resolve();
      expect(claim.grant.shown).toBe(true);
    });
  });
});
