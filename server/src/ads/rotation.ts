import type { AdAssignment, AdSlot, AdSlotKind } from "@taxiworld/shared";

export type CreativeCatalog = Readonly<Record<AdSlotKind, readonly string[]>>;

export function assignAds(
  slots: readonly AdSlot[],
  creatives: CreativeCatalog,
  round: number,
): AdAssignment[] {
  const assignments: AdAssignment[] = [];
  for (const slot of slots) {
    const list = creatives[slot.kind];
    if (list.length === 0) continue;
    const index = (((slot.id + round) % list.length) + list.length) % list.length;
    assignments.push([slot.id, list[index]!]);
  }
  return assignments;
}

export function changedAds(
  previous: readonly AdAssignment[],
  next: readonly AdAssignment[],
): AdAssignment[] {
  const previousBySlot = new Map(previous);
  return next.filter(([slotId, creativeId]) => previousBySlot.get(slotId) !== creativeId);
}
