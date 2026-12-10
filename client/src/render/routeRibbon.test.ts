import { describe, expect, it } from "vitest";
import { ROUTE_LIFT, ROUTE_WIDTH, RouteRibbon, routeRibbonGeometry } from "./routeRibbon.ts";

const flat = () => 5;

describe("RouteRibbon", () => {
  it("draws the chevrons in cab yellow", () => {
    const ribbon = new RouteRibbon("desktop", flat, false);
    const colour = ribbon.mesh.material.uniforms.color!.value;
    expect(`#${colour.getHexString()}`).toBe("#ffc21a");
    ribbon.dispose();
  });

  it("fades out cleanly at zero opacity and fades back in", () => {
    const ribbon = new RouteRibbon("desktop", flat, false);
    ribbon.setRoute(
      [
        [0, 0],
        [20, 0],
      ],
      0,
    );
    expect(ribbon.mesh.visible).toBe(true);
    expect(ribbon.mesh.material.uniforms.opacity!.value).toBe(1);

    ribbon.update(1, 5, 0.4);
    expect(ribbon.mesh.material.uniforms.opacity!.value).toBeCloseTo(0.4);
    expect(ribbon.mesh.visible).toBe(true);

    ribbon.update(1, 5, 0);
    expect(ribbon.mesh.material.uniforms.opacity!.value).toBe(0);
    expect(ribbon.mesh.visible).toBe(false);

    ribbon.update(1, 5, 0.6);
    expect(ribbon.mesh.material.uniforms.opacity!.value).toBeCloseTo(0.6);
    expect(ribbon.mesh.visible).toBe(true);
    ribbon.dispose();
  });
});

describe("routeRibbonGeometry", () => {
  const geometry = routeRibbonGeometry(
    [
      [0, 0],
      [20, 0],
    ],
    flat,
    5,
    2,
  )!;
  const route = geometry.getAttribute("route");
  const position = geometry.getAttribute("position");

  it("measures distance from the start", () => {
    expect(route.getX(0)).toBe(0);
    expect(route.getX(route.count - 1)).toBeCloseTo(20);
  });

  it("marks both edges", () => {
    expect([route.getY(0), route.getY(1)]).toEqual([1, -1]);
  });

  it("spans the ribbon width", () => {
    expect(Math.abs(position.getZ(0) - position.getZ(1))).toBeCloseTo(ROUTE_WIDTH);
  });

  it("floats just above the ground", () => {
    expect(position.getY(0)).toBeCloseTo(5 + ROUTE_LIFT);
  });

  describe("under a bridge", () => {
    const deck = 12;
    const ground = (x: number, _y: number, fromZ: number) =>
      x > 8 && x < 12 && fromZ >= deck ? deck : 0;
    const under = routeRibbonGeometry(
      [
        [0, 0],
        [20, 0],
      ],
      ground,
      0,
      2,
    )!;

    it("stays on the lower road", () => {
      const heights = Array.from({ length: under.getAttribute("position").count }, (_, i) =>
        under.getAttribute("position").getY(i),
      );
      expect(Math.max(...heights)).toBeCloseTo(ROUTE_LIFT);
    });
  });

  describe("without a usable line", () => {
    it("builds nothing", () => {
      expect(routeRibbonGeometry([[0, 0]], flat, 0, 2)).toBeUndefined();
    });
  });
});
