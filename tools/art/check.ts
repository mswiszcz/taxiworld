import { readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import type { Mesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { checkAtlasCells, type AtlasLayout } from "./atlasCells.ts";
import { faceBandProblems, faceCellProblems } from "./crowd_faces.ts";
import { checkSkinCells, checkSkinUvs, type SkinSheet } from "./skinCells.ts";
import { currentStamp, skinFiles } from "./skinEncode.ts";
import { checkSkinStamp, type SkinStamp } from "./skinSheet.ts";
import { TREE_MODELS, checkBark, checkTrunks } from "./treeTrunks.ts";
import {
  checkModel,
  checkModels,
  checkTextures,
  describeModel,
  ktx2Header,
  type Budgets,
  type ModelReport,
  type TextureReport,
} from "./budget.ts";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const BUDGETS = fileURLToPath(new URL("budgets.json", import.meta.url));

function arrayBuffer(bytes: Buffer): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function loadModel(path: string): Promise<ModelReport> {
  const bytes = readFileSync(path);
  const gltf = await new GLTFLoader().parseAsync(arrayBuffer(bytes), "");
  return describeModel(basename(path), bytes.length, gltf.scene);
}

function loadModels(dir: string): Promise<ModelReport[]> {
  const files = readdirSync(dir).filter((file) => file.endsWith(".glb"));
  return Promise.all(files.map((file) => loadModel(join(dir, file))));
}

function loadTextures(dir: string): TextureReport[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ktx2"))
    .map((file) => ({
      file: relative(dir, join(dir, file)),
      header: ktx2Header(readFileSync(join(dir, file))),
    }));
}

const ATLAS_LAYOUT = "tools/art/source/props_atlas.json";
const ATLAS_PNG = "tools/art/source/props_atlas.png";
const CROWD_ATLAS_PNG = "tools/art/source/crowd_atlas.png";

async function modelSurface(path: string): Promise<{ positions: number[]; uvs: number[] }> {
  const gltf = await new GLTFLoader().parseAsync(arrayBuffer(readFileSync(path)), "");
  gltf.scene.updateMatrixWorld(true);
  const positions: number[] = [];
  const uvs: number[] = [];
  gltf.scene.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh || !mesh.geometry.getAttribute("uv")) return;
    const triangles = mesh.geometry.toNonIndexed().applyMatrix4(mesh.matrixWorld);
    const position = triangles.getAttribute("position");
    const uv = triangles.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      uvs.push(uv.getX(i), uv.getY(i));
    }
    triangles.dispose();
  });
  return { positions, uvs };
}

async function crowdUvs(dir: string): Promise<Record<string, number[]>> {
  const files = readdirSync(dir).filter((file) => /^ped_.*\.glb$/.test(file));
  const entries = await Promise.all(
    files.map(async (file) => {
      const gltf = await new GLTFLoader().parseAsync(
        arrayBuffer(readFileSync(join(dir, file))),
        "",
      );
      const uvs: number[] = [];
      gltf.scene.traverse((node) => {
        const uv = (node as Mesh).isMesh ? (node as Mesh).geometry.getAttribute("uv") : undefined;
        for (let i = 0; uv && i < uv.count; i++) uvs.push(uv.getX(i), uv.getY(i));
      });
      return [basename(file, ".glb"), uvs] as const;
    }),
  );
  return Object.fromEntries(entries);
}

export async function checkAtlas(repo = REPO): Promise<string[]> {
  const layout = JSON.parse(readFileSync(join(repo, ATLAS_LAYOUT), "utf8")) as AtlasLayout;
  const entries = await Promise.all(
    Object.keys(layout).map(
      async (name) =>
        [name, await modelSurface(join(repo, "client/public/models", `${name}.glb`))] as const,
    ),
  );
  const image = PNG.sync.read(readFileSync(join(repo, ATLAS_PNG)));
  return checkAtlasCells(image, layout, Object.fromEntries(entries));
}

const SKINS = "shared/src/skins.json";

export async function checkSkins(repo = REPO): Promise<string[]> {
  const skins = JSON.parse(readFileSync(join(repo, SKINS), "utf8")) as SkinSheet & {
    model: string;
  };
  const image = PNG.sync.read(readFileSync(join(repo, "tools/art/source", `${skins.sheet}.png`)));
  const models = [skins.model, `${skins.model}_f`];
  const uvs = await Promise.all(
    models.map(
      async (name) => (await modelSurface(join(repo, "client/public/models", `${name}.glb`))).uvs,
    ),
  );
  const stamp = JSON.parse(readFileSync(skinFiles().stamp, "utf8")) as SkinStamp;
  return [
    ...checkSkinStamp(skins.sheet, stamp, currentStamp()),
    ...checkSkinCells(image, skins),
    ...models.flatMap((name, i) => checkSkinUvs(name, uvs[i]!)),
  ];
}

function readBudgets(): Budgets {
  return JSON.parse(readFileSync(BUDGETS, "utf8")) as Budgets;
}

export async function checkFiles(paths: readonly string[], family?: string): Promise<string[]> {
  const budgets = readBudgets();
  const models = await Promise.all(paths.map(loadModel));
  return models.flatMap((model) => checkModel(model, budgets, family));
}

export async function checkTreeTrunks(repo = REPO): Promise<string[]> {
  const scenes = new Map<string, Mesh[]>();
  for (const name of TREE_MODELS) {
    const gltf = await new GLTFLoader().parseAsync(
      arrayBuffer(readFileSync(join(repo, "client/public/models", `${name}.glb`))),
      "",
    );
    gltf.scene.updateMatrixWorld(true);
    const meshes: Mesh[] = [];
    gltf.scene.traverse((node) => {
      if ((node as Mesh).isMesh) meshes.push(node as Mesh);
    });
    scenes.set(name, meshes);
  }
  const bark = TREE_MODELS.flatMap((name) =>
    scenes.get(name)!.flatMap((mesh) => {
      const position = mesh.geometry.getAttribute("position");
      const tint = mesh.geometry.getAttribute("_tint");
      return checkBark(name, {
        heights: Array.from({ length: position.count }, (_, i) => position.getY(i)),
        tint: tint && Array.from({ length: tint.count }, (_, i) => tint.getX(i)),
      });
    }),
  );
  return [...checkTrunks((name) => scenes.get(name)!), ...bark];
}

export async function checkArt(repo = REPO): Promise<string[]> {
  const budgets = readBudgets();
  const publicDir = join(repo, "client/public");
  const models = await loadModels(join(publicDir, "models"));
  return [
    ...checkModels(models, budgets),
    ...checkTextures(loadTextures(publicDir), budgets),
    ...(await checkAtlas(repo)),
    ...(await checkSkins(repo)),
    ...faceCellProblems(PNG.sync.read(readFileSync(join(repo, CROWD_ATLAS_PNG)))),
    ...faceBandProblems(await crowdUvs(join(publicDir, "models"))),
    ...(await checkTreeTrunks(repo)),
  ];
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    options: { family: { type: "string" } },
    allowPositionals: true,
  });
  const problems = positionals.length
    ? await checkFiles(positionals, values.family)
    : await checkArt();
  for (const problem of problems) console.error(problem);
  console.log(problems.length ? `art:check: ${problems.length} problems` : "art:check: ok");
  process.exitCode = problems.length ? 1 : 0;
}
