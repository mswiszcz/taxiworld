import { z } from "zod";
import {
  COSMETIC_IDS,
  COSMETIC_KINDS,
  COSMETICS,
  fitsCar,
  type CosmeticId,
  type CosmeticKind,
  type CosmeticLoadout,
} from "./cosmetics.ts";
import { isOffensiveName } from "./nameFilter.ts";
import type { CarId } from "./roster.ts";

export const CAB_BODIES = ["hackney", "london"] as const;
export type CabBody = (typeof CAB_BODIES)[number];

export const LONDON_KINDS: readonly CosmeticKind[] = ["roofSign", "trail", "horn", "outfit"];

export interface CabBuild {
  body: CabBody;
  cosmetics: CosmeticLoadout;
  plate: string | undefined;
}

const PLATE_PATTERN = /^[A-Z0-9][A-Z0-9 -]{0,6}[A-Z0-9]$/;
const UK_PLATE = /^[A-Z]{2}[0-9]{2} ?[A-Z]{3}$/;
const BODY_CODES: Record<CabBody, string> = { hackney: "h", london: "l" };
const BASE = 36;

const KIND_ITEMS = Object.fromEntries(
  COSMETIC_KINDS.map((kind) => [kind, COSMETIC_IDS.filter((id) => COSMETICS[id].kind === kind)]),
) as Record<CosmeticKind, CosmeticId[]>;

const BUILD_PATTERN = new RegExp(`^([0-9a-z]{${COSMETIC_KINDS.length}})([hl])([A-Z0-9 -]{0,8})$`);

export function plateError(plate: string): string | undefined {
  if (!PLATE_PATTERN.test(plate)) return "Use 2–8 letters, digits, spaces or hyphens.";
  if (UK_PLATE.test(plate)) return "That looks like a real number plate. Make up your own.";
  if (isOffensiveName(plate)) return "Pick a different plate.";
  return undefined;
}

export function cabBody(car: CarId, body: CabBody | undefined): CabBody {
  return car === "cabbie" && body === "london" ? "london" : "hackney";
}

export function cabBuild(
  car: CarId,
  body: CabBody,
  cosmetics: CosmeticLoadout,
  plate: string | undefined,
): CabBuild {
  const shape = cabBody(car, body);
  const kept: CosmeticLoadout = {};
  for (const kind of COSMETIC_KINDS) {
    const id = cosmetics[kind];
    if (!id || COSMETICS[id]?.kind !== kind || !fitsCar(id, car)) continue;
    if (shape === "london" && !LONDON_KINDS.includes(kind)) continue;
    kept[kind] = id;
  }
  return { body: shape, cosmetics: kept, plate };
}

export function encodeBuild({ body, cosmetics, plate }: CabBuild): string {
  const slots = COSMETIC_KINDS.map((kind) => {
    const id = cosmetics[kind];
    return id ? (KIND_ITEMS[kind].indexOf(id) + 1).toString(BASE) : "0";
  }).join("");
  return `${slots}${BODY_CODES[body]}${plate ?? ""}`;
}

function decodeBuild(text: string): CabBuild {
  const [, slots = "", code, plate = ""] = BUILD_PATTERN.exec(text) ?? [];
  const cosmetics: CosmeticLoadout = {};
  COSMETIC_KINDS.forEach((kind, index) => {
    const id = KIND_ITEMS[kind][parseInt(slots[index] ?? "0", BASE) - 1];
    if (id) cosmetics[kind] = id;
  });
  return {
    body: code === BODY_CODES.london ? "london" : "hackney",
    cosmetics,
    plate: plate && !plateError(plate) ? plate : undefined,
  };
}

export const cabBuildSchema = z.string().regex(BUILD_PATTERN).transform(decodeBuild);
