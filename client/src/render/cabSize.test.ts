import { readFileSync } from "node:fs";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import type { CarId } from "@taxiworld/shared";
import { cabLabels, measureCab } from "./cabSize.ts";

async function carModel(id: CarId): Promise<Object3D> {
  const bytes = readFileSync(new URL(`../../public/models/${id}.glb`, import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  return gltf.scene.getObjectByName(id)!;
}

describe("cabLabels", () => {
  for (const id of ["cabbie", "roadster", "hatch"] as const) {
    describe(`with the stock ${id}`, () => {
      it("keeps today's tag and bubble", async () => {
        expect(cabLabels(measureCab(await carModel(id)))).toEqual({
          tag: 3.4,
          bubbleHeight: 1.9,
          bubbleSide: 1.3,
        });
      });
    });
  }

  describe("with the double decker", () => {
    it("lifts the tag above the roof", async () => {
      const size = measureCab(await carModel("bus"));
      expect(cabLabels(size).tag).toBeGreaterThan(size.height + 1);
    });

    it("puts the bubble beside the body", async () => {
      const size = measureCab(await carModel("bus"));
      expect(cabLabels(size).bubbleSide).toBeGreaterThan(size.halfWidth);
    });
  });

  describe("with the tuk-tuk", () => {
    it("keeps the bubble closer than the cabbie's", async () => {
      const tuktuk = cabLabels(measureCab(await carModel("tuktuk")));
      const cabbie = cabLabels(measureCab(await carModel("cabbie")));
      expect(tuktuk.bubbleSide).toBeLessThan(cabbie.bubbleSide);
    });
  });
});

describe("measureCab", () => {
  function part(name: string, height: number): Mesh {
    const mesh = new Mesh(new BoxGeometry(1, height, 1), new MeshStandardMaterial());
    mesh.name = name;
    mesh.position.y = height / 2;
    return mesh;
  }

  it("measures the stock kit only", () => {
    const model = new Group();
    model.add(part("body", 2), part("spoiler_0", 2.2), part("spoiler_3", 3));
    expect(measureCab(model).height).toBeCloseTo(2.2);
  });

  it("takes the wider side", () => {
    const model = new Group();
    const body = part("body", 1);
    body.position.z = -0.3;
    model.add(body);
    expect(measureCab(model).halfWidth).toBeCloseTo(0.8);
  });
});
