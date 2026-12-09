import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MeshStandardMaterial, SkinnedMesh, Texture, type Material, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { PersonaKit } from "./kit.ts";

const FIXTURES = new URL("../../../../tools/art/intake_fixtures/", import.meta.url);
const FILES = new Set(["body_base_male", "hair_neat"]);
export const FIXTURE_ATLAS = new Texture();
export const FIXTURE_SKINS = new Texture();
const scenes = new Map<string, Promise<Object3D>>();

function parse(file: string): Promise<Object3D> {
  const bytes = readFileSync(fileURLToPath(new URL(`${file}.glb`, FIXTURES)));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new GLTFLoader().parseAsync(buffer as ArrayBuffer, "").then((gltf) => gltf.scene);
}

const CROWD_ANIMS_FILE = new URL(
  "../../../../client/public/models/crowd_anims.glb",
  import.meta.url,
);

async function parseCrowdAnims(): Promise<Object3D> {
  const bytes = readFileSync(fileURLToPath(CROWD_ANIMS_FILE));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().parseAsync(buffer as ArrayBuffer, "");
  const { clips, clipKeys } = gltf.userData;
  if (typeof clipKeys === "number") {
    const keys: unknown = await gltf.parser.getDependency("bufferView", clipKeys);
    Object.assign(gltf.scene.userData, { clips, clipKeys: keys });
  }
  return gltf.scene;
}

/** A kit over the intake fixtures; every other file fails like a missing URL. */
export function fixtureKit(requested: string[] = []): PersonaKit {
  return new PersonaKit({
    model(file) {
      requested.push(file);
      if (file === "crowd_anims") {
        let scene = scenes.get(file);
        if (!scene) {
          scene = parseCrowdAnims();
          scenes.set(file, scene);
        }
        return scene;
      }
      if (!FILES.has(file)) return Promise.reject(new Error(`404 ${file}`));
      let scene = scenes.get(file);
      if (!scene) {
        scene = parse(file);
        scenes.set(file, scene);
      }
      return scene;
    },
    atlas: () => Promise.resolve(FIXTURE_ATLAS),
    skins: () => Promise.resolve(FIXTURE_SKINS),
  });
}

function twoTone(scene: Object3D): Object3D {
  const copy = clone(scene);
  const pieces: SkinnedMesh[] = [];
  copy.traverse((node) => {
    if (node instanceof SkinnedMesh) pieces.push(node);
  });
  for (const piece of pieces) {
    piece.material = (piece.material as Material).clone();
    piece.material.name = "tint";
    const detail = new SkinnedMesh(piece.geometry, new MeshStandardMaterial({ name: "detail" }));
    detail.name = "trim";
    detail.bind(piece.skeleton, piece.bindMatrix);
    piece.parent!.add(detail);
  }
  return copy;
}

/**
 * A fixture kit that serves each of `files` from `hair_neat` as the intake now ships pieces: a
 * `tint` mesh plus a `detail` mesh on the same skeleton.
 */
export function twoToneKit(files: string[] = ["hair_neat"]): PersonaKit {
  const fixture = fixtureKit();
  return new PersonaKit({
    model: async (file) => {
      const scene = await fixture.model(files.includes(file) ? "hair_neat" : file);
      if (!scene) throw new Error(`404 ${file}`);
      return files.includes(file) ? twoTone(scene) : scene;
    },
    atlas: () => Promise.resolve(FIXTURE_ATLAS),
    skins: () => Promise.resolve(FIXTURE_SKINS),
  });
}
