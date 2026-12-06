import {
  CAR_IDS,
  COSMETICS,
  TUNING_PARTS,
  isCar,
  isPersonaPiece,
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
import { inTransaction } from "./transaction.ts";
import { WalletRepository } from "./wallet.ts";

export type BuyResult = "bought" | "owned" | "poor";
export type EquipTarget =
  { car: CarId; slot: TuningSlot } | { car: CarId; part: PartSlot } | { kind: StyleKind };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    !isPersonaPiece(item) &&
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

  constructor(private readonly pool: Pool) {
    this.wallet = new WalletRepository(pool);
  }

  async load(ownerId: string, guest: boolean, car: CarId): Promise<AccountLoadout> {
    if (guest || !UUID.test(ownerId)) {
      return { loadout: { tuning: {}, cosmetics: {} }, owned: new Set() };
    }
    const [owned, tuning, cosmetics, parts, plate] = await Promise.all([
      this.owned(ownerId),
      this.tuning(ownerId),
      this.cosmetics(ownerId),
      this.parts(ownerId),
      this.plate(ownerId),
    ]);
    return {
      loadout: { tuning: tuning[car], cosmetics: { ...cosmetics, ...parts[car] }, plate },
      owned: new Set(owned),
    };
  }

  async state(ownerId: string, guest: boolean): Promise<ShopState> {
    const balance = await this.wallet.balance(ownerId);
    if (guest) {
      return {
        balance,
        owned: [],
        tuning: perCar(),
        cosmetics: {},
        parts: perCar(),
        plate: null,
        persona: null,
      };
    }
    const [owned, tuning, cosmetics, parts, plate, persona] = await Promise.all([
      this.owned(ownerId),
      this.tuning(ownerId),
      this.cosmetics(ownerId),
      this.parts(ownerId),
      this.plate(ownerId),
      this.persona(ownerId),
    ]);
    return { balance, owned, tuning, cosmetics, parts, plate: plate ?? null, persona };
  }

  async owned(userId: string): Promise<ShopItemId[]> {
    const { rows } = await this.pool.query<{ item: string }>(
      "SELECT item FROM inventory WHERE user_id = $1 ORDER BY acquired_at, item",
      [userId],
    );
    return rows.map((row) => row.item).filter(isShopItemId);
  }

  async owns(userId: string, item: ShopItemId): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      "SELECT 1 FROM inventory WHERE user_id = $1 AND item = $2",
      [userId, item],
    );
    return (rowCount ?? 0) > 0;
  }

  async buy(userId: string, item: ShopItemId): Promise<BuyResult> {
    try {
      await inTransaction(this.pool, async (client) => {
        const inserted = await client.query(
          "INSERT INTO inventory (user_id, item) VALUES ($1, $2) ON CONFLICT DO NOTHING",
          [userId, item],
        );
        if (inserted.rowCount === 0) throw new BuyRejected("owned");
        if (!(await this.wallet.spend(client, userId, shopPrice(item), "buy", item))) {
          throw new BuyRejected("poor");
        }
      });
      return "bought";
    } catch (error) {
      if (error instanceof BuyRejected) return error.result;
      throw error;
    }
  }

  async equipTuning(userId: string, car: CarId, item: TuningPartId): Promise<void> {
    await this.pool.query(
      `INSERT INTO equipped_tuning (user_id, car, slot, item) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, car, slot) DO UPDATE SET item = EXCLUDED.item`,
      [userId, car, TUNING_PARTS[item].slot, item],
    );
  }

  async equipPart(userId: string, car: CarId, item: CosmeticId): Promise<void> {
    await this.pool.query(
      `INSERT INTO equipped_parts (user_id, car, slot, item) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, car, slot) DO UPDATE SET item = EXCLUDED.item`,
      [userId, car, COSMETICS[item].kind, item],
    );
  }

  async equipCosmetic(userId: string, item: CosmeticId): Promise<void> {
    await this.pool.query(
      `INSERT INTO equipped_cosmetics (user_id, kind, item) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, kind) DO UPDATE SET item = EXCLUDED.item`,
      [userId, COSMETICS[item].kind, item],
    );
  }

  async setPlate(userId: string, plate: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO cab_plates (user_id, plate) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET plate = EXCLUDED.plate`,
      [userId, plate],
    );
  }

  async setPersona(userId: string, persona: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO personas (user_id, persona) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET persona = EXCLUDED.persona, updated_at = now()`,
      [userId, persona],
    );
  }

  async unequip(userId: string, target: EquipTarget): Promise<void> {
    if ("kind" in target) {
      await this.pool.query("DELETE FROM equipped_cosmetics WHERE user_id = $1 AND kind = $2", [
        userId,
        target.kind,
      ]);
      return;
    }
    if ("part" in target) {
      await this.pool.query(
        "DELETE FROM equipped_parts WHERE user_id = $1 AND car = $2 AND slot = $3",
        [userId, target.car, target.part],
      );
      return;
    }
    await this.pool.query(
      "DELETE FROM equipped_tuning WHERE user_id = $1 AND car = $2 AND slot = $3",
      [userId, target.car, target.slot],
    );
  }

  private async tuning(userId: string): Promise<Record<CarId, TuningLoadout>> {
    const { rows } = await this.pool.query<{ car: string; slot: TuningSlot; item: string }>(
      "SELECT car, slot, item FROM equipped_tuning WHERE user_id = $1",
      [userId],
    );
    const tuning = perCar<TuningLoadout>();
    for (const row of rows) {
      const part = tuningPartFor(row.slot, row.item);
      if (part && row.car in tuning) tuning[row.car as CarId][row.slot] = part;
    }
    return tuning;
  }

  private async cosmetics(userId: string): Promise<StyleLoadout> {
    const { rows } = await this.pool.query<{ kind: StyleKind; item: string }>(
      "SELECT kind, item FROM equipped_cosmetics WHERE user_id = $1",
      [userId],
    );
    const cosmetics: StyleLoadout = {};
    for (const row of rows) {
      const cosmetic = cosmeticFor(row.kind, row.item);
      if (cosmetic) cosmetics[row.kind] = cosmetic;
    }
    return cosmetics;
  }

  private async parts(userId: string): Promise<Record<CarId, PartLoadout>> {
    const { rows } = await this.pool.query<{ car: string; slot: PartSlot; item: string }>(
      "SELECT car, slot, item FROM equipped_parts WHERE user_id = $1",
      [userId],
    );
    const parts = perCar<PartLoadout>();
    for (const row of rows) {
      const part = cosmeticFor(row.slot, row.item);
      if (part && row.car in parts) parts[row.car as CarId][row.slot] = part;
    }
    return parts;
  }

  private async plate(userId: string): Promise<string | undefined> {
    const { rows } = await this.pool.query<{ plate: string }>(
      "SELECT plate FROM cab_plates WHERE user_id = $1",
      [userId],
    );
    const plate = rows[0]?.plate;
    return plate && !plateError(plate) ? plate : undefined;
  }

  private async persona(userId: string): Promise<string | null> {
    const { rows } = await this.pool.query<{ persona: string }>(
      "SELECT persona FROM personas WHERE user_id = $1",
      [userId],
    );
    return rows[0]?.persona ?? null;
  }
}
