import {
  HOUSE_CREATIVES,
  houseCreativeFor,
  isSellYourAd,
  type AdSlotKind,
  type CreativeCatalog,
} from "@taxiworld/shared";

export function drawnCreative(
  kind: AdSlotKind,
  slotId: number,
  assigned: string,
  houseOnly: boolean,
  catalog: CreativeCatalog = HOUSE_CREATIVES,
): string {
  if (!houseOnly || assigned === "") return assigned;
  if (catalog[kind].includes(assigned) && !isSellYourAd(assigned)) return assigned;
  return houseCreativeFor(kind, slotId, catalog) ?? "";
}
