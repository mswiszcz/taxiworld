import {
  CAR_IDS,
  COSMETICS,
  TUNING_PARTS,
  isShopItemId,
  isTuningPart,
  shopPrice,
  type CarId,
  type CosmeticId,
  type CosmeticKind,
  type CosmeticLoadout,
  type ShopItemId,
  type ShopState,
  type TuningLoadout,
  type TuningPartId,
  type TuningSlot,
} from "@taxiworld/shared";
import type { Pool } from "pg";
import type { Loadout, LoadoutSource } from "../game/progress.ts";
import { inTransaction } from "./transaction.ts";
import { WalletRepository } from "./wallet.ts";

export type BuyResult = "bought" | "owned" | "poor";
export type EquipTarget = { car: CarId; slot: TuningSlot } | { kind: CosmeticKind };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class BuyRejected extends Error {
  constructor(readonly result: Exclude<BuyResult, "bought">) {
    super(result);
  }
}

function tuningPartFor(slot: string, item: string): TuningPartId | null {
  return isShopItemId(item) && isTuningPart(item) && TUNING_PARTS[item].slot === slot ? item : null;
}

function cosmeticFor(kind: string, item: string): CosmeticId | null {
  return isShopItemId(item) && !isTuningPart(item) && COSMETICS[item].kind === kind ? item : null;
}

function emptyTuning(): Record<CarId, TuningLoadout> {
  return Object.fromEntries(CAR_IDS.map((car) => [car, {}])) as Record<CarId, TuningLoadout>;
}

export class LoadoutRepository implements LoadoutSource {
  private readonly wallet: WalletRepository;

  constructor(private readonly pool: Pool) {
    this.wallet = new WalletRepository(pool);
  }

  async load(ownerId: string, guest: boolean, car: CarId): Promise<Loadout> {
    if (guest || !UUID.test(ownerId)) return { tuning: {}, cosmetics: {} };
    const [tuning, cosmetics] = await Promise.all([this.tuning(ownerId), this.cosmetics(ownerId)]);
    return { tuning: tuning[car], cosmetics };
  }

  async state(ownerId: string, guest: boolean): Promise<ShopState> {
    const balance = await this.wallet.balance(ownerId);
    if (guest) return { balance, owned: [], tuning: emptyTuning(), cosmetics: {} };
    return {
      balance,
      owned: await this.owned(ownerId),
      tuning: await this.tuning(ownerId),
      cosmetics: await this.cosmetics(ownerId),
    };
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

  async equipCosmetic(userId: string, item: CosmeticId): Promise<void> {
    await this.pool.query(
      `INSERT INTO equipped_cosmetics (user_id, kind, item) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, kind) DO UPDATE SET item = EXCLUDED.item`,
      [userId, COSMETICS[item].kind, item],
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
    const tuning = emptyTuning();
    for (const row of rows) {
      const part = tuningPartFor(row.slot, row.item);
      if (part && row.car in tuning) tuning[row.car as CarId][row.slot] = part;
    }
    return tuning;
  }

  private async cosmetics(userId: string): Promise<CosmeticLoadout> {
    const { rows } = await this.pool.query<{ kind: CosmeticKind; item: string }>(
      "SELECT kind, item FROM equipped_cosmetics WHERE user_id = $1",
      [userId],
    );
    const cosmetics: CosmeticLoadout = {};
    for (const row of rows) {
      const cosmetic = cosmeticFor(row.kind, row.item);
      if (cosmetic) cosmetics[row.kind] = cosmetic;
    }
    return cosmetics;
  }
}
