import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Texture, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { PersonaKit } from "./kit.ts";

const FIXTURES = new URL("../../../../tools/art/intake_fixtures/", import.meta.url);
const FILES = new Set(["body_base_male", "hair_neat"]);
export const FIXTURE_ATLAS = new Texture();
const scenes = new Map<string, Promise<Object3D>>();

function parse(file: string): Promise<Object3D> {
  const bytes = readFileSync(fileURLToPath(new URL(`${file}.glb`, FIXTURES)));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new GLTFLoader().parseAsync(buffer as ArrayBuffer, "").then((gltf) => gltf.scene);
}

/** A kit over the intake fixtures; every other file fails like a missing URL. */
export function fixtureKit(requested: string[] = []): PersonaKit {
  return new PersonaKit({
    model(file) {
      requested.push(file);
      if (!FILES.has(file)) return Promise.reject(new Error(`404 ${file}`));
      let scene = scenes.get(file);
      if (!scene) {
        scene = parse(file);
        scenes.set(file, scene);
      }
      return scene;
    },
    atlas: () => Promise.resolve(FIXTURE_ATLAS),
  });
}
