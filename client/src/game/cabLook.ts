import {
  COSMETICS,
  PAINT_FINISHES,
  PART_SLOTS,
  type CabBody,
  type CabBuild,
  type CosmeticKind,
  type CosmeticLoadout,
  type PaintFinish,
  type PartSlot,
} from "@taxiworld/shared";

export const HORN_VARIANTS = [
  "classic",
  "bugle",
  "duck",
  "bus",
  "foghorn",
  "chime",
  "tuk",
] as const;
export type HornVariant = (typeof HORN_VARIANTS)[number];

export const DECAL_DESIGNS = [
  "checker",
  "racing",
  "twin",
  "speed",
  "flames",
  "number",
  "bolt",
  "chevron",
  "sweep",
  "flag",
  "finish",
  "stars",
] as const;
export type DecalDesign = (typeof DECAL_DESIGNS)[number];

export interface Decal {
  design: DecalDesign;
  color: string;
}

export const WRAP_DESIGNS = [
  "mwHero",
  "inferno",
  "dragon",
  "razor",
  "graffiti",
  "hexCarbon",
  "voltage",
  "crownApex",
] as const;
export type WrapDesign = (typeof WRAP_DESIGNS)[number];

export interface WrapDecal {
  design: WrapDesign;
  color: string;
}

export interface CabLook {
  body: CabBody;
  paint: string | undefined;
  finish: PaintFinish;
  roofSign: string | undefined;
  trail: string | undefined;
  horn: HornVariant;
  windowTint: string | undefined;
  lightTint: string | undefined;
  underglow: string | undefined;
  rimPaint: string | undefined;
  caliper: string | undefined;
  decalColor: string | undefined;
  decalWrap: WrapDecal | undefined;
  decals: readonly Decal[];
  parts: Readonly<Record<PartSlot, number>>;
  plate: string | undefined;
  plateBg: string | undefined;
  plateBorder: string | undefined;
}

const STOCK_PARTS = Object.fromEntries(PART_SLOTS.map((slot) => [slot, 0])) as Record<
  PartSlot,
  number
>;
const STOCK_BAND: Decal = { design: "checker", color: "#1b1b1f" };
const DEFAULT_DECAL_COLOR = "#f5f7fa";
const BAND_DESIGNS = ["checker", "racing", "chevron"] as const satisfies readonly DecalDesign[];
const DECAL_KINDS = ["decalStripe", "decalGraphic"] as const;
const UNBAKED = new Set([
  "trail",
  "horn",
  "plate",
  "plateBg",
  "plateBorder",
  "windowTint",
  "underglow",
]);
export const LONDON_PAINT = "#1b1b1f";

export const DEFAULT_LOOK: CabLook = {
  body: "hackney",
  paint: undefined,
  finish: "gloss",
  roofSign: undefined,
  trail: undefined,
  horn: "classic",
  windowTint: undefined,
  lightTint: undefined,
  underglow: undefined,
  rimPaint: undefined,
  caliper: undefined,
  decalColor: undefined,
  decalWrap: undefined,
  decals: [STOCK_BAND],
  parts: STOCK_PARTS,
  plate: undefined,
  plateBg: undefined,
  plateBorder: undefined,
};

function equipped(loadout: CosmeticLoadout, kind: CosmeticKind): string | undefined {
  const id = loadout[kind];
  const cosmetic = id === undefined ? undefined : COSMETICS[id];
  return cosmetic?.kind === kind ? cosmetic.value : undefined;
}

function oneOf<T extends string>(options: readonly T[], value: string | undefined): T | undefined {
  return options.find((option) => option === value);
}

function decal(value: string | undefined, tint: string | undefined): Decal | undefined {
  const [design, color] = value?.split(":") ?? [];
  const known = oneOf(DECAL_DESIGNS, design);
  return known && { design: known, color: tint ?? color ?? DEFAULT_DECAL_COLOR };
}

function wrapDecal(value: string | undefined, tint: string | undefined): WrapDecal | undefined {
  const [design, color] = value?.split(":") ?? [];
  const known = oneOf(WRAP_DESIGNS, design);
  return known && { design: known, color: tint ?? color ?? DEFAULT_DECAL_COLOR };
}

function bandOf(value: string | undefined, tint: string | undefined): Decal | undefined {
  if (value === "off") return undefined;
  return {
    design: oneOf(BAND_DESIGNS, value) ?? STOCK_BAND.design,
    color: tint ?? STOCK_BAND.color,
  };
}

export function cabLook(build: CabBuild | undefined): CabLook {
  if (!build) return DEFAULT_LOOK;
  const { cosmetics } = build;
  const london = build.body === "london";
  const parts = { ...STOCK_PARTS };
  for (const slot of PART_SLOTS) parts[slot] = Number(equipped(cosmetics, slot) ?? 0);
  const decalColor = london ? undefined : equipped(cosmetics, "decalColor");
  const decals = [
    bandOf(equipped(cosmetics, "decalBand"), decalColor),
    ...DECAL_KINDS.map((kind) => decal(equipped(cosmetics, kind), decalColor)),
  ].filter((item): item is Decal => item !== undefined);
  return {
    body: build.body,
    paint: london ? LONDON_PAINT : equipped(cosmetics, "paint"),
    finish: oneOf(PAINT_FINISHES, equipped(cosmetics, "finish")) ?? "gloss",
    roofSign: equipped(cosmetics, "roofSign"),
    trail: equipped(cosmetics, "trail"),
    horn: oneOf(HORN_VARIANTS, equipped(cosmetics, "horn")) ?? "classic",
    windowTint: equipped(cosmetics, "windowTint"),
    lightTint: equipped(cosmetics, "lightTint"),
    underglow: equipped(cosmetics, "underglow"),
    rimPaint: equipped(cosmetics, "rimPaint"),
    caliper: equipped(cosmetics, "caliper"),
    decalColor,
    decalWrap: london ? undefined : wrapDecal(equipped(cosmetics, "decalWrap"), decalColor),
    decals: london ? [] : decals,
    parts,
    plate: build.plate,
    plateBg: equipped(cosmetics, "plateBg"),
    plateBorder: equipped(cosmetics, "plateBorder"),
  };
}

const BAKED_FINISHES = new Set<PaintFinish>(["pearl", "chrome", "carbon", "chameleon"]);

export function bodyLookKey(look: CabLook): string {
  return JSON.stringify(look, (key, value: unknown) => {
    if (key === "finish") {
      return BAKED_FINISHES.has(value as PaintFinish) ? value : undefined;
    }
    return UNBAKED.has(key) ? undefined : value;
  });
}

export function paintOnlyLook(look: CabLook): CabLook {
  return {
    ...DEFAULT_LOOK,
    body: look.body,
    paint: look.paint,
    finish: look.finish,
    decals: look.body === "london" ? [] : DEFAULT_LOOK.decals,
  };
}
