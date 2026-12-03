import {
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  type BufferGeometry,
  type WebGLRenderer,
} from "three";
import { describe, expect, it } from "vitest";
import { Ambience } from "./ambience.ts";

const HORIZON = 550;

type HazeMesh = Mesh<BufferGeometry, MeshBasicMaterial>;

function haze(): HazeMesh[] {
  const ambience = new Ambience(
    {
      landmarks: [],
      origin: { lat: 51.506, lon: -0.126 },
      terrain: { waterLevel: 0 } as never,
    },
    new Map(),
    { points: [], halfWidths: [] },
    () => 0,
    { boats: 0, flocks: 0, horizon: HORIZON },
  );
  return ambience.root.children.filter(
    (child): child is HazeMesh =>
      child instanceof Mesh && child.material instanceof MeshBasicMaterial,
  );
}

function renderFrom(mesh: HazeMesh, camera: PerspectiveCamera): void {
  const renderer = {} as WebGLRenderer;
  mesh.onBeforeRender(renderer, new Scene(), camera, mesh.geometry, mesh.material, new Group());
}

function nearestReach(mesh: HazeMesh, camera: Vector3): number {
  const position = mesh.geometry.getAttribute("position");
  const point = new Vector3();
  let nearest = Infinity;
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    nearest = Math.min(nearest, Math.hypot(point.x - camera.x, point.z - camera.z));
  }
  return nearest;
}

describe("Ambience haze", () => {
  describe("when a camera renders it", () => {
    it("keeps clear of the camera", () => {
      const meshes = haze();
      const camera = new PerspectiveCamera();
      camera.position.set(400, 60, -250);
      expect(meshes.length).toBeGreaterThan(1);
      for (const mesh of meshes) {
        renderFrom(mesh, camera);
        expect(nearestReach(mesh, camera.position)).toBeGreaterThan(HORIZON - 120);
      }
    });
  });
});
