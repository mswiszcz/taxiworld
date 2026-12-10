import { describe, expect, it } from "vitest";
import { BoxGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial, Object3D } from "three";
import { auditCarScene, auditGenericScene } from "./meshAudit.ts";

function withUv1(geom: BoxGeometry): BoxGeometry {
  const pos = geom.getAttribute("position");
  const uv1 = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv1[i * 2] = (pos.getX(i) + 2) / 4;
    uv1[i * 2 + 1] = (pos.getY(i) + 1) / 2;
  }
  geom.setAttribute("uv1", new BufferAttribute(uv1, 2));
  return geom;
}

function makeCleanCar(): Object3D {
  const scene = new Group();
  const car = new Group();
  car.name = "testcab";
  const body = new Group();
  body.name = "body";

  const paintMesh = new Mesh(
    withUv1(new BoxGeometry(4.0, 1.4, 1.8)),
    new MeshStandardMaterial({ name: "paint_#FFD22E" }),
  );
  paintMesh.name = "body";
  paintMesh.position.set(0, 0.9, 0);
  body.add(paintMesh);

  const interiorMesh = new Mesh(
    new BoxGeometry(1.8, 0.8, 1.2),
    new MeshStandardMaterial({ name: "interior" }),
  );
  interiorMesh.name = "body_interior";
  interiorMesh.position.set(0, 0.9, 0);
  body.add(interiorMesh);

  const trimMesh = new Mesh(
    new BoxGeometry(1.0, 0.3, 1.6),
    new MeshStandardMaterial({ name: "trim" }),
  );
  trimMesh.name = "body_trim";
  trimMesh.position.set(0, 0.5, 0);
  body.add(trimMesh);

  car.add(body);

  const bumper = new Group();
  bumper.name = "frontBumper_1";
  const bumperMesh = new Mesh(
    new BoxGeometry(0.2, 0.3, 1.7),
    new MeshStandardMaterial({ name: "trim" }),
  );
  bumperMesh.name = "frontBumper_1";
  bumperMesh.position.set(2.05, 0.4, 0);
  bumper.add(bumperMesh);
  car.add(bumper);

  scene.add(car);
  return scene;
}

describe("meshAudit", () => {
  it("passes a clean car within envelope and attached parts", () => {
    expect(auditCarScene("testcab.glb", makeCleanCar())).toEqual([]);
  });

  it("flags an interior mesh protruding behind the painted body", () => {
    const scene = makeCleanCar();
    const interior = scene.getObjectByName("body_interior") as Mesh;
    interior.position.x = -1.6;
    const problems = auditCarScene("testcab.glb", scene);
    expect(problems.some((p) => p.includes("body interior protrudes"))).toBe(true);
  });

  it("flags trim spikes poking above the painted roof", () => {
    const scene = makeCleanCar();
    const trim = scene.getObjectByName("body_trim") as Mesh;
    trim.position.y = 2.0;
    const problems = auditCarScene("testcab.glb", scene);
    expect(
      problems.some((p) => p.includes("body trim protrudes") && p.includes("above paint roof")),
    ).toBe(true);
  });

  it("flags floating structural kit parts", () => {
    const scene = makeCleanCar();
    const bumper = scene.getObjectByName("frontBumper_1") as Group;
    bumper.position.x = 0.5;
    const problems = auditCarScene("testcab.glb", scene);
    expect(problems.some((p) => p.includes('"frontBumper_1" floats'))).toBe(true);
  });

  it("flags missing uv1 decal coordinates on painted meshes", () => {
    const scene = makeCleanCar();
    const body = scene.getObjectByName("body") as Group;
    const paint = body.children[0] as Mesh;
    paint.geometry.deleteAttribute("uv1");
    const problems = auditCarScene("testcab.glb", scene);
    expect(problems.some((p) => p.includes("missing uv1 decal coordinates"))).toBe(true);
  });

  it("flags non-finite vertex positions", () => {
    const scene = makeCleanCar();
    const body = scene.getObjectByName("body") as Group;
    const paint = body.children[0] as Mesh;
    paint.geometry.getAttribute("position").setX(0, Number.NaN);
    expect(auditGenericScene("testcab.glb", scene).some((p) => p.includes("non-finite"))).toBe(
      true,
    );
    expect(auditCarScene("testcab.glb", scene).some((p) => p.includes("non-finite"))).toBe(true);
  });

  it("flags laterally off-center wheel axles", () => {
    const scene = makeCleanCar();
    const car = scene.getObjectByName("testcab") as Group;
    for (const [name, x, z] of [
      ["wheel_fl", 1.2, 0.98],
      ["wheel_fr", 1.2, -0.82],
    ] as const) {
      const wheel = new Mesh(
        new BoxGeometry(0.6, 0.6, 0.25),
        new MeshStandardMaterial({ name: "tyre" }),
      );
      wheel.name = name;
      wheel.position.set(x, 0.3, z);
      car.add(wheel);
    }
    const problems = auditCarScene("testcab.glb", scene);
    expect(problems.some((p) => p.includes("wheel_fl/wheel_fr centered at Z="))).toBe(true);
  });

  it("flags detached floating trim islands inside the cabin", () => {
    const scene = makeCleanCar();
    const body = scene.getObjectByName("body") as Group;
    const interior = scene.getObjectByName("body_interior") as Mesh;
    interior.scale.set(0.6, 0.35, 0.6);
    interior.position.set(0, 0.45, 0);
    const island = new Mesh(
      new BoxGeometry(0.2, 0.2, 0.2),
      new MeshStandardMaterial({ name: "trim" }),
    );
    island.name = "body_trim_island";
    island.position.set(0, 1.15, 0);
    body.add(island);
    const problems = auditCarScene("testcab.glb", scene);
    expect(problems.some((p) => p.includes("floating cabin island"))).toBe(true);
  });

  it("flags a hollow see-through front grille", () => {
    const scene = makeCleanCar();
    const body = scene.getObjectByName("body") as Group;
    const paint = body.children[0] as Mesh;
    const idx = paint.geometry.getIndex()!;
    const pos = paint.geometry.getAttribute("position");
    const kept: number[] = [];
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i);
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
      if (Math.abs(cx - 2.0) > 0.05) kept.push(a, b, c);
    }
    paint.geometry.setIndex(kept);
    const interior = scene.getObjectByName("body_interior") as Mesh;
    interior.scale.set(0.4, 0.2, 0.4);
    interior.position.y = 1.4;
    const trim = scene.getObjectByName("body_trim") as Mesh;
    trim.position.x = -1.2;
    const problems = auditCarScene("testcab.glb", scene);
    expect(problems.some((p) => p.includes("front grille see-through gap"))).toBe(true);
  });

  it("flags inverted exterior paint triangle winding", () => {
    const scene = makeCleanCar();
    const body = scene.getObjectByName("body") as Group;
    const oldPaint = body.children[0] as Mesh;
    const paint = new Mesh(withUv1(new BoxGeometry(4.0, 1.4, 1.8, 2, 2, 2)), oldPaint.material);
    paint.name = "body";
    paint.position.set(0, 0.9, 0);
    const idx = paint.geometry.getIndex()!;
    const flipped: number[] = [];
    for (let i = 0; i < idx.count; i += 3) {
      flipped.push(idx.getX(i), idx.getX(i + 2), idx.getX(i + 1));
    }
    paint.geometry.setIndex(flipped);
    body.remove(oldPaint);
    body.add(paint);
    const problems = auditCarScene("testcab.glb", scene);
    expect(problems.some((p) => p.includes("inverted exterior paint winding"))).toBe(true);
  });
});
