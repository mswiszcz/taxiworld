import {
  CAR_IDS,
  COSMETICS,
  TUNING_PARTS,
  isCar,
  isPersonaItem,
  isShopItemId,
  isTuningPart,
  plateError,
  shopPrice,
  type CarId,
  type CosmeticId,
  type CosmeticKind,
  type PartLoadout,
  type PartSlot,
  type ShopItemId,
  type ShopState,
  type StyleKind,
  type StyleLoadout,
  type TuningLoadout,
  type TuningPartId,
  type TuningSlot,
} from "@taxiworld/shared";
import type { Pool } from "pg";
import type { AccountLoadout, LoadoutSource } from "../game/progress.ts";
import { inTransaction, lockOwner, type Queryable } from "./transaction.ts";
import { ProgressionRepository } from "./progression.ts";
import { WalletRepository } from "./wallet.ts";

export type BuyResult = "bought" | "owned" | "poor";
export type EquipTarget =
  | { car: CarId; slot: TuningSlot }
  | { car: CarId; part: PartSlot }
  | { car: CarId; kind: StyleKind };

class BuyRejected extends Error {
  constructor(readonly result: Exclude<BuyResult, "bought">) {
    super(result);
  }
}

function tuningPartFor(slot: string, item: string): TuningPartId | null {
  return isShopItemId(item) && isTuningPart(item) && TUNING_PARTS[item].slot === slot ? item : null;
}

function cosmeticFor(kind: CosmeticKind, item: string): CosmeticId | null {
  return isShopItemId(item) &&
    !isTuningPart(item) &&
    !isPersonaItem(item) &&
    !isCar(item) &&
    COSMETICS[item].kind === kind
    ? item
    : null;
}

function perCar<T>(): Record<CarId, T> {
  return Object.fromEntries(CAR_IDS.map((car) => [car, {}])) as Record<CarId, T>;
}

export class LoadoutRepository implements LoadoutSource {
  private readonly wallet: WalletRepository;
  private readonly progression: ProgressionRepository;

  constructor(private readonly pool: Pool) {
    this.wallet = new WalletRepository(pool);
    this.progression = new ProgressionRepository(pool);
  }

  async load(ownerId: string, car: CarId): Promise<AccountLoadout> {
    const [owned, tuning, cosmetics, parts, plate, progress] = await Promise.all([
      this.owned(ownerId),
      this.tuning(ownerId),
      this.cosmetics(ownerId),
      this.parts(ownerId),
      this.plate(ownerId),
      this.progression.load(ownerId),
    ]);
    return {
      loadout: { tuning: tuning[car], cosmetics: { ...cosmetics[car], ...parts[car] }, plate },
      owned: new Set(owned),
      rep: progress.rep,
    };
  }

  async state(ownerId: string): Promise<ShopState> {
    const [balance, owned, tuning, cosmetics, parts, plate, persona, progress] = await Promise.all([
      this.wallet.balance(ownerId),
      this.owned(ownerId),
      this.tuning(ownerId),
      this.cosmetics(ownerId),
      this.parts(ownerId),
      this.plate(ownerId),
      this.persona(ownerId),
      this.progression.load(ownerId),
    ]);
    return { balance, owned, tuning, cosmetics, parts, plate: plate ?? null, persona, progress };
  }

  async owned(ownerId: string): Promise<ShopItemId[]> {
    const { rows } = await this.pool.query<{ item: string }>(
      "SELECT item FROM inventory WHERE owner_id = $1 ORDER BY acquired_at, item",
      [ownerId],
    );
    return rows.map((row) => row.item).filter(isShopItemId);
  }

  async owns(ownerId: string, item: ShopItemId): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      "SELECT 1 FROM inventory WHERE owner_id = $1 AND item = $2",
      [ownerId, item],
    );
    return (rowCount ?? 0) > 0;
  }

  async buy(ownerId: string, item: ShopItemId): Promise<BuyResult> {
    try {
      await inTransaction(this.pool, async (client) => {
        await lockOwner(client, ownerId);
        const inserted = await client.query(
          "INSERT INTO inventory (owner_id, item) VALUES ($1, $2) ON CONFLICT DO NOTHING",
          [ownerId, item],
        );
        if (inserted.rowCount === 0) throw new BuyRejected("owned");
        if (!(await this.wallet.spend(client, ownerId, shopPrice(item), "buy", item))) {
          throw new BuyRejected("poor");
        }
      });
      return "bought";
    } catch (error) {
      if (error instanceof BuyRejected) return error.result;
      throw error;
    }
  }

  async equipTuning(ownerId: string, car: CarId, item: TuningPartId): Promise<void> {
    await this.pool.query(
      `INSERT INTO equipped_tuning (owner_id, car, slot, item) VALUES ($1, $2, $3, $4)
       ON CONFLICT (owner_id, car, slot) DO UPDATE SET item = EXCLUDED.item`,
      [ownerId, car, TUNING_PARTS[item].slot, item],
    );
  }

  async equipPart(ownerId: string, car: CarId, item: CosmeticId): Promise<void> {
    await this.pool.query(
      `INSERT INTO equipped_parts (owner_id, car, slot, item) VALUES ($1, $2, $3, $4)
       ON CONFLICT (owner_id, car, slot) DO UPDATE SET item = EXCLUDED.item`,
      [ownerId, car, COSMETICS[item].kind, item],
    );
  }

  async equipCosmetic(ownerId: string, car: CarId, item: CosmeticId): Promise<void> {
    await this.pool.query(
      `INSERT INTO equipped_cosmetics (owner_id, car, kind, item) VALUES ($1, $2, $3, $4)
       ON CONFLICT (owner_id, car, kind) DO UPDATE SET item = EXCLUDED.item`,
      [ownerId, car, COSMETICS[item].kind, item],
    );
  }

  async setPlate(ownerId: string, plate: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO cab_plates (owner_id, plate) VALUES ($1, $2)
       ON CONFLICT (owner_id) DO UPDATE SET plate = EXCLUDED.plate`,
      [ownerId, plate],
    );
  }

  async setPersona(ownerId: string, persona: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO personas (owner_id, persona) VALUES ($1, $2)
       ON CONFLICT (owner_id) DO UPDATE SET persona = EXCLUDED.persona, updated_at = now()`,
      [ownerId, persona],
    );
  }

  async unequip(ownerId: string, target: EquipTarget): Promise<void> {
    if ("kind" in target) {
      await this.pool.query(
        "DELETE FROM equipped_cosmetics WHERE owner_id = $1 AND car = $2 AND kind = $3",
        [ownerId, target.car, target.kind],
      );
      return;
    }
    if ("part" in target) {
      await this.pool.query(
        "DELETE FROM equipped_parts WHERE owner_id = $1 AND car = $2 AND slot = $3",
        [ownerId, target.car, target.part],
      );
      return;
    }
    await this.pool.query(
      "DELETE FROM equipped_tuning WHERE owner_id = $1 AND car = $2 AND slot = $3",
      [ownerId, target.car, target.slot],
    );
  }

  async transferOwner(client: Queryable, guestId: string, userId: string): Promise<void> {
    await client.query(
      `INSERT INTO inventory (owner_id, item, acquired_at)
       SELECT $2, item, acquired_at FROM inventory WHERE owner_id = $1
       ON CONFLICT DO NOTHING`,
      [guestId, userId],
    );
    await client.query("DELETE FROM inventory WHERE owner_id = $1", [guestId]);
    await client.query(
      `INSERT INTO equipped_tuning (owner_id, car, slot, item)
       SELECT $2, car, slot, item FROM equipped_tuning WHERE owner_id = $1
       ON CONFLICT DO NOTHING`,
      [guestId, userId],
    );
    await client.query("DELETE FROM equipped_tuning WHERE owner_id = $1", [guestId]);
    await client.query(
      `INSERT INTO equipped_cosmetics (owner_id, car, kind, item)
       SELECT $2, car, kind, item FROM equipped_cosmetics WHERE owner_id = $1
       ON CONFLICT DO NOTHING`,
      [guestId, userId],
    );
    await client.query("DELETE FROM equipped_cosmetics WHERE owner_id = $1", [guestId]);
    await client.query(
      `INSERT INTO equipped_parts (owner_id, car, slot, item)
       SELECT $2, car, slot, item FROM equipped_parts WHERE owner_id = $1
       ON CONFLICT DO NOTHING`,
      [guestId, userId],
    );
    await client.query("DELETE FROM equipped_parts WHERE owner_id = $1", [guestId]);
    await client.query(
      `INSERT INTO cab_plates (owner_id, plate)
       SELECT $2, plate FROM cab_plates WHERE owner_id = $1
       ON CONFLICT DO NOTHING`,
      [guestId, userId],
    );
    await client.query("DELETE FROM cab_plates WHERE owner_id = $1", [guestId]);
    await client.query(
      `INSERT INTO personas (owner_id, persona, updated_at)
       SELECT $2, persona, updated_at FROM personas WHERE owner_id = $1
       ON CONFLICT DO NOTHING`,
      [guestId, userId],
    );
    await client.query("DELETE FROM personas WHERE owner_id = $1", [guestId]);
  }

  private async tuning(ownerId: string): Promise<Record<CarId, TuningLoadout>> {
    const { rows } = await this.pool.query<{ car: string; slot: TuningSlot; item: string }>(
      "SELECT car, slot, item FROM equipped_tuning WHERE owner_id = $1",
      [ownerId],
    );
    const tuning = perCar<TuningLoadout>();
    for (const row of rows) {
      const part = tuningPartFor(row.slot, row.item);
      if (part && row.car in tuning) tuning[row.car as CarId][row.slot] = part;
    }
    return tuning;
  }

  private async cosmetics(ownerId: string): Promise<Record<CarId, StyleLoadout>> {
    const { rows } = await this.pool.query<{ car: string; kind: StyleKind; item: string }>(
      "SELECT car, kind, item FROM equipped_cosmetics WHERE owner_id = $1",
      [ownerId],
    );
    const cosmetics = perCar<StyleLoadout>();
    for (const row of rows) {
      const cosmetic = cosmeticFor(row.kind, row.item);
      if (cosmetic && row.car in cosmetics) cosmetics[row.car as CarId][row.kind] = cosmetic;
    }
    return cosmetics;
  }

  private async parts(ownerId: string): Promise<Record<CarId, PartLoadout>> {
    const { rows } = await this.pool.query<{ car: string; slot: PartSlot; item: string }>(
      "SELECT car, slot, item FROM equipped_parts WHERE owner_id = $1",
      [ownerId],
    );
    const parts = perCar<PartLoadout>();
    for (const row of rows) {
      const part = cosmeticFor(row.slot, row.item);
      if (part && row.car in parts) parts[row.car as CarId][row.slot] = part;
    }
    return parts;
  }

  private async plate(ownerId: string): Promise<string | undefined> {
    const { rows } = await this.pool.query<{ plate: string }>(
      "SELECT plate FROM cab_plates WHERE owner_id = $1",
      [ownerId],
    );
    const plate = rows[0]?.plate;
    return plate && !plateError(plate) ? plate : undefined;
  }

  private async persona(ownerId: string): Promise<string | null> {
    const { rows } = await this.pool.query<{ persona: string }>(
      "SELECT persona FROM personas WHERE owner_id = $1",
      [ownerId],
    );
    return rows[0]?.persona ?? null;
  }
}
