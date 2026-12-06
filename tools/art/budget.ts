import type { BufferGeometry, Material, Mesh, Object3D } from "three";
import { partNode } from "../../shared/src/cosmetics.ts";

export type ProfileName = "desktop" | "phone" | "low";

export interface FamilyBudget {
  assets: string[];
  trisPerRoot?: number;
  heaviestTris?: number;
  slots?: string[];
  nodes?: string[];
  materials?: string[];
  attributes?: string[];
}

export interface Budgets {
  totalBytes: number;
  families: Record<string, FamilyBudget>;
  groups: Record<string, { families: string[]; maxBytes: number; onDemand?: boolean }>;
  textures: { profiles: Record<ProfileName, number>; strips: Record<string, number> };
}

export interface RootReport {
  name: string;
  tris: number;
  nodes: string[];
  parts: Record<string, Record<number, number>>;
  unmergeable: string[];
  attributes: string[];
}

export interface ModelReport {
  file: string;
  bytes: number;
  roots: RootReport[];
  materials: string[];
}

export interface Ktx2Header {
  width: number;
  height: number;
  levels: number;
}

export interface TextureReport {
  file: string;
  header: Ktx2Header;
}

const KTX2_IDENTIFIER = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
const KTX2_HEADER_BYTES = 48;
const TEXTURE_NAME = /^(.+)-(\d+)\.ktx2$/;

export function ktx2Header(bytes: Uint8Array): Ktx2Header {
  if (bytes.length < KTX2_HEADER_BYTES || KTX2_IDENTIFIER.some((byte, i) => bytes[i] !== byte)) {
    throw new Error("not a KTX2 file");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    width: view.getUint32(20, true),
    height: view.getUint32(24, true),
    levels: view.getUint32(40, true),
  };
}

function geometryTriangles(geometry: BufferGeometry): number {
  const count = geometry.index ? geometry.index.count : geometry.getAttribute("position").count;
  return count / 3;
}

function partOf(node: Object3D, root: Object3D): [string, number] | undefined {
  for (let at: Object3D | null = node; at && at !== root; at = at.parent) {
    const part = partNode(at.name);
    if (part) return part;
  }
  return undefined;
}

function attributeSet(geometry: BufferGeometry): string {
  const names = Object.keys(geometry.attributes).sort();
  return [...names, geometry.index ? "indexed" : "not indexed"].join(", ");
}

function materialName(mesh: Mesh): string {
  return ([mesh.material].flat()[0] as Material).name;
}

function unmergeableParts(root: Object3D): string[] {
  const body = root.getObjectByName("body");
  const problems: string[] = [];
  root.traverse((part) => {
    const host = part.parent === root ? body : part.parent;
    if (!partNode(part.name) || !host) return;
    const targets = new Map<string, Mesh>();
    for (const node of [host, ...host.children]) {
      if ((node as Mesh).isMesh && !partNode(node.name)) {
        targets.set(materialName(node as Mesh), node as Mesh);
      }
    }
    part.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      const material = materialName(mesh);
      const target = targets.get(material);
      if (!target || material === "plate") return;
      const own = attributeSet(mesh.geometry);
      const theirs = attributeSet(target.geometry);
      if (own !== theirs) {
        problems.push(
          `part "${mesh.name}" (${material}) has ${own}, its host "${target.name}" has ${theirs}`,
        );
      }
    });
  });
  return problems;
}

function kitOf(root: RootReport, slots: readonly string[]): { stock: number; heaviest: number } {
  const variants = slots.flatMap((slot) =>
    root.parts[slot] ? [Object.values(root.parts[slot])] : [],
  );
  const base = root.tris - variants.flat().reduce((sum, tris) => sum + tris, 0);
  return {
    stock: base + slots.reduce((sum, slot) => sum + (root.parts[slot]?.[0] ?? 0), 0),
    heaviest: base + variants.reduce((sum, tris) => sum + Math.max(...tris), 0),
  };
}

export function describeModel(file: string, bytes: number, scene: Object3D): ModelReport {
  const materials = new Set<string>();
  const roots = scene.children.map((root) => {
    let tris = 0;
    const parts: RootReport["parts"] = {};
    const nodes: string[] = [];
    let attributes: string[] | undefined;
    root.traverse((node) => {
      nodes.push(node.name);
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      const own = Object.keys(mesh.geometry.attributes);
      attributes = attributes ? attributes.filter((name) => own.includes(name)) : own;
      const count = geometryTriangles(mesh.geometry);
      tris += count;
      const part = partOf(node, root);
      if (part) {
        const variants = (parts[part[0]] ??= {});
        variants[part[1]] = (variants[part[1]] ?? 0) + count;
      }
      for (const material of [mesh.material].flat() as Material[]) materials.add(material.name);
    });
    return {
      name: root.name,
      tris,
      nodes,
      parts,
      unmergeable: unmergeableParts(root),
      attributes: attributes ?? [],
    };
  });
  return { file, bytes, roots, materials: [...materials] };
}

function matcher(pattern: string): RegExp {
  const escaped = pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${escaped.join(".*")}$`);
}

function missing(patterns: readonly string[] | undefined, names: readonly string[]): string[] {
  return (patterns ?? []).filter((pattern) => !names.some((name) => matcher(pattern).test(name)));
}

function kilobytes(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function familyOf(budgets: Budgets, file: string): string | undefined {
  return Object.keys(budgets.families).find((family) =>
    budgets.families[family]!.assets.some((asset) => matcher(asset).test(file)),
  );
}

function modelProblems(model: ModelReport, family: string, budget: FamilyBudget): string[] {
  const problems: string[] = [];
  for (const root of model.roots) {
    const kit =
      budget.heaviestTris !== undefined && budget.slots ? kitOf(root, budget.slots) : undefined;
    const tris = kit?.stock ?? root.tris;
    const label = kit ? " with the default kit" : "";
    if (budget.trisPerRoot !== undefined && tris > budget.trisPerRoot) {
      problems.push(
        `${model.file}: root "${root.name}" has ${tris} tris${label}, over the ${family} budget of ${budget.trisPerRoot}`,
      );
    }
    if (kit && kit.heaviest > budget.heaviestTris!) {
      problems.push(
        `${model.file}: root "${root.name}" has ${kit.heaviest} tris with the heaviest kit, over the ${family} budget of ${budget.heaviestTris}`,
      );
    }
    for (const problem of root.unmergeable) {
      problems.push(`${model.file}: root "${root.name}" cannot merge ${problem}`);
    }
    for (const node of missing(budget.nodes, root.nodes)) {
      problems.push(`${model.file}: root "${root.name}" lacks node "${node}"`);
    }
    for (const attribute of missing(budget.attributes, root.attributes)) {
      problems.push(
        `${model.file}: root "${root.name}" has a mesh without attribute "${attribute}"`,
      );
    }
  }
  for (const material of missing(budget.materials, model.materials)) {
    problems.push(`${model.file}: lacks material "${material}"`);
  }
  return problems;
}

export function checkModel(
  model: ModelReport,
  budgets: Budgets,
  family = familyOf(budgets, model.file),
): string[] {
  const budget = family && budgets.families[family];
  if (!family || !budget)
    return [`${model.file}: not listed in any family of tools/art/budgets.json`];
  return modelProblems(model, family, budget);
}

export function checkModels(models: readonly ModelReport[], budgets: Budgets): string[] {
  const problems: string[] = [];
  const bytesByFamily = new Map<string, number>();
  for (const model of models) {
    const family = familyOf(budgets, model.file);
    if (family) bytesByFamily.set(family, (bytesByFamily.get(family) ?? 0) + model.bytes);
    problems.push(...checkModel(model, budgets, family));
  }
  const shipped = new Set(models.map((model) => model.file));
  for (const [family, budget] of Object.entries(budgets.families)) {
    for (const asset of budget.assets.filter((file) => !file.includes("*") && !shipped.has(file))) {
      problems.push(`${asset}: listed in the ${family} family but missing`);
    }
  }
  for (const [group, { families, maxBytes }] of Object.entries(budgets.groups)) {
    const bytes = families.reduce((sum, family) => sum + (bytesByFamily.get(family) ?? 0), 0);
    if (bytes > maxBytes) {
      problems.push(`${group}: ${kilobytes(bytes)} of models, over ${kilobytes(maxBytes)}`);
    }
  }
  const onDemand = new Set(
    Object.values(budgets.groups).flatMap((group) => (group.onDemand ? group.families : [])),
  );
  const total = models
    .filter((model) => !onDemand.has(familyOf(budgets, model.file) ?? ""))
    .reduce((sum, model) => sum + model.bytes, 0);
  if (total > budgets.totalBytes) {
    problems.push(`models: ${kilobytes(total)} in total, over ${kilobytes(budgets.totalBytes)}`);
  }
  return problems;
}

function powerOfTwo(value: number): boolean {
  return Number.isInteger(value) && value > 0 && (value & (value - 1)) === 0;
}

function textureProblems(
  file: string,
  size: number,
  rows: number,
  { width, height, levels }: Ktx2Header,
  largest: number,
): string[] {
  const problems: string[] = [];
  if (width !== size) problems.push(`${file}: ${width} px wide, but its name says ${size}`);
  if (!powerOfTwo(width) || !powerOfTwo(height / rows)) {
    problems.push(`${file}: ${width}×${height} is not a power of two`);
  }
  const chain = Math.floor(Math.log2(Math.max(width, height))) + 1;
  if (levels !== chain) problems.push(`${file}: ${levels} mip levels, a full chain is ${chain}`);
  if (width > largest) problems.push(`${file}: ${width} px, over the largest profile's ${largest}`);
  return problems;
}

export function checkTextures(textures: readonly TextureReport[], budgets: Budgets): string[] {
  const { profiles, strips } = budgets.textures;
  const largest = Math.max(...Object.values(profiles));
  const problems: string[] = [];
  const sizes = new Map<string, number[]>();
  for (const { file, header } of textures) {
    const match = TEXTURE_NAME.exec(file);
    if (!match) {
      problems.push(`${file}: name must end in -<size>.ktx2`);
      continue;
    }
    const family = match[1]!;
    const size = Number(match[2]);
    sizes.set(family, [...(sizes.get(family) ?? []), size]);
    problems.push(...textureProblems(file, size, strips[family] ?? 1, header, largest));
  }
  for (const [family, variants] of sizes) {
    for (const [profile, cap] of Object.entries(profiles)) {
      if (!variants.some((size) => size <= cap)) {
        problems.push(`${family}: no variant within the ${profile} maximum of ${cap} px`);
      }
    }
  }
  return problems;
}
