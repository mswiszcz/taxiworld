import {
  PARODY_CREATIVES,
  houseCreativeFor,
  type AdSlotKind,
  type CreativeCatalog,
} from "@taxiworld/shared";
import type { Billboards } from "../platform/platform.ts";

export function drawnCreative(
  kind: AdSlotKind,
  slotId: number,
  assigned: string,
  billboards: Billboards,
  parodies: CreativeCatalog = PARODY_CREATIVES,
): string {
  if (billboards === "paid") return assigned;
  return houseCreativeFor(kind, slotId, parodies) ?? "";
}
