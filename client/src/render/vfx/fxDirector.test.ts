import { BoxGeometry, Mesh, MeshBasicMaterial } from "three";
import { describe, expect, it } from "vitest";
import { FxDirector } from "./fxDirector.ts";

const BOX_TRIANGLES = 12;
const box = (): Mesh => new Mesh(new BoxGeometry(), new MeshBasicMaterial());

describe("FxDirector", () => {
  describe("with room for every effect", () => {
    it("leaves every gate open", () => {
      const director = new FxDirector({ calls: 5, triangles: 1000 });
      const drift = director.claim("drift", box()).gate;
      const ambient = director.claim("ambient", box()).gate;
      director.resolve();
      expect([drift.visible, ambient.visible]).toEqual([true, true]);
    });
  });

  describe("with one call short", () => {
    it("closes the gate of the lower priority", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 });
      const ambient = director.claim("ambient", box()).gate;
      const boost = director.claim("boost", box()).gate;
      director.resolve();
      expect(boost.visible).toBe(true);
      expect(ambient.visible).toBe(false);
    });

    it("leaves the effect's own flag alone", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 });
      const mesh = box();
      director.claim("ambient", box());
      director.claim("ambient", mesh);
      director.resolve();
      expect(mesh.visible).toBe(true);
    });

    it("opens the gate again once calls free up", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 });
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
      const director = new FxDirector({ calls: 5, triangles: BOX_TRIANGLES + 5 });
      director.claim("boost", box());
      const drift = director.claim("drift", box()).gate;
      director.resolve();
      expect(drift.visible).toBe(false);
    });
  });

  describe("with an effect that is idle", () => {
    it("spends nothing", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 });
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
      const director = new FxDirector({ calls: 1, triangles: 1000 });
      const watched = box();
      director.watch("ambient", watched);
      const delivery = director.claim("delivery", box()).gate;
      director.resolve();
      expect(watched.visible).toBe(true);
      expect(delivery.visible).toBe(true);
    });

    it("takes room from the lower priorities", () => {
      const director = new FxDirector({ calls: 1, triangles: 1000 });
      director.watch("pickup", box());
      const drift = director.claim("drift", box()).gate;
      director.resolve();
      expect(drift.visible).toBe(false);
    });
  });

  describe("with a growing pool", () => {
    it("grants the room that is left", () => {
      const director = new FxDirector({ calls: 5, triangles: 100 });
      const claim = director.claim("drift", box());
      claim.growth = 500;
      director.resolve();
      expect(claim.grant.triangles).toBe(100);
    });

    it("grants less after a higher priority took some", () => {
      const director = new FxDirector({ calls: 5, triangles: 100 });
      director.claim("boost", box());
      const claim = director.claim("drift", box());
      claim.growth = 500;
      director.resolve();
      expect(claim.grant.triangles).toBe(100 - BOX_TRIANGLES);
    });
  });
});
