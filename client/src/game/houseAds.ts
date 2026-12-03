import {
  HOUSE_CREATIVES,
  houseCreativeFor,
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
  if (!houseOnly || assigned === "" || catalog[kind].includes(assigned)) return assigned;
  return houseCreativeFor(kind, slotId, catalog) ?? "";
}
