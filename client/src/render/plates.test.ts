import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { PlateText } from "../game/objective.ts";
import { CAB_CLEARANCE, PLATE_SECONDS, PlateTrack, platePlacement, plateFrame } from "./plates.ts";

const text = (kind: PlateText["kind"]): PlateText => ({
  kind,
  title: kind === "pickup" ? "PICK UP!" : "DROP-OFF!",
  line: "+£10.00",
  note: undefined,
});

const camera = (aspect = 16 / 9) => {
  const view = new PerspectiveCamera(50, aspect, 0.1, 500);
  view.position.set(0, 2, 0);
  view.updateMatrixWorld(true);
  return view;
};

const ndc = (point: Vector3, view: PerspectiveCamera) => point.clone().project(view);

describe("plateFrame", () => {
  const seconds = PLATE_SECONDS.pickup;

  it("grows past full size, then settles", () => {
    const scales = Array.from({ length: 30 }, (_, i) => plateFrame(i * 0.01, seconds, false).scale);
    expect(Math.max(...scales)).toBeGreaterThan(1.05);
    expect(plateFrame(seconds / 2, seconds, false).scale).toBe(1);
  });

  it("starts from nothing", () => {
    expect(plateFrame(0, seconds, false).scale).toBe(0);
  });

  it("shrinks away before it ends", () => {
    const late = plateFrame(seconds - 0.02, seconds, false).scale;
    expect(late).toBeLessThan(0.2);
  });

  it("is gone after its time", () => {
    expect(plateFrame(seconds, seconds, false).alive).toBe(false);
  });

  it("is not alive before it is born", () => {
    expect(plateFrame(-0.1, seconds, false).alive).toBe(false);
  });

  it("bobs while it holds", () => {
    const bobs = [0.5, 0.6, 0.7, 0.8].map((age) => plateFrame(age, seconds, false).bob);
    expect(new Set(bobs).size).toBeGreaterThan(1);
  });

  describe("with reduced motion", () => {
    it("shows at full size at once", () => {
      expect(plateFrame(0, seconds, true)).toMatchObject({ alive: true, scale: 1 });
    });

    it("stays at full size to the last moment", () => {
      expect(plateFrame(seconds - 0.02, seconds, true).scale).toBe(1);
    });

    it("does not bob", () => {
      expect([0.5, 0.6, 0.7].map((age) => plateFrame(age, seconds, true).bob)).toEqual([0, 0, 0]);
    });

    it("disappears after its time", () => {
      expect(plateFrame(seconds, seconds, true).alive).toBe(false);
    });
  });
});

describe("PlateTrack", () => {
  const anchor = { x: 1, y: 2, z: 0 };

  it("holds one plate per raise", () => {
    const track = new PlateTrack();
    track.raise(text("pickup"), anchor, 0);
    expect(track.current(0.5)?.text.kind).toBe("pickup");
  });

  it("shows nothing before a raise", () => {
    expect(new PlateTrack().current(0)).toBeUndefined();
  });

  it("replaces the plate on the next raise", () => {
    const track = new PlateTrack();
    track.raise(text("pickup"), anchor, 0);
    track.raise(text("dropoff"), anchor, 0.5);
    expect(track.current(0.6)?.text.kind).toBe("dropoff");
  });

  it("numbers each raise", () => {
    const track = new PlateTrack();
    track.raise(text("pickup"), anchor, 0);
    const first = track.current(0.1)?.id;
    track.raise(text("pickup"), anchor, 1);
    expect(track.current(1.1)?.id).not.toBe(first);
  });

  it("lets the plate go when its time is up", () => {
    const track = new PlateTrack();
    track.raise(text("dropoff"), anchor, 0);
    expect(track.current(PLATE_SECONDS.dropoff + 0.01)).toBeUndefined();
  });

  it("forgets the plate on clear", () => {
    const track = new PlateTrack();
    track.raise(text("pickup"), anchor, 0);
    track.clear();
    expect(track.current(0.1)).toBeUndefined();
  });
});

describe("platePlacement", () => {
  const marker = (distance: number, side = 0) => ({ x: side, y: distance, z: 0 });

  it("hangs above the marker, clear of the cab", () => {
    const placed = platePlacement(marker(12), camera());
    expect(placed.position.x).toBeCloseTo(0);
    expect(placed.position.z).toBeCloseTo(-12);
    expect(placed.position.y).toBeGreaterThanOrEqual(CAB_CLEARANCE + placed.height / 2 - 1e-6);
  });

  it("follows the marker down a slope", () => {
    const level = platePlacement(marker(12), camera());
    const lower = platePlacement({ ...marker(12), z: -1 }, camera());
    expect(lower.position.y).toBeLessThan(level.position.y);
  });

  it("keeps a marker off to the side in frame", () => {
    const view = camera();
    const placed = platePlacement(marker(10, 40), view);
    expect(Math.abs(ndc(placed.position, view).x)).toBeLessThanOrEqual(0.6);
  });

  it("brings a marker behind the camera into view", () => {
    const view = camera();
    const placed = platePlacement(marker(-8), view);
    const point = ndc(placed.position, view);
    expect(placed.position.clone().applyMatrix4(view.matrixWorldInverse).z).toBeLessThan(0);
    expect(Math.abs(point.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(point.y)).toBeLessThanOrEqual(1);
  });

  it("takes the same share of the screen up close", () => {
    const view = camera();
    const eyeHeight = 2;
    const share = (distance: number) =>
      platePlacement(marker(distance), view).height / Math.hypot(distance, eyeHeight);
    expect(share(6)).toBeCloseTo(share(10));
  });

  it("shrinks for a distant marker", () => {
    const view = camera();
    const close = platePlacement(marker(10), view);
    const far = platePlacement(marker(80), view);
    expect(far.height / Math.hypot(80, 2)).toBeLessThan(close.height / Math.hypot(10, 2));
  });

  it("narrows on a portrait phone view", () => {
    const wide = platePlacement(marker(10), camera(16 / 9));
    const tall = platePlacement(marker(10), camera(9 / 19));
    expect(tall.height).toBeLessThan(wide.height);
  });
});
