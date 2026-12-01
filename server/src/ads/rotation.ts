import {
  AD_MAX_ADVERTISER_SHARE,
  AD_SLOT_KINDS,
  marketOf,
  type AdAssignment,
  type AdSlot,
  type AdSlotKind,
  type CityId,
} from "@taxiworld/shared";
import type { ServableCampaign } from "./types.ts";

export type CreativeCatalog = Readonly<Record<AdSlotKind, readonly string[]>>;

export interface AdSelection {
  ads: AdAssignment[];
  campaignBySlot: Map<number, string>;
}

export function selectAds(
  slots: readonly AdSlot[],
  campaigns: readonly ServableCampaign[],
  house: CreativeCatalog,
  map: CityId,
  round: number,
): AdSelection {
  const market = marketOf(map);
  const eligible = campaigns
    .filter((campaign) => campaign.markets.length === 0 || campaign.markets.includes(market))
    .sort((a, b) => compareIds(a.id, b.id));
  const resolved: (AdAssignment | undefined)[] = new Array(slots.length);
  const campaignBySlot = new Map<number, string>();

  for (const kind of AD_SLOT_KINDS) {
    const indexes = slots
      .flatMap((slot, index) => (slot.kind === kind ? [index] : []))
      .sort((a, b) => slots[a]!.id - slots[b]!.id);
    const cap = Math.max(1, Math.floor(indexes.length * AD_MAX_ADVERTISER_SHARE));
    const usage = new Map<string, number>();

    for (const index of indexes) {
      const slot = slots[index]!;
      const candidates = eligible.filter(
        (campaign) =>
          campaign.creatives[kind].length > 0 && (usage.get(campaign.advertiserId) ?? 0) < cap,
      );
      if (candidates.length === 0) {
        const list = house[kind];
        if (list.length > 0) resolved[index] = [slot.id, list[(slot.id + round) % list.length]!];
        continue;
      }
      const picked = pickByCpm(candidates, unitOf(`${map}:${round}:${slot.id}`));
      const list = picked.creatives[kind];
      usage.set(picked.advertiserId, (usage.get(picked.advertiserId) ?? 0) + 1);
      campaignBySlot.set(slot.id, picked.id);
      resolved[index] = [slot.id, list[(slot.id + round) % list.length]!];
    }
  }

  return {
    ads: resolved.filter((assignment): assignment is AdAssignment => assignment !== undefined),
    campaignBySlot,
  };
}

export function changedAds(
  previous: readonly AdAssignment[],
  next: readonly AdAssignment[],
): AdAssignment[] {
  const previousBySlot = new Map(previous);
  return next.filter(([slotId, creativeId]) => previousBySlot.get(slotId) !== creativeId);
}

function pickByCpm(candidates: readonly ServableCampaign[], unit: number): ServableCampaign {
  const total = candidates.reduce((sum, campaign) => sum + campaign.cpmPence, 0);
  let remaining = unit * total;
  for (const campaign of candidates) {
    if (remaining < campaign.cpmPence) return campaign;
    remaining -= campaign.cpmPence;
  }
  return candidates[candidates.length - 1]!;
}

function unitOf(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 2 ** 32;
}

function compareIds(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
