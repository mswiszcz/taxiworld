import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import {
  Box3,
  Triangle,
  Vector3,
  type BufferAttribute,
  type BufferGeometry,
  type Material,
  type Mesh,
  type Object3D,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Budgets } from "./budget.ts";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const BUDGETS = fileURLToPath(new URL("budgets.json", import.meta.url));

const STRUCTURAL_PART = /^(frontBumper|rearBumper|skirts|hood)_/;
const ATTACHMENT_PART = /^(frontBumper|rearBumper|spoiler|roofScoop|skirts|hood|mirrors|exhaust)_/;

const STRUCTURAL_MAX_GAP = 0.08;
const ACCESSORY_MAX_GAP = 0.14;
const MAX_TRIM_EDGE_RATIO = 0.92;
const UV1_MARGIN = 0.02;
const UV1_MIN_SPAN = 0.2;

const LIMITS = {
  interiorOverPaintX: 0.03,
  interiorOverPaintZ: 0.03,
  interiorOverPaintTop: 0.03,
  interiorUnderPaintBottom: 0.16,
  trimOverPaintTop: 0.08,
  trimOverPaintX: 0.14,
  trimOverCanopyX: 0.3,
  trimOverPaintZ: 0.24,
  glassOverPaint: 0.04,
} as const;

interface BodyTriangle {
  tri: Triangle;
  box: Box3;
}

function arrayBuffer(bytes: Buffer): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function materialNameOf(mesh: Mesh): string {
  const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as
    Material | undefined;
  return mat?.name ?? "";
}

function baseSlotName(materialName: string): string {
  if (materialName.startsWith("paint")) return "paint";
  if (materialName.startsWith("sign_")) return materialName === "sign_text" ? "sign_text" : "sign";
  return materialName;
}

function isBodyMesh(mesh: Mesh, root: Object3D, materialName: string): boolean {
  if (materialName === "plate") return false;
  return mesh.name === "body" || mesh.parent?.name === "body" || mesh.parent === root;
}

function partKeyOf(mesh: Mesh, root: Object3D, materialName: string): string | undefined {
  if (materialName === "plate") return "plate";
  const parentName = mesh.parent && mesh.parent !== root ? mesh.parent.name : mesh.name;
  if (parentName === "door_l" || mesh.name === "door_l") return "door_l";
  if (ATTACHMENT_PART.test(parentName)) return parentName;
  if (ATTACHMENT_PART.test(mesh.name)) return mesh.name;
  return undefined;
}

function checkFinitePositions(
  file: string,
  mesh: Mesh,
  pos: BufferAttribute,
  problems: string[],
): boolean {
  for (let i = 0; i < pos.count; i++) {
    if (
      !Number.isFinite(pos.getX(i)) ||
      !Number.isFinite(pos.getY(i)) ||
      !Number.isFinite(pos.getZ(i))
    ) {
      problems.push(`${file}: mesh "${mesh.name}" contains non-finite vertex position`);
      return false;
    }
  }
  return true;
}

function addGeometryBox(
  box: Box3,
  geometry: BufferGeometry,
  worldMatrix: Mesh["matrixWorld"],
): void {
  const pos = geometry.getAttribute("position") as BufferAttribute | undefined;
  if (!pos) return;
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(worldMatrix);
    box.expandByPoint(v);
  }
}

function checkEnvelope(
  file: string,
  bodyBySlot: Map<string, Box3>,
  paintBox: Box3,
  problems: string[],
): void {
  const hasCanopy = bodyBySlot.has("canvas");
  const interior = bodyBySlot.get("interior");
  if (interior && !interior.isEmpty()) {
    const overX = Math.max(paintBox.min.x - interior.min.x, interior.max.x - paintBox.max.x);
    const overZ = Math.max(paintBox.min.z - interior.min.z, interior.max.z - paintBox.max.z);
    const overTop = interior.max.y - paintBox.max.y;
    const underBot = paintBox.min.y - interior.min.y;
    if (overX > LIMITS.interiorOverPaintX) {
      problems.push(
        `${file}: body interior protrudes ${overX.toFixed(3)}m past paint along X (limit ${LIMITS.interiorOverPaintX}m)`,
      );
    }
    if (overZ > LIMITS.interiorOverPaintZ) {
      problems.push(
        `${file}: body interior protrudes ${overZ.toFixed(3)}m past paint along Z (limit ${LIMITS.interiorOverPaintZ}m)`,
      );
    }
    if (!hasCanopy && overTop > LIMITS.interiorOverPaintTop) {
      problems.push(
        `${file}: body interior protrudes ${overTop.toFixed(3)}m above paint roof (limit ${LIMITS.interiorOverPaintTop}m)`,
      );
    }
    if (underBot > LIMITS.interiorUnderPaintBottom) {
      problems.push(
        `${file}: body interior hangs ${underBot.toFixed(3)}m below paint floor (limit ${LIMITS.interiorUnderPaintBottom}m)`,
      );
    }
  }

  const trim = bodyBySlot.get("trim");
  if (trim && !trim.isEmpty()) {
    const overTop = trim.max.y - paintBox.max.y;
    const overX = Math.max(paintBox.min.x - trim.min.x, trim.max.x - paintBox.max.x);
    const overZ = Math.max(paintBox.min.z - trim.min.z, trim.max.z - paintBox.max.z);
    const maxX = hasCanopy ? LIMITS.trimOverCanopyX : LIMITS.trimOverPaintX;
    if (!hasCanopy && overTop > LIMITS.trimOverPaintTop) {
      problems.push(
        `${file}: body trim protrudes ${overTop.toFixed(3)}m above paint roof (limit ${LIMITS.trimOverPaintTop}m)`,
      );
    }
    if (overX > maxX) {
      problems.push(
        `${file}: body trim protrudes ${overX.toFixed(3)}m past paint along X (limit ${maxX}m)`,
      );
    }
    if (overZ > LIMITS.trimOverPaintZ) {
      problems.push(
        `${file}: body trim protrudes ${overZ.toFixed(3)}m past paint along Z (limit ${LIMITS.trimOverPaintZ}m)`,
      );
    }
  }

  const glass = bodyBySlot.get("glass");
  if (glass && !glass.isEmpty() && !hasCanopy) {
    const over = Math.max(
      paintBox.min.x - glass.min.x,
      glass.max.x - paintBox.max.x,
      paintBox.min.y - glass.min.y,
      glass.max.y - paintBox.max.y,
      paintBox.min.z - glass.min.z,
      glass.max.z - paintBox.max.z,
    );
    if (over > LIMITS.glassOverPaint) {
      problems.push(
        `${file}: body glass protrudes ${over.toFixed(3)}m past paint envelope (limit ${LIMITS.glassOverPaint}m)`,
      );
    }
  }
}

function checkUv1(file: string, paintMeshes: Mesh[], problems: string[]): void {
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const mesh of paintMeshes) {
    const uv1 = mesh.geometry.getAttribute("uv1") as BufferAttribute | undefined;
    if (!uv1) {
      problems.push(`${file}: painted mesh "${mesh.name}" is missing uv1 decal coordinates`);
      return;
    }
    for (let i = 0; i < uv1.count; i++) {
      const u = uv1.getX(i);
      const v = uv1.getY(i);
      if (
        !Number.isFinite(u) ||
        !Number.isFinite(v) ||
        u < -UV1_MARGIN ||
        u > 1 + UV1_MARGIN ||
        v < -UV1_MARGIN ||
        v > 1 + UV1_MARGIN
      ) {
        problems.push(
          `${file}: painted mesh "${mesh.name}" has out-of-range uv1 (${u.toFixed(3)}, ${v.toFixed(3)})`,
        );
        return;
      }
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
  }
  if (paintMeshes.length > 0 && (maxU - minU < UV1_MIN_SPAN || maxV - minV < UV1_MIN_SPAN)) {
    problems.push(
      `${file}: paint uv1 span too small (${(maxU - minU).toFixed(3)}x${(maxV - minV).toFixed(3)})`,
    );
  }
}

function surfaceGap(points: readonly Vector3[], bodyTris: readonly BodyTriangle[]): number {
  const closest = new Vector3();
  let bestSq = Infinity;
  for (const p of points) {
    for (const { tri, box } of bodyTris) {
      const boxDist = box.distanceToPoint(p);
      if (boxDist * boxDist >= bestSq) continue;
      tri.closestPointToPoint(p, closest);
      const d2 = closest.distanceToSquared(p);
      if (d2 < bestSq) bestSq = d2;
    }
  }
  return Math.sqrt(bestSq);
}

/** Audit generic scene hygiene (finite positions across every mesh). */
export function auditGenericScene(file: string, scene: Object3D): string[] {
  const problems: string[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute("position") as BufferAttribute | undefined;
    if (pos) checkFinitePositions(file, mesh, pos, problems);
  });
  return problems;
}

/**
 * Audit a player car GLB scene for physical defects missed by triangle/byte budgets:
 * - Non-finite vertex positions
 * - Body sub-mesh protrusion past the paint envelope (interior/trim/glass leaks & QEM spikes)
 * - Unusually long trim edges indicative of collapse spikes
 * - Missing or out-of-range `uv1` decal coordinates on painted meshes
 * - Detached kit parts, door, or license plate (`minSurfaceGap > limit`)
 */
export function auditCarScene(file: string, scene: Object3D): string[] {
  const problems = auditGenericScene(file, scene);
  if (problems.length > 0) return problems;

  for (const root of scene.children) {
    const bodyBySlot = new Map<string, Box3>();
    const paintMeshes: Mesh[] = [];
    const bodyTris: BodyTriangle[] = [];
    const partPoints = new Map<string, Vector3[]>();
    let maxTrimEdge = 0;

    root.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      const matName = materialNameOf(mesh);
      const slot = baseSlotName(matName);
      const pos = mesh.geometry.getAttribute("position") as BufferAttribute | undefined;
      if (!pos || pos.count === 0) return;

      const partKey = partKeyOf(mesh, root, matName);
      if (partKey) {
        const list = partPoints.get(partKey) ?? [];
        for (let i = 0; i < pos.count; i++) {
          list.push(new Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
        }
        partPoints.set(partKey, list);
        return;
      }

      if (!isBodyMesh(mesh, root, matName)) return;

      let slotBox = bodyBySlot.get(slot);
      if (!slotBox) {
        slotBox = new Box3();
        bodyBySlot.set(slot, slotBox);
      }
      addGeometryBox(slotBox, mesh.geometry, mesh.matrixWorld);
      if (slot === "paint") paintMeshes.push(mesh);

      const idx = mesh.geometry.getIndex();
      const count = idx ? idx.count : pos.count;
      for (let i = 0; i < count; i += 3) {
        const ia = idx ? idx.getX(i) : i;
        const ib = idx ? idx.getX(i + 1) : i + 1;
        const ic = idx ? idx.getX(i + 2) : i + 2;
        const va = new Vector3().fromBufferAttribute(pos, ia).applyMatrix4(mesh.matrixWorld);
        const vb = new Vector3().fromBufferAttribute(pos, ib).applyMatrix4(mesh.matrixWorld);
        const vc = new Vector3().fromBufferAttribute(pos, ic).applyMatrix4(mesh.matrixWorld);
        bodyTris.push({
          tri: new Triangle(va, vb, vc),
          box: new Box3().setFromPoints([va, vb, vc]),
        });
        if (slot === "trim") {
          maxTrimEdge = Math.max(
            maxTrimEdge,
            va.distanceTo(vb),
            vb.distanceTo(vc),
            vc.distanceTo(va),
          );
        }
      }
    });

    const paintBox = bodyBySlot.get("paint");
    if (!paintBox || paintBox.isEmpty()) {
      problems.push(`${file}: root "${root.name}" lacks painted body geometry`);
      continue;
    }

    checkEnvelope(file, bodyBySlot, paintBox, problems);
    checkUv1(file, paintMeshes, problems);

    const bodyLength = paintBox.max.x - paintBox.min.x;
    if (bodyLength > 0 && maxTrimEdge > bodyLength * MAX_TRIM_EDGE_RATIO) {
      problems.push(
        `${file}: trim edge spike ${maxTrimEdge.toFixed(3)}m exceeds ${(bodyLength * MAX_TRIM_EDGE_RATIO).toFixed(3)}m`,
      );
    }

    if (bodyTris.length > 0) {
      for (const [partName, points] of partPoints) {
        if (points.length === 0) continue;
        const gap = surfaceGap(points, bodyTris);
        const limit =
          STRUCTURAL_PART.test(partName) || partName === "door_l" || partName === "plate"
            ? STRUCTURAL_MAX_GAP
            : ACCESSORY_MAX_GAP;
        if (gap > limit) {
          problems.push(
            `${file}: "${partName}" floats ${gap.toFixed(3)}m from body surface (limit ${limit}m)`,
          );
        }
      }
    }
  }
  return problems;
}

async function loadScene(path: string): Promise<Object3D> {
  const bytes = readFileSync(path);
  const gltf = await new GLTFLoader().parseAsync(arrayBuffer(bytes), "");
  return gltf.scene;
}

/** Audit every cab/car model listed in `budgets.json`. */
export async function checkCarAudits(repo = REPO): Promise<string[]> {
  const budgets = JSON.parse(readFileSync(BUDGETS, "utf8")) as Budgets;
  const modelsDir = join(repo, "client/public/models");
  const carFiles = [
    ...(budgets.families.cab?.assets ?? []),
    ...(budgets.families.car?.assets ?? []),
  ];
  const results = await Promise.all(
    carFiles.map(async (file) => auditCarScene(file, await loadScene(join(modelsDir, file)))),
  );
  return results.flat();
}

/** Audit explicit GLB file paths from the CLI. */
export async function auditFiles(paths: readonly string[]): Promise<string[]> {
  const results = await Promise.all(
    paths.map(async (path) => auditCarScene(basename(path), await loadScene(path))),
  );
  return results.flat();
}

if (import.meta.main) {
  const { positionals } = parseArgs({ allowPositionals: true });
  const problems = positionals.length ? await auditFiles(positionals) : await checkCarAudits();
  for (const problem of problems) console.error(problem);
  console.log(problems.length ? `art:audit: ${problems.length} problems` : "art:audit: ok");
  process.exitCode = problems.length ? 1 : 0;
}
