import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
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

async function loadModels(dir: string): Promise<ModelReport[]> {
  const loader = new GLTFLoader();
  const files = readdirSync(dir).filter((file) => file.endsWith(".glb"));
  return Promise.all(
    files.map(async (file) => {
      const bytes = readFileSync(join(dir, file));
      const gltf = await loader.parseAsync(arrayBuffer(bytes), "");
      return describeModel(file, bytes.length, gltf.scene);
    }),
  );
}

function loadTextures(dir: string): TextureReport[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ktx2"))
    .map((file) => ({
      file: relative(dir, join(dir, file)),
      header: ktx2Header(readFileSync(join(dir, file))),
    }));
}

export async function checkArt(repo = REPO): Promise<string[]> {
  const budgets = JSON.parse(readFileSync(BUDGETS, "utf8")) as Budgets;
  const publicDir = join(repo, "client/public");
  const models = await loadModels(join(publicDir, "models"));
  return [...checkModels(models, budgets), ...checkTextures(loadTextures(publicDir), budgets)];
}

if (import.meta.main) {
  const problems = await checkArt();
  for (const problem of problems) console.error(problem);
  console.log(problems.length ? `art:check: ${problems.length} problems` : "art:check: ok");
  process.exitCode = problems.length ? 1 : 0;
}
