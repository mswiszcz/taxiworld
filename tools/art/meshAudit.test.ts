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
});
