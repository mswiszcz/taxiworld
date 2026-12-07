import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlateText } from "../game/objective.ts";
import {
  CAB_CLEARANCE,
  FONT_WAIT_MS,
  FORCED_LEAVE,
  PLATE_SECONDS,
  PlateTrack,
  Plates,
  fitText,
  plateFrame,
  platePlacement,
  type PlatePlacement,
} from "./plates.ts";

const text = (kind: PlateText["kind"]): PlateText => ({
  kind,
  title: kind === "pickup" ? "PICK UP!" : "DROP-OFF!",
  line: "+£10.00",
  detail: undefined,
  note: undefined,
});

const camera = (aspect = 16 / 9) => {
  const view = new PerspectiveCamera(50, aspect, 0.1, 500);
  view.position.set(0, 2, 0);
  view.updateMatrixWorld(true);
  return view;
};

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
    expect(track.current(0.7)?.text.kind).toBe("dropoff");
  });

  it("numbers each raise", () => {
    const track = new PlateTrack();
    track.raise(text("pickup"), anchor, 0);
    const first = track.current(0.1)?.id;
    track.raise(text("pickup"), anchor, 1);
    expect(track.current(1.2)?.id).not.toBe(first);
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

describe("PlateTrack back to back", () => {
  const anchor = { x: 1, y: 2, z: 0 };

  it("lets the old plate leave first", () => {
    const track = new PlateTrack();
    track.raise(text("dropoff"), anchor, 0);
    track.raise(text("pickup"), anchor, 1);
    expect(track.current(1 + FORCED_LEAVE / 2)?.text.kind).toBe("dropoff");
  });

  it("shrinks the old plate to nothing", () => {
    const track = new PlateTrack();
    track.raise(text("dropoff"), anchor, 0);
    track.raise(text("pickup"), anchor, 1);
    const old = track.current(1 + FORCED_LEAVE / 2)!;
    const start = plateFrame(1 - old.born, old.seconds, false, old.leave).scale;
    const late = plateFrame(
      1 + FORCED_LEAVE - 0.01 - old.born,
      old.seconds,
      false,
      old.leave,
    ).scale;
    expect(start).toBe(1);
    expect(late).toBeLessThan(0.2);
  });

  it("pops the next plate after the old one", () => {
    const track = new PlateTrack();
    track.raise(text("dropoff"), anchor, 0);
    track.raise(text("pickup"), anchor, 1);
    const next = track.current(1 + FORCED_LEAVE + 0.01);
    expect(next?.text.kind).toBe("pickup");
    expect(next?.born).toBeCloseTo(1 + FORCED_LEAVE);
  });

  it("keeps only the newest waiting plate", () => {
    const track = new PlateTrack();
    track.raise(text("dropoff"), anchor, 0);
    track.raise(text("pickup"), anchor, 1);
    track.raise(text("dropoff"), anchor, 1.05);
    expect(track.current(1.3)?.text.kind).toBe("dropoff");
    expect(track.current(1.3)?.born).toBeCloseTo(1 + FORCED_LEAVE);
  });

  it("does not wait for a leaving plate", () => {
    const track = new PlateTrack();
    track.raise(text("pickup"), anchor, 0);
    const end = PLATE_SECONDS.pickup;
    track.raise(text("dropoff"), anchor, end - 0.05);
    expect(track.current(end + 0.01)?.text.kind).toBe("dropoff");
  });

  describe("with reduced motion", () => {
    it("swaps at once", () => {
      const track = new PlateTrack(true);
      track.raise(text("dropoff"), anchor, 0);
      track.raise(text("pickup"), anchor, 1);
      expect(track.current(1.01)?.text.kind).toBe("pickup");
    });
  });
});

describe("fitText", () => {
  const measure = (value: string, size: number) => value.length * size * 0.55;
  const LONGEST = "+£14.50 to Guinness Open Gate Brewery London";

  it("keeps a short line at full size", () => {
    expect(fitText(measure, "+£14.50", 410, 44, 30)).toEqual({ text: "+£14.50", size: 44 });
  });

  it("steps the size down before cutting", () => {
    const fitted = fitText(measure, "+£14.50 to Big Ben", 410, 44, 30);
    expect(fitted.text).toBe("+£14.50 to Big Ben");
    expect(fitted.size).toBeLessThan(44);
    expect(measure(fitted.text, fitted.size)).toBeLessThanOrEqual(410);
  });

  describe("with the longest landmark name in London", () => {
    it("stops at the size floor with an ellipsis", () => {
      const fitted = fitText(measure, LONGEST, 410, 44, 30);
      expect(fitted.size).toBe(30);
      expect(fitted.text.endsWith("…")).toBe(true);
      expect(measure(fitted.text, fitted.size)).toBeLessThanOrEqual(410);
    });

    it("keeps the fare at the front", () => {
      expect(fitText(measure, LONGEST, 410, 44, 30).text.startsWith("+£14.50 to")).toBe(true);
    });
  });

  describe("with an empty note", () => {
    it("stays empty", () => {
      expect(fitText(measure, "", 430, 32, 24)).toEqual({ text: "", size: 32 });
    });
  });

  describe("with a box too narrow for anything", () => {
    it("still returns the ellipsis", () => {
      expect(fitText(measure, "Big Ben", 1, 44, 30)).toEqual({ text: "…", size: 30 });
    });
  });
});

describe("Plates font loading", () => {
  const drawn: string[] = [];
  let resolveFont: (() => void) | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    drawn.length = 0;
    const context = new Proxy(
      { measureText: (value: string) => ({ width: value.length * 8 }) },
      {
        get: (target, key) =>
          key in target
            ? target[key as keyof typeof target]
            : (value?: unknown) => {
                if (key === "fillText" && typeof value === "string") drawn.push(value);
              },
        set: () => true,
      },
    );
    vi.stubGlobal("document", {
      createElement: () => ({ width: 0, height: 0, getContext: () => context }),
      fonts: {
        load: () =>
          new Promise<void>((resolve) => {
            resolveFont = resolve;
          }),
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("gives up waiting for the font", async () => {
    const plates = new Plates(false);
    const ready = plates.prepare();
    await vi.advanceTimersByTimeAsync(FONT_WAIT_MS);
    await expect(ready).resolves.toHaveLength(1);
  });

  it("paints a full warm-up placeholder", async () => {
    const plates = new Plates(false);
    const ready = plates.prepare();
    await vi.advanceTimersByTimeAsync(FONT_WAIT_MS);
    await ready;
    expect(drawn).toContain("PICK UP!");
  });

  it("repaints when the font arrives late", async () => {
    const plates = new Plates(false);
    const ready = plates.prepare();
    await vi.advanceTimersByTimeAsync(FONT_WAIT_MS);
    const [texture] = await ready;
    const version = texture!.version;
    resolveFont?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(texture!.version).toBeGreaterThan(version);
  });

  it("keeps a live plate when the font is late", async () => {
    const plates = new Plates(false);
    const ready = plates.prepare();
    await vi.advanceTimersByTimeAsync(FONT_WAIT_MS);
    await ready;
    const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 500);
    const fare: PlateText = {
      kind: "pickup",
      title: "PICK UP!",
      line: "+£12.40",
      detail: "to Big Ben",
      note: undefined,
    };
    plates.show(fare, { x: 0, y: 10, z: 0 }, 0);
    plates.update(0.1, camera);
    resolveFont?.();
    await vi.advanceTimersByTimeAsync(0);
    plates.update(0.2, camera);
    expect(drawn.slice(drawn.lastIndexOf("PICK UP!"))).toContain("+£12.40 to Big Ben");
  });

  it("does not repaint after dispose", async () => {
    const plates = new Plates(false);
    const ready = plates.prepare();
    await vi.advanceTimersByTimeAsync(FONT_WAIT_MS);
    const [texture] = await ready;
    plates.dispose();
    const version = texture!.version;
    resolveFont?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(texture!.version).toBe(version);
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

  const raised = (placed: PlatePlacement, scene: Vector3) =>
    new Vector3(scene.x, scene.y + CAB_CLEARANCE + placed.height / 2, scene.z);

  describe("with the marker in view", () => {
    it("sits on the raised anchor", () => {
      const placed = platePlacement(marker(12), camera());
      expect(placed.position.distanceTo(raised(placed, new Vector3(0, 0, -12)))).toBeCloseTo(0);
    });
  });

  describe("with the marker far to the side", () => {
    it("sits on the raised anchor", () => {
      const placed = platePlacement(marker(10, 40), camera());
      expect(placed.position.distanceTo(raised(placed, new Vector3(40, 0, -10)))).toBeCloseTo(0);
    });
  });

  describe("with the marker behind the eye", () => {
    it("sits on the raised anchor", () => {
      const placed = platePlacement(marker(-8), camera());
      expect(placed.position.distanceTo(raised(placed, new Vector3(0, 0, 8)))).toBeCloseTo(0);
    });
  });

  describe("when the camera turns", () => {
    it("holds the same spot from any heading", () => {
      const heading = 0.8;
      const turned = camera();
      turned.position.set(12 * Math.sin(heading), 2, -12 + 12 * Math.cos(heading));
      turned.rotation.y = heading;
      turned.updateMatrixWorld(true);
      const anchor = marker(12);
      const spot = platePlacement(anchor, turned).position;
      expect(spot.distanceTo(platePlacement(anchor, camera()).position)).toBeCloseTo(0);
    });
  });

  it("takes the same screen share up close", () => {
    const view = camera();
    const share = (distance: number) => platePlacement(marker(distance), view).height / distance;
    expect(share(6)).toBeCloseTo(share(10));
  });

  it("shrinks for a distant marker", () => {
    const view = camera();
    const close = platePlacement(marker(10), view);
    const far = platePlacement(marker(80), view);
    expect(far.height / 80).toBeLessThan(close.height / 10);
  });

  it("narrows on a portrait phone view", () => {
    const wide = platePlacement(marker(10), camera(16 / 9));
    const tall = platePlacement(marker(10), camera(9 / 19));
    expect(tall.height).toBeLessThan(wide.height);
  });
});
