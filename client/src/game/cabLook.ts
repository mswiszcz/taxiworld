import { COSMETICS, type CosmeticKind, type CosmeticLoadout } from "@taxiworld/shared";

export const HORN_VARIANTS = ["classic", "bugle", "duck", "bus", "foghorn"] as const;
export type HornVariant = (typeof HORN_VARIANTS)[number];

export interface CabLook {
  paint: string | undefined;
  roofSign: string | undefined;
  trail: string | undefined;
  outfit: string | undefined;
  horn: HornVariant;
}

export const DEFAULT_LOOK: CabLook = {
  paint: undefined,
  roofSign: undefined,
  trail: undefined,
  outfit: undefined,
  horn: "classic",
};

function equipped(loadout: CosmeticLoadout, kind: CosmeticKind): string | undefined {
  const id = loadout[kind];
  const cosmetic = id === undefined ? undefined : COSMETICS[id];
  return cosmetic?.kind === kind ? cosmetic.value : undefined;
}

function hornVariant(value: string | undefined): HornVariant {
  return HORN_VARIANTS.find((variant) => variant === value) ?? "classic";
}

export function cabLook(loadout: CosmeticLoadout | undefined): CabLook {
  if (!loadout) return DEFAULT_LOOK;
  return {
    paint: equipped(loadout, "paint"),
    roofSign: equipped(loadout, "roofSign"),
    trail: equipped(loadout, "trail"),
    outfit: equipped(loadout, "outfit"),
    horn: hornVariant(equipped(loadout, "horn")),
  };
}

export function bodyLookKey(look: CabLook): string {
  return [look.paint, look.roofSign, look.outfit].map((value) => value ?? "").join("|");
}
