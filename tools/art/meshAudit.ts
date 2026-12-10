import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import {
  Box3,
  Ray,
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
const WHEEL_LATERAL_TOLERANCE = 0.045;
const WHEEL_AXLE_X_TOLERANCE = 0.04;
const ISLAND_MIN_TRIS = 4;
const ISLAND_MAX_GAP = 0.06;
const EXTERIOR_WINDING_MIN_AREA = 0.004;
const EXTERIOR_WINDING_MIN_BAD = 12;
const EXTERIOR_WINDING_MAX_SHARE = 0.08;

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
function isCoreBodyMesh(mesh: Mesh): boolean {
  return (
    mesh.name === "body" ||
    mesh.parent?.name === "body" ||
    mesh.name.startsWith("body_")
  );
}

function quantKey(v: Vector3): string {
  return `${Math.round(v.x * 1000)},${Math.round(v.y * 1000)},${Math.round(v.z * 1000)}`;
}

function checkWheelSymmetry(
  file: string,
  root: Object3D,
  paintBox: Box3,
  problems: string[],
): void {
  const bodyCenterZ = (paintBox.min.z + paintBox.max.z) / 2;
  const centerOf = (name: string): Vector3 | undefined => {
    const obj = root.getObjectByName(name);
    if (!obj) return undefined;
    const box = new Box3().setFromObject(obj);
    return box.isEmpty() ? undefined : box.getCenter(new Vector3());
  };
  for (const [lName, rName] of [
    ["wheel_fl", "wheel_fr"],
    ["wheel_rl", "wheel_rr"],
  ] as const) {
    const left = centerOf(lName);
    const right = centerOf(rName);
    if (!left || !right) continue;
    const axleCenterZ = (left.z + right.z) / 2;
    const latDiff = Math.abs(axleCenterZ - bodyCenterZ);
    if (latDiff > WHEEL_LATERAL_TOLERANCE) {
      problems.push(
        `${file}: ${lName}/${rName} centered at Z=${axleCenterZ.toFixed(3)}m vs paint center Z=${bodyCenterZ.toFixed(3)}m (diff ${latDiff.toFixed(3)}m > ${WHEEL_LATERAL_TOLERANCE}m)`,
      );
    }
    const longDiff = Math.abs(left.x - right.x);
    if (longDiff > WHEEL_AXLE_X_TOLERANCE) {
      problems.push(
        `${file}: ${lName}/${rName} X mismatch (${left.x.toFixed(3)}m vs ${right.x.toFixed(3)}m, diff ${longDiff.toFixed(3)}m > ${WHEEL_AXLE_X_TOLERANCE}m)`,
      );
    }
    if ((left.z - bodyCenterZ) * (right.z - bodyCenterZ) > 0) {
      problems.push(`${file}: ${lName}/${rName} sit on the same side of body center Z`);
    }
  }
}

function checkFloatingIslands(
  file: string,
  candidateTris: readonly BodyTriangle[],
  allBodyTris: readonly BodyTriangle[],
  paintBox: Box3,
  hasCanopy: boolean,
  problems: string[],
): void {
  if (hasCanopy || candidateTris.length < ISLAND_MIN_TRIS) return;
  const bodyCenterZ = (paintBox.min.z + paintBox.max.z) / 2;
  const halfW = (paintBox.max.z - paintBox.min.z) / 2;

  const vertBuckets = new Map<string, number[]>();
  const keys = candidateTris.map(({ tri }) => [quantKey(tri.a), quantKey(tri.b), quantKey(tri.c)]);
  keys.forEach((triKeys, idx) => {
    for (const k of triKeys) {
      let list = vertBuckets.get(k);
      if (!list) {
        list = [];
        vertBuckets.set(k, list);
      }
      list.push(idx);
    }
  });

  const visited = new Uint8Array(candidateTris.length);
  const components: number[][] = [];
  for (let i = 0; i < candidateTris.length; i++) {
    if (visited[i]) continue;
    const comp: number[] = [];
    const stack = [i];
    visited[i] = 1;
    while (stack.length > 0) {
      const cur = stack.pop()!;
      comp.push(cur);
      for (const k of keys[cur]!) {
        for (const nbr of vertBuckets.get(k)!) {
          if (!visited[nbr]) {
            visited[nbr] = 1;
            stack.push(nbr);
          }
        }
      }
    }
    components.push(comp);
  }
  if (components.length <= 1) return;

  const centroid = new Vector3();
  const minY = paintBox.min.y + 0.35;
  const maxY = paintBox.max.y - 0.08;
  for (const comp of components) {
    if (comp.length < ISLAND_MIN_TRIS) continue;
    const compSet = new Set(comp.map((idx) => candidateTris[idx]!));
    const points: Vector3[] = [];
    let allInsideCore = true;
    for (const idx of comp) {
      const { tri } = candidateTris[idx]!;
      tri.getMidpoint(centroid);
      if (
        Math.abs(centroid.z - bodyCenterZ) >= halfW * 0.84 ||
        centroid.y <= minY ||
        centroid.y >= maxY
      ) {
        allInsideCore = false;
        break;
      }
      points.push(tri.a, tri.b, tri.c);
    }
    if (!allInsideCore) continue;
    const restTris = allBodyTris.filter((t) => !compSet.has(t));
    if (restTris.length === 0) continue;
    const gap = surfaceGap(points, restTris);
    if (gap > ISLAND_MAX_GAP) {
      problems.push(
        `${file}: floating cabin island (${comp.length} tris) floats ${gap.toFixed(3)}m from body/cabin (limit ${ISLAND_MAX_GAP}m)`,
      );
    }
  }
}

function checkSeeThrough(
  file: string,
  opaqueTris: readonly BodyTriangle[],
  paintBox: Box3,
  hasCanopy: boolean,
  problems: string[],
): void {
  if (hasCanopy || opaqueTris.length === 0) return;
  const bodyLength = paintBox.max.x - paintBox.min.x;
  const bodyCenterZ = (paintBox.min.z + paintBox.max.z) / 2;
  const halfW = (paintBox.max.z - paintBox.min.z) / 2;
  if (bodyLength < 1.0 || halfW < 0.3) return;

  const midX = paintBox.min.x + bodyLength * 0.4;
  const ray = new Ray(new Vector3(), new Vector3(-1, 0, 0));
  const hit = new Vector3();
  const yLow = Math.max(paintBox.min.y + 0.25, 0.46);
  const yHigh = Math.min(paintBox.max.y - 0.35, 0.72);
  if (yHigh <= yLow) return;

  let holes = 0;
  for (let zi = -2; zi <= 2; zi++) {
    const z = bodyCenterZ + halfW * 0.14 * zi;
    let noseMaxY = -Infinity;
    let noseMinY = Infinity;
    for (const { box } of opaqueTris) {
      if (box.max.x <= paintBox.min.x + bodyLength * 0.65) continue;
      if (box.min.z <= z + 0.05 && box.max.z >= z - 0.05) {
        noseMaxY = Math.max(noseMaxY, box.max.y);
        noseMinY = Math.min(noseMinY, box.min.y);
      }
    }
    const rowLow = Math.max(yLow, noseMinY + 0.04);
    const rowHigh = Math.min(yHigh, noseMaxY - 0.06);
    if (rowHigh <= rowLow) continue;
    for (let yi = 0; yi < 3; yi++) {
      const y = rowLow + ((rowHigh - rowLow) * yi) / 2;
      ray.origin.set(paintBox.max.x + 0.5, y, z);
      let sealed = false;
      for (const { tri, box } of opaqueTris) {
        if (box.max.x <= midX || !ray.intersectsBox(box)) continue;
        const h = ray.intersectTriangle(tri.a, tri.b, tri.c, false, hit);
        if (h && h.x > midX) {
          sealed = true;
          break;
        }
      }
      if (!sealed) holes++;
    }
  }
  if (holes > 0) {
    problems.push(`${file}: front grille see-through gap (${holes} unblocked nose ray(s))`);
  }
}

function checkExteriorWinding(
  file: string,
  paintTris: readonly BodyTriangle[],
  opaqueTris: readonly BodyTriangle[],
  paintBox: Box3,
  problems: string[],
): void {
  const center = paintBox.getCenter(new Vector3());
  const centroid = new Vector3();
  const edge1 = new Vector3();
  const edge2 = new Vector3();
  const normal = new Vector3();
  const outward = new Vector3();
  const ray = new Ray();
  const hit = new Vector3();

  let shellTotal = 0;
  let shellBad = 0;
  for (const { tri } of paintTris) {
    edge1.subVectors(tri.b, tri.a);
    edge2.subVectors(tri.c, tri.a);
    normal.crossVectors(edge1, edge2);
    const doubleArea = normal.length();
    if (doubleArea * 0.5 < EXTERIOR_WINDING_MIN_AREA) continue;
    normal.divideScalar(doubleArea);

    tri.getMidpoint(centroid);
    if (centroid.y <= paintBox.min.y + 0.15) continue;
    const onShell =
      Math.abs(centroid.x - paintBox.min.x) < 0.08 ||
      Math.abs(centroid.x - paintBox.max.x) < 0.08 ||
      Math.abs(centroid.z - paintBox.min.z) < 0.08 ||
      Math.abs(centroid.z - paintBox.max.z) < 0.08 ||
      Math.abs(centroid.y - paintBox.max.y) < 0.08;
    if (!onShell) continue;

    shellTotal++;
    outward.subVectors(centroid, center).normalize();
    if (normal.dot(outward) >= -0.55) continue;

    // Confirm no outer hull triangle sits just outside along the outward ray
    ray.origin.copy(centroid).addScaledVector(outward, 0.012);
    ray.direction.copy(outward);
    let occludedOutside = false;
    for (const { tri: oTri, box } of opaqueTris) {
      if (oTri === tri || !ray.intersectsBox(box)) continue;
      const h = ray.intersectTriangle(oTri.a, oTri.b, oTri.c, false, hit);
      if (h && hit.distanceTo(centroid) < 0.45) {
        occludedOutside = true;
        break;
      }
    }
    if (!occludedOutside) shellBad++;
  }
  if (
    shellBad > EXTERIOR_WINDING_MIN_BAD &&
    shellTotal > 0 &&
    shellBad / shellTotal > EXTERIOR_WINDING_MAX_SHARE
  ) {
    problems.push(
      `${file}: inverted exterior paint winding (${shellBad}/${shellTotal} outer shell faces point inward)`,
    );
  }
}

export function auditCarScene(file: string, scene: Object3D): string[] {
  const problems = auditGenericScene(file, scene);
  if (problems.length > 0) return problems;

  for (const root of scene.children) {
    const bodyBySlot = new Map<string, Box3>();
    const paintMeshes: Mesh[] = [];
    const paintTris: BodyTriangle[] = [];
    const opaqueCoreTris: BodyTriangle[] = [];
    const islandCandidateTris: BodyTriangle[] = [];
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

      const core = isCoreBodyMesh(mesh);
      const idx = mesh.geometry.getIndex();
      const count = idx ? idx.count : pos.count;
      for (let i = 0; i < count; i += 3) {
        const ia = idx ? idx.getX(i) : i;
        const ib = idx ? idx.getX(i + 1) : i + 1;
        const ic = idx ? idx.getX(i + 2) : i + 2;
        const va = new Vector3().fromBufferAttribute(pos, ia).applyMatrix4(mesh.matrixWorld);
        const vb = new Vector3().fromBufferAttribute(pos, ib).applyMatrix4(mesh.matrixWorld);
        const vc = new Vector3().fromBufferAttribute(pos, ic).applyMatrix4(mesh.matrixWorld);
        const bt: BodyTriangle = {
          tri: new Triangle(va, vb, vc),
          box: new Box3().setFromPoints([va, vb, vc]),
        };
        bodyTris.push(bt);
        if (slot === "paint") paintTris.push(bt);
        if (core && slot !== "glass") opaqueCoreTris.push(bt);
        if (core && (slot === "interior" || slot === "trim")) islandCandidateTris.push(bt);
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

    const hasCanopy = bodyBySlot.has("canvas");
    checkEnvelope(file, bodyBySlot, paintBox, problems);
    checkUv1(file, paintMeshes, problems);
    checkWheelSymmetry(file, root, paintBox, problems);
    checkFloatingIslands(file, islandCandidateTris, bodyTris, paintBox, hasCanopy, problems);
    checkSeeThrough(file, opaqueCoreTris, paintBox, hasCanopy, problems);
    checkExteriorWinding(file, paintTris, opaqueCoreTris, paintBox, problems);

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
