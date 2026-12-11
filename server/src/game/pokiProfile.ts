import {
  COSMETICS,
  GUEST_NAME_PATTERN,
  TUNING_PARTS,
  cabBody,
  encodePersona,
  fitsCar,
  isCar,
  isOffensiveName,
  isPartSlot,
  isPersonaItem,
  isShopItemId,
  isTuningPart,
  plateError,
  type CabBody,
  type CarId,
  type CosmeticId,
  type CosmeticLoadout,
  type PartSlot,
  type Persona,
  type PokiHelloProfile,
  type PokiShiftUpdate,
  type StyleKind,
  type TuningLoadout,
  type TuningSlot,
} from "@taxiworld/shared";
import { PARTY } from "@taxiworld/shared";
import type { CabProfile } from "./cab.ts";
import type { PartyRecord } from "./partyStore.ts";
import type { Loadout } from "./progress.ts";

export function sanitizePokiLoadout(raw: PokiShiftUpdate["loadout"], car: CarId): Loadout {
  const tuning: TuningLoadout = {};
  for (const [slot, item] of Object.entries(raw.tuning)) {
    if (!isShopItemId(item) || !isTuningPart(item)) continue;
    if (TUNING_PARTS[item].slot === (slot as TuningSlot)) {
      tuning[TUNING_PARTS[item].slot] = item;
    }
  }

  const cosmetics: CosmeticLoadout = {};
  for (const [kind, item] of Object.entries(raw.cosmetics)) {
    if (!isShopItemId(item) || isTuningPart(item) || isPersonaItem(item) || isCar(item)) continue;
    const spec = COSMETICS[item];
    if (spec.kind !== kind) continue;
    if (isPartSlot(spec.kind) && !fitsCar(item as CosmeticId, car)) continue;
    cosmetics[spec.kind as StyleKind | PartSlot] = item as CosmeticId;
  }

  const plate = raw.plate && !plateError(raw.plate) ? raw.plate : undefined;
  return { tuning, cosmetics, ...(plate ? { plate } : {}) };
}

export function sanitizePokiProfile(
  profile: PokiHelloProfile,
  car: CarId,
  persona: Persona,
  bodyInput: CabBody | undefined,
): CabProfile | null {
  if (!GUEST_NAME_PATTERN.test(profile.name) || isOffensiveName(profile.name)) {
    return null;
  }
  return {
    id: profile.id,
    name: profile.name,
    guest: true,
    bot: false,
    platform: "poki",
    car,
    persona: encodePersona(persona),
    body: cabBody(car, bodyInput),
    loadout: sanitizePokiLoadout(profile.loadout, car),
    passport: profile.passport,
    rep: profile.rep,
    ...(profile.firstShiftEligible && { firstShiftEligible: true }),
    ...(profile.coinBoostShifts > 0 && { coinBoostShifts: profile.coinBoostShifts }),
    ...(profile.startItem && { startItem: profile.startItem }),
    ...(profile.testDrive && { testDrive: true }),
    ...(profile.hotShiftMedals && { hotShiftMedals: profile.hotShiftMedals }),
  };
}

export function applyPokiShiftUpdate(base: CabProfile, update: PokiShiftUpdate): CabProfile {
  return {
    ...base,
    loadout: sanitizePokiLoadout(update.loadout, base.car),
    passport: update.passport,
    rep: update.rep,
    firstShiftEligible: update.firstShiftEligible,
    coinBoostShifts: update.coinBoostShifts,
    startItem: update.startItem,
    ...(update.hotShiftMedals && { hotShiftMedals: update.hotShiftMedals }),
    ...(update.testDrive ? { testDrive: true } : { testDrive: false }),
  };
}

interface StoredParty {
  record: PartyRecord;
  expiresAt: number;
}

/** Single-node in-memory drop-in replacement for PartyStore when REDIS_URL is absent in lean mode. */
export class InMemoryPartyStore {
  private readonly records = new Map<string, StoredParty>();

  constructor(private readonly now: () => number = Date.now) {}

  async create(record: PartyRecord): Promise<boolean> {
    this.prune(record.code);
    if (this.records.has(record.code)) return false;
    await this.save(record);
    return true;
  }

  async save(record: PartyRecord): Promise<void> {
    this.records.set(record.code, {
      record: structuredClone(record),
      expiresAt: this.now() + PARTY.expirySeconds * 1000,
    });
  }

  async touch(code: string): Promise<void> {
    const entry = this.records.get(code);
    if (!entry) return;
    entry.expiresAt = this.now() + PARTY.expirySeconds * 1000;
  }

  async load(code: string): Promise<PartyRecord | null> {
    this.prune(code);
    const entry = this.records.get(code);
    return entry ? structuredClone(entry.record) : null;
  }

  private prune(code: string): void {
    const entry = this.records.get(code);
    if (entry && entry.expiresAt <= this.now()) this.records.delete(code);
  }
}
