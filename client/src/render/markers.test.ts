import {
  BoxGeometry,
  BufferAttribute,
  GreaterDepth,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Sprite,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Vector2,
} from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GROUND_LAYERS } from "./groundOcclusion.ts";
import { SKY_RENDER_ORDER } from "./stage.ts";
import {
  ChaosOrbBeacon,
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

function arrowGroup(arrow: GuideArrow) {
  return arrow.root.children[0]!.children[0]!;
}

function rimMesh(arrow: GuideArrow): Mesh<BufferGeometry, MeshStandardMaterial> {
  return arrowGroup(arrow).children[0] as Mesh<BufferGeometry, MeshStandardMaterial>;
}

function arrowMesh(arrow: GuideArrow): Mesh<BufferGeometry, MeshStandardMaterial> {
  return arrowGroup(arrow).children[1] as Mesh<BufferGeometry, MeshStandardMaterial>;
}

function xrayMesh(arrow: GuideArrow): Mesh<BufferGeometry, MeshBasicMaterial> {
  return arrowGroup(arrow).children[2] as Mesh<BufferGeometry, MeshBasicMaterial>;
}

describe("GuideArrow", () => {
  it("defaults to green with a dark rim and switches to cab yellow in colorblind mode", () => {
    const arrow = new GuideArrow(true);
    const rim = rimMesh(arrow);
    const body = arrowMesh(arrow);
    const xray = xrayMesh(arrow);
    expect(`#${body.material.color.getHexString()}`).toBe("#3be37a");
    expect(`#${body.material.emissive.getHexString()}`).toBe("#13a64a");
    expect(`#${rim.material.color.getHexString()}`).toBe("#1b1b1f");
    expect(`#${xray.material.color.getHexString()}`).toBe("#3be37a");
    expect(body.renderOrder).toBeGreaterThan(GROUND_LAYERS.route);
    expect(rim.renderOrder).toBeGreaterThan(GROUND_LAYERS.route);
    expect(xray.material.depthFunc).toBe(GreaterDepth);
    expect(xray.renderOrder).toBeGreaterThan(body.renderOrder);

    arrow.setColorblind(true);
    expect(`#${body.material.color.getHexString()}`).toBe("#ffc21a");
    expect(`#${body.material.emissive.getHexString()}`).toBe("#e39a00");
    expect(`#${xray.material.color.getHexString()}`).toBe("#ffc21a");

    arrow.setColorblind(false);
    expect(`#${body.material.color.getHexString()}`).toBe("#3be37a");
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
    it("sits at ground level under the cab and aligns along the target yaw", () => {
      const arrow = new GuideArrow(true);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, chase);
      const at = arrow.root.position;
      expect([at.x, at.z]).toEqual([cab.x, -cab.y]);
      expect(at.y).toBeCloseTo(cab.z + 0.34, 4);
      expect(arrow.root.rotation.y).toBeCloseTo(HEADING, 6);
      expect(arrow.root.scale.x).toBe(1);
      expect(xrayMesh(arrow).visible).toBe(true);
    });

    it("lifts and pitches upward along an uphill slope", () => {
      const arrow = new GuideArrow(true);
      const flat = new GuideArrow(true);
      flat.update(cab.x, cab.y, cab.z, 0, 0, 0, chase, undefined, false, {
        groundAt: () => cab.z,
      });
      arrow.update(cab.x, cab.y, cab.z, 0, 0, 0, chase, undefined, false, {
        groundAt: (gx) => cab.z + Math.max(0, gx - cab.x) * 0.2,
      });
      const forwardDir = new Vector3(1, 0, 0).applyEuler(arrow.root.rotation);
      expect(forwardDir.y).toBeGreaterThan(0.15);
      const midWorld = new Vector3(3.55, 0, 0).applyMatrix4(
        (arrow.root.updateMatrixWorld(true), arrow.root.matrixWorld),
      );
      const flatMid = new Vector3(3.55, 0, 0).applyMatrix4(
        (flat.root.updateMatrixWorld(true), flat.root.matrixWorld),
      );
      expect(midWorld.y).toBeGreaterThan(flatMid.y + 0.5);
    });

    it("expands the orbit radius for the Juggernaut bus without floating into the sky", () => {
      const arrow = new GuideArrow(true);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, chase, undefined, false, {
        busLift: 1,
      });
      expect(arrow.root.position.y).toBeCloseTo(cab.z + 0.34, 4);
      expect(arrowGroup(arrow).position.x).toBeCloseTo(3.55 + 2.4, 4);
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

    it("sits a little below the eye and scales down", () => {
      const arrow = new GuideArrow(true);
      arrow.update(cab.x, cab.y, cab.z, HEADING + 0.5, 0, 0, eye, HEADING);
      const drop = eye.y - arrow.root.position.y;
      expect(drop).toBeGreaterThan(0.3);
      expect(drop).toBeLessThan(1.5);
      expect(arrow.root.scale.x).toBeCloseTo(0.42, 4);
      expect(xrayMesh(arrow).visible).toBe(false);
    });
  });

  describe("when the camera is close", () => {
    it("fades the arrow out", () => {
      const arrow = new GuideArrow(true);
      const near = new Vector3(
        cab.x + Math.cos(HEADING) * 3.55,
        cab.z + 0.5,
        -cab.y - Math.sin(HEADING) * 3.55,
      );
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, near);
      expect(arrow.root.visible).toBe(false);
    });
  });

  describe("when the camera is far", () => {
    it("shows the arrow fully", () => {
      const arrow = new GuideArrow(true);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, chase);
      expect(arrow.root.visible).toBe(true);
      expect(arrowMesh(arrow).material.opacity).toBe(1);
    });
  });

  describe("when the camera is part way in", () => {
    it("shows it see-through", () => {
      const arrow = new GuideArrow(true);
      const mid = new Vector3(
        cab.x + Math.cos(HEADING) * 3.55,
        cab.z + 3.34,
        -cab.y - Math.sin(HEADING) * 3.55,
      );
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, mid);
      const opacity = arrowMesh(arrow).material.opacity;
      expect(opacity).toBeGreaterThan(0);
      expect(opacity).toBeLessThan(1);
    });
  });

  describe("with reduced motion", () => {
    it("keeps a steady scale across time", () => {
      const arrow = new GuideArrow(true);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0.3, 0, chase);
      const movingScale = arrowGroup(arrow).scale.x;
      expect(movingScale).not.toBeCloseTo(0.55, 4);

      arrow.setReducedMotion(true);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0.3, 0, chase);
      expect(arrowGroup(arrow).scale.x).toBeCloseTo(0.55, 6);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0.9, 0, chase);
      expect(arrowGroup(arrow).scale.x).toBeCloseTo(0.55, 6);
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

  it("defaults to lime green and swaps to cyan in colorblind mode", () => {
    const ring = new PickupRing();
    const glow = ring.root.children[0] as Mesh;
    expect(glow.geometry.getAttribute("color").getY(0)).toBeGreaterThan(
      glow.geometry.getAttribute("color").getZ(0),
    );
    ring.setColorblind(true);
    expect(glow.geometry.getAttribute("color").getZ(0)).toBeGreaterThan(
      glow.geometry.getAttribute("color").getX(0),
    );
    ring.setColorblind(false);
    expect(glow.geometry.getAttribute("color").getY(0)).toBeGreaterThan(
      glow.geometry.getAttribute("color").getZ(0),
    );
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

  describe("with colorblind mode", () => {
    it("defaults dropoff beacon to green and switches to yellow when colorblind is enabled", () => {
      const beacon = new DestinationBeacon(RADIUS);
      beacon.show(0, 0, 0, { kicker: "DROP-OFF", title: "BIG BEN" });
      const column = beacon.root.children[0] as Mesh;
      const glow = beacon.root.children[1] as Mesh;
      const columnColor = column.geometry.getAttribute("color");
      expect(columnColor.getX(0)).toBeCloseTo(0.2);
      expect(columnColor.getY(0)).toBeCloseTo(1);
      expect(columnColor.getZ(0)).toBeCloseTo(0.42);
      expect(glow.geometry.getAttribute("color").getY(0)).toBeGreaterThan(
        glow.geometry.getAttribute("color").getX(0),
      );

      beacon.setColorblind(true);
      const yellowCol = column.geometry.getAttribute("color");
      expect(yellowCol.getX(0)).toBeCloseTo(1);
      expect(yellowCol.getY(0)).toBeCloseTo(0.76);
      expect(yellowCol.getZ(0)).toBeCloseTo(0.1);
      expect(glow.geometry.getAttribute("color").getX(0)).toBeGreaterThan(
        glow.geometry.getAttribute("color").getY(0),
      );

      beacon.setColorblind(false);
      expect(column.geometry.getAttribute("color").getY(0)).toBeCloseTo(1);
    });

    it("keeps event beacons gold regardless of colorblind mode", () => {
      const eventBeacon = new DestinationBeacon(RADIUS, undefined, "event", false);
      const column = eventBeacon.root.children[0] as Mesh;
      expect(column.geometry.getAttribute("color").getX(0)).toBeCloseTo(1);
      eventBeacon.setColorblind(true);
      eventBeacon.setColorblind(false);
      expect(column.geometry.getAttribute("color").getX(0)).toBeCloseTo(1);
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

  describe("when rendered over the sky", () => {
    it("draws after the sky sphere without testing or writing depth", () => {
      const beacon = new DestinationBeacon(14);
      beacon.show(0, 0, 0, { kicker: "", title: "" });
      const label = beacon.root.children.find((child) => child instanceof Sprite) as Sprite;
      expect(label.material.depthTest).toBe(false);
      expect(label.material.depthWrite).toBe(false);
      expect(label.renderOrder).toBeGreaterThan(SKY_RENDER_ORDER);
    });
  });
});

function fakeOrbScene(): Group {
  const scene = new Group();

  const makeOrbRoot = (name: string, glowMat: boolean) => {
    const root = new Group();
    root.name = name;
    const bodyGeo = new BoxGeometry(1, 1, 1);
    bodyGeo.setAttribute(
      "_ao",
      new BufferAttribute(new Float32Array(bodyGeo.attributes.position!.count).fill(0.8), 1),
    );
    const bodyMat = new MeshStandardMaterial({
      name: glowMat ? "glow_core" : "body_paint",
      color: "#ff5500",
    });
    const body = new Mesh(bodyGeo, bodyMat);

    const haloGeo = new TorusGeometry(1.2, 0.08, 6, 12);
    const halo = new Mesh(
      haloGeo,
      new MeshStandardMaterial({ name: "halo_mat", color: "#ffffff" }),
    );
    halo.name = name === "orb_pinballBomb" ? "halo" : "halo.001";
    halo.rotation.x = 0.4;
    root.add(body, halo);
    return root;
  };

  scene.add(makeOrbRoot("orb_pinballBomb", false), makeOrbRoot("orb_earthquake", true));
  return scene;
}

describe("ChaosOrbBeacon", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("uses the fallback octahedron until GLB orb models are attached", () => {
    const beacon = new ChaosOrbBeacon();
    beacon.show(
      10,
      20,
      5,
      "#ef4444",
      false,
      { kicker: "ORB", title: "TEST" },
      {
        kind: "pinballBomb",
      },
    );

    const holder = beacon.root.children[2] as Group;
    const fallback = holder.children[0] as Mesh<BufferGeometry, MeshStandardMaterial>;
    expect(fallback.visible).toBe(true);
    expect(fallback.material.opacity).toBeCloseTo(0.45);
    beacon.dispose();
  });

  it("mounts 3D orb models, converts glow materials, animates halos, and lifts airborne ring", () => {
    const beacon = new ChaosOrbBeacon();
    const scene = fakeOrbScene();
    beacon.setModels(scene);

    beacon.show(
      10,
      20,
      31.2,
      "#fbbf24",
      true,
      { kicker: "QUAKE", title: "GRAB IT!" },
      {
        kind: "earthquake",
        airborne: true,
      },
    );

    const glowRing = beacon.root.children[1] as Mesh;
    const holder = beacon.root.children[2] as Group;
    const fallback = holder.children[0] as Mesh;
    const pinball = holder.getObjectByName("orb_pinballBomb")!;
    const quake = holder.getObjectByName("orb_earthquake")!;
    const quakeMesh = quake.children[0] as Mesh;
    const quakeHalo = quake.getObjectByName("halo.001")!;

    expect(glowRing.position.y).toBeGreaterThan(0);
    expect(fallback.visible).toBe(false);
    expect(pinball.visible).toBe(false);
    expect(quake.visible).toBe(true);
    expect(quakeMesh.geometry.getAttribute("ao")).toBeDefined();
    expect(quakeMesh.material).toBeInstanceOf(MeshBasicMaterial);
    expect((quakeMesh.material as MeshBasicMaterial).opacity).toBe(1);

    // Telegraph phase turns orb translucent and grounded clears glow lift
    beacon.show(
      0,
      0,
      0,
      "#ef4444",
      false,
      { kicker: "SOON", title: "PLAZA" },
      {
        kind: "earthquake",
        airborne: false,
      },
    );
    expect(glowRing.position.y).toBe(0);
    expect((quakeMesh.material as MeshBasicMaterial).opacity).toBeLessThan(0.5);

    const beforeSpin = quakeHalo.quaternion.clone();
    beacon.animate(1.25, new Vector3(0, 10, 0));
    expect(quakeHalo.quaternion.equals(beforeSpin)).toBe(false);

    beacon.dispose();
  });
});
