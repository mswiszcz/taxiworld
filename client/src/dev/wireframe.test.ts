import {
  BatchedMesh,
  BoxGeometry,
  BufferGeometry,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  Scene,
  Texture,
} from "three";
import { describe, expect, it } from "vitest";
import { WireframeController } from "./wireframe.ts";

describe("WireframeController", () => {
  it("toggles wireframe across Mesh, InstancedMesh, BatchedMesh, and material arrays while skipping sky/lines/points", () => {
    const scene = new Scene();
    const boxGeo = new BoxGeometry(1, 1, 1);
    const stdMat = new MeshStandardMaterial();
    const arrMatA = new MeshBasicMaterial();
    const arrMatB = new MeshStandardMaterial();
    const instMat = new MeshBasicMaterial();
    const batchMat = new MeshStandardMaterial();
    const skyMat = new MeshBasicMaterial();
    const preWiredMat = new MeshBasicMaterial({ wireframe: true });
    const lineMat = new LineBasicMaterial();
    const pointsMat = new PointsMaterial();

    const mesh = new Mesh(boxGeo, stdMat);
    const multi = new Mesh(boxGeo, [arrMatA, arrMatB]);
    const instanced = new InstancedMesh(boxGeo, instMat, 2);
    const batched = new BatchedMesh(1, 24, 36, batchMat);
    batched.addGeometry(boxGeo);
    const sky = new Mesh(boxGeo, skyMat);
    sky.userData.devSkipWireframe = true;
    const preWired = new Mesh(boxGeo, preWiredMat);
    const line = new Line(new BufferGeometry(), lineMat);
    const points = new Points(new BufferGeometry(), pointsMat);

    scene.add(mesh, multi, instanced, batched, sky, preWired, line, points);

    const controller = new WireframeController();
    expect(controller.enabled).toBe(false);

    controller.setEnabled(true, scene);
    expect(controller.enabled).toBe(true);
    expect(stdMat.wireframe).toBe(true);
    expect(arrMatA.wireframe).toBe(true);
    expect(arrMatB.wireframe).toBe(true);
    expect(instMat.wireframe).toBe(true);
    expect(batchMat.wireframe).toBe(true);
    expect(preWiredMat.wireframe).toBe(true);
    expect(skyMat.wireframe).toBe(false);

    // Restoring returns overridden materials to false while preserving pre-wired materials.
    controller.setEnabled(false, scene);
    expect(controller.enabled).toBe(false);
    expect(stdMat.wireframe).toBe(false);
    expect(arrMatA.wireframe).toBe(false);
    expect(arrMatB.wireframe).toBe(false);
    expect(instMat.wireframe).toBe(false);
    expect(batchMat.wireframe).toBe(false);
    expect(preWiredMat.wireframe).toBe(true);
    expect(skyMat.wireframe).toBe(false);
  });

  it("applies to meshes added while enabled and bumps material version when bumpMap is present", () => {
    const scene = new Scene();
    const controller = new WireframeController();
    controller.setEnabled(true, scene);

    const bumped = new MeshStandardMaterial({ bumpMap: new Texture() });
    const initialVersion = bumped.version;
    const lateMesh = new Mesh(new BoxGeometry(1, 1, 1), bumped);
    scene.add(lateMesh);

    controller.apply(scene);
    expect(bumped.wireframe).toBe(true);
    expect(bumped.version).toBeGreaterThan(initialVersion);

    const versionAfterEnable = bumped.version;
    controller.dispose();
    expect(controller.enabled).toBe(false);
    expect(bumped.wireframe).toBe(false);
    expect(bumped.version).toBeGreaterThan(versionAfterEnable);
  });
});
