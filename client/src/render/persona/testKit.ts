import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MeshStandardMaterial, SkinnedMesh, Texture, type Material, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { PersonaKit } from "./kit.ts";

const MODELS = new URL("../../../public/models/", import.meta.url);
const FILES = new Set(["body_base_male", "hair_m_01"]);
export const FIXTURE_ATLAS = new Texture();
const scenes = new Map<string, Promise<Object3D>>();

function parse(file: string): Promise<Object3D> {
  const bytes = readFileSync(fileURLToPath(new URL(`${file}.glb`, MODELS)));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new GLTFLoader().parseAsync(buffer as ArrayBuffer, "").then((gltf) => gltf.scene);
}

async function parseCrowdAnims(): Promise<Object3D> {
  const bytes = readFileSync(fileURLToPath(new URL("crowd_anims.glb", MODELS)));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().parseAsync(buffer as ArrayBuffer, "");
  const { clips, clipKeys } = gltf.userData;
  if (typeof clipKeys === "number") {
    const keys: unknown = await gltf.parser.getDependency("bufferView", clipKeys);
    Object.assign(gltf.scene.userData, { clips, clipKeys: keys });
  }
  return gltf.scene;
}

function cached(file: string, load: () => Promise<Object3D>): Promise<Object3D> {
  let scene = scenes.get(file);
  if (!scene) {
    scene = load();
    scenes.set(file, scene);
  }
  return scene;
}

/** A kit over the shipped pack GLBs restricted to `allowed`; every other file fails like a 404. */
export function fixtureKit(
  requested: string[] = [],
  allowed: ReadonlySet<string> = FILES,
): PersonaKit {
  return new PersonaKit({
    model(file) {
      requested.push(file);
      if (file === "crowd_anims") return cached(file, parseCrowdAnims);
      if (!allowed.has(file)) return Promise.reject(new Error(`404 ${file}`));
      return cached(file, () => parse(file));
    },
    atlas: () => Promise.resolve(FIXTURE_ATLAS),
  });
}

/** A kit serving any real shipped pack GLB on disk. */
export function packKit(requested: string[] = []): PersonaKit {
  return new PersonaKit({
    model(file) {
      requested.push(file);
      if (file === "crowd_anims") return cached(file, parseCrowdAnims);
      const path = fileURLToPath(new URL(`${file}.glb`, MODELS));
      if (!existsSync(path)) return Promise.reject(new Error(`404 ${file}`));
      return cached(file, () => parse(file));
    },
    atlas: () => Promise.resolve(FIXTURE_ATLAS),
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
 * A fixture kit that serves each of `files` from `hair_m_01` as a two-material piece: a `tint`
 * mesh plus an untinted `detail` mesh on the same skeleton.
 */
export function twoToneKit(files: string[] = ["hair_m_01"]): PersonaKit {
  const fixture = fixtureKit();
  return new PersonaKit({
    model: async (file) => {
      const scene = await fixture.model(files.includes(file) ? "hair_m_01" : file);
      if (!scene) throw new Error(`404 ${file}`);
      return files.includes(file) ? twoTone(scene) : scene;
    },
    atlas: () => Promise.resolve(FIXTURE_ATLAS),
  });
}
