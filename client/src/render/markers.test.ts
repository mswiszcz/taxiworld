import {
  PerspectiveCamera,
  Sprite,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Mesh,
  type MeshBasicMaterial,
  type MeshStandardMaterial,
  type Vector2,
} from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GROUND_LAYERS } from "./groundOcclusion.ts";
import {
  DestinationBeacon,
  GuideArrow,
  PickupRing,
  labelPlacement,
  type LabelView,
} from "./markers.ts";

const HEADING = 0.7;
const cab = { x: 10, y: 20, z: 2 };
const eye = new Vector3(11, 3.6, -20.5);
const chase = new Vector3(cab.x - 9, cab.z + 3.2, -cab.y);

function placed(mountHeading?: number): Vector3 {
  const arrow = new GuideArrow(true);
  arrow.update(cab.x, cab.y, cab.z, HEADING + 0.5, 0, 0, eye, mountHeading);
  return arrow.root.position.clone();
}

describe("GuideArrow", () => {
  it("is cab yellow", () => {
    const arrow = new GuideArrow(true);
    const colours: string[] = [];
    arrow.root.traverse((node) => {
      const mesh = node as Mesh;
      const material = mesh.material as MeshStandardMaterial | undefined;
      if (material?.color) colours.push(`#${material.color.getHexString()}`);
    });
    expect(colours).toContain("#ffc21a");
    expect(colours).not.toContain("#3be37a");
  });

  describe("when the player hides it", () => {
    it("stays hidden with a target", () => {
      const arrow = new GuideArrow();
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, chase);
      expect(arrow.root.visible).toBe(false);
    });

    it("hides once switched off", () => {
      const arrow = new GuideArrow(true);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, chase);
      arrow.shown = false;
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0.1, 0.1, chase);
      expect(arrow.root.visible).toBe(false);
    });
  });

  describe("with a chase view", () => {
    it("floats above the cab", () => {
      const at = placed();
      expect([at.x, at.z]).toEqual([cab.x, -cab.y]);
      expect(at.y).toBeGreaterThan(cab.z + 2);
    });
  });

  describe("with a mounted view", () => {
    it("sits ahead of the eye", () => {
      const offset = placed(HEADING).sub(eye);
      const forward = new Vector3(Math.cos(HEADING), 0, -Math.sin(HEADING));
      const along = offset.dot(forward);
      expect(along).toBeGreaterThan(4);
      expect(along).toBeLessThan(10);
      expect(offset.clone().addScaledVector(forward, -along).setY(0).length()).toBeLessThan(1e-9);
    });

    it("sits a little below the eye", () => {
      const drop = eye.y - placed(HEADING).y;
      expect(drop).toBeGreaterThan(0.3);
      expect(drop).toBeLessThan(1.5);
    });
  });

  describe("when the camera is close", () => {
    it("fades the arrow out", () => {
      const arrow = new GuideArrow(true);
      const near = new Vector3(cab.x, cab.z + 3.5, -cab.y + 1);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, near);
      expect(arrow.root.visible).toBe(false);
    });
  });

  describe("when the camera is far", () => {
    it("shows the arrow fully", () => {
      const arrow = new GuideArrow(true);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, chase);
      expect(arrow.root.visible).toBe(true);
    });
  });

  describe("when the camera is part way in", () => {
    it("shows it see-through", () => {
      const arrow = new GuideArrow(true);
      const mid = new Vector3(cab.x, cab.z + 3.1, -cab.y + 3);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, mid);
      const body = arrow.root.children[0]!.children[1] as Mesh<
        BufferGeometry,
        MeshStandardMaterial
      >;
      expect(body.material.opacity).toBeGreaterThan(0);
      expect(body.material.opacity).toBeLessThan(1);
    });
  });
});

const EYE = 3.5;
const DESKTOP: LabelView = { viewportHeight: 720, fov: 52, far: 1000 };
const PHONE: LabelView = { ...DESKTOP, viewportHeight: 390 };

const degrees = (radians: number) => (radians * 180) / Math.PI;
const place = (distance: number, view = DESKTOP) =>
  labelPlacement([0, EYE, 0], [0, 0, -distance], view);
const sight = (distance: number, view = DESKTOP) => {
  const { offset } = place(distance, view);
  return Math.atan2(offset[1] - EYE, distance - offset[2]);
};
const halfPlate = (view: LabelView) => Math.atan(place(60, view).scale[1] / 2);
const topEdge = (distance: number, view = DESKTOP) =>
  degrees(sight(distance, view) + halfPlate(view));
const share = (view: LabelView) =>
  place(60, view).scale[1] / (2 * Math.tan((view.fov * Math.PI) / 360));

describe("labelPlacement", () => {
  describe("with the label height", () => {
    it.each([
      ["far", 900],
      ["mid", 60],
      ["near", 15],
    ])("keeps the top 4.5° up when %s", (_, distance) => {
      expect(topEdge(distance)).toBeCloseTo(4.5, 6);
    });

    it("sits at eye height at the beacon", () => {
      expect(place(0).offset).toEqual([0, EYE, 0]);
    });

    it("drops lower as the cab nears", () => {
      expect(place(15).offset[1]).toBeLessThan(place(60).offset[1]);
    });

    it("sits lower on a phone", () => {
      expect(sight(60, PHONE)).toBeLessThan(sight(60, DESKTOP));
      expect(topEdge(60, PHONE)).toBeCloseTo(4.5, 6);
    });

    describe("when the eye is below the beacon", () => {
      it("stays 3 m above the ground", () => {
        expect(labelPlacement([0, -40, 0], [0, 0, -10], DESKTOP).offset[1]).toBe(3);
      });
    });
  });

  describe("when the label is past the far plane", () => {
    const anchor: [number, number, number] = [0, 0, -1400];
    const { offset } = labelPlacement([0, EYE, 0], anchor, DESKTOP);
    const point = offset.map((value, index) => value + anchor[index]!);

    it("pulls it in to 80% of the far plane", () => {
      expect(Math.hypot(point[0]!, point[1]! - EYE, point[2]!)).toBeCloseTo(800, 6);
    });

    it("keeps it on the same sight line", () => {
      expect(Math.atan2(point[1]! - EYE, -point[2]!)).toBeCloseTo(sight(900), 6);
    });
  });

  describe("with the plate size", () => {
    it("fills 6.5% of a desktop screen", () => {
      expect(share(DESKTOP)).toBeCloseTo(0.065, 6);
    });

    it("keeps 46 px on a phone", () => {
      expect(share(PHONE) * 390).toBeCloseTo(46, 6);
    });

    it("keeps the plate aspect", () => {
      const [width, height] = place(60, PHONE).scale;
      expect(width / height).toBeCloseTo(512 / 160, 6);
    });

    it("keeps the screen share as fov narrows", () => {
      expect(share({ ...DESKTOP, fov: 38 })).toBeCloseTo(share(DESKTOP), 6);
    });

    describe("with a zero-height viewport", () => {
      it("stays finite", () => {
        expect(Number.isFinite(share({ ...DESKTOP, viewportHeight: 0 }))).toBe(true);
      });
    });
  });
});

describe("PickupRing without bloom", () => {
  it("glows weaker than with bloom", () => {
    const strength = (bloom: boolean) =>
      (
        (new PickupRing(6, { vfx: 1, reducedMotion: false, bloom }).root.children[0] as Mesh)
          .material as MeshBasicMaterial
      ).color.g;
    expect(strength(false)).toBeLessThan(strength(true));
  });
});

describe("PickupRing", () => {
  it("draws its glow in one pass", () => {
    const glow = new PickupRing().root.children[0] as Mesh;
    expect((glow.material as MeshStandardMaterial).forceSinglePass).toBe(true);
  });
});

describe("DestinationBeacon column", () => {
  const RADIUS = 14;
  const label = { kicker: "", title: "" };

  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());

  function columnSeenFrom(distance: number): Mesh {
    const beacon = new DestinationBeacon(RADIUS);
    beacon.show(0, 0, 0, label);
    beacon.animate(0, new Vector3(distance, 1.5, 0));
    return beacon.root.children[0] as Mesh;
  }

  describe("when drawn with the route ribbon", () => {
    it("draws after it", () => {
      expect(columnSeenFrom(175).renderOrder).toBeGreaterThan(GROUND_LAYERS.route);
    });
  });

  describe("when the eye is inside the zone", () => {
    it("is not submitted", () => {
      expect(columnSeenFrom(RADIUS / 2).visible).toBe(false);
    });
  });

  describe("when the eye is far away", () => {
    it("shows at full strength", () => {
      const column = columnSeenFrom(175);
      expect(column.visible).toBe(true);
      expect((column.material as MeshBasicMaterial).opacity).toBe(1);
    });
  });

  describe("when the eye is in the fade band", () => {
    it("shows partly", () => {
      const column = columnSeenFrom(RADIUS * 1.4);
      expect(column.visible).toBe(true);
      expect((column.material as MeshBasicMaterial).opacity).toBeGreaterThan(0);
      expect((column.material as MeshBasicMaterial).opacity).toBeLessThan(1);
    });
  });
});

describe("DestinationBeacon label", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());

  describe("when the target is 60° off to one side", () => {
    it("keeps the label at its world offset", () => {
      const beacon = new DestinationBeacon(14);
      beacon.show(0, 0, 0, { kicker: "", title: "" });
      const label = beacon.root.children.find((child) => child instanceof Sprite) as Sprite;
      const camera = new PerspectiveCamera(52, 16 / 9, 0.1, 1000);
      camera.position.set(0, 3.5, 20);
      camera.rotation.y = Math.PI / 3;
      camera.updateMatrixWorld(true);
      const view = { viewportHeight: 720, fov: 52, far: 1000 };
      const { offset } = labelPlacement([0, 3.5, 20], [0, 0, 0], view);
      const renderer = { getSize: (target: Vector2) => target.set(800, 720) };
      const beforeRender = label.onBeforeRender as unknown as (
        renderer: unknown,
        scene: unknown,
        camera: Camera,
      ) => void;
      beforeRender(renderer, undefined, camera);
      expect(label.position.toArray()).toEqual(offset);
    });
  });
});
