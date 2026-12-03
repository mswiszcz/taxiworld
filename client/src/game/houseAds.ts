import {
  HOUSE_CREATIVES,
  PARODY_CREATIVES,
  houseCreativeFor,
  isSellYourAd,
  type AdSlotKind,
  type CreativeCatalog,
} from "@taxiworld/shared";
import type { Billboards } from "../platform/platform.ts";

const CATALOGS: Readonly<Record<Exclude<Billboards, "paid">, CreativeCatalog>> = {
  house: HOUSE_CREATIVES,
  parody: PARODY_CREATIVES,
};

export function drawnCreative(
  kind: AdSlotKind,
  slotId: number,
  assigned: string,
  billboards: Billboards,
  catalog?: CreativeCatalog,
): string {
  if (billboards === "paid") return assigned;
  const creatives = catalog ?? CATALOGS[billboards];
  if (billboards === "parody") return houseCreativeFor(kind, slotId, creatives) ?? "";
  if (assigned === "") return "";
  if (creatives[kind].includes(assigned) && !isSellYourAd(assigned)) return assigned;
  return houseCreativeFor(kind, slotId, creatives) ?? "";
}
