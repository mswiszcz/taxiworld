import type { Object3D } from "three";
import { FX_PRIORITY, type FxCategory, type FxCost } from "./fxBudget.ts";
import { fullCost, liveCost, type CostOptions } from "./fxCost.ts";

export const HOLD_SECONDS = 0.5;

export type PoolState = "idle" | "reserved" | "revoked";

export interface FxPool {
  readonly label: string;
  readonly category: FxCategory;
  readonly cost: Readonly<FxCost>;
  readonly state: PoolState;
}

export interface PoolOptions {
  rank?: number;
  lasting?: boolean;
}

export interface PoolReport extends FxCost {
  label: string;
  gameplay: boolean;
  category: FxCategory | "gameplay";
  state: PoolState;
  fixed: FxCost;
}

interface Pool extends FxPool {
  state: PoolState;
  readonly object: Object3D;
  readonly live: FxCost;
  readonly order: number;
  readonly forced: boolean;
  readonly lasting: boolean;
  until: number;
}

interface Measured {
  label: string;
  object: Object3D;
  cost: FxCost;
}

const FORCED: ReadonlySet<FxCategory> = new Set(["delivery", "pickup"]);
const RANKS = 16;

const isLive = (cost: FxCost): boolean => cost.calls > 0 || cost.triangles > 0;

export class FxDirector {
  private readonly pools: Pool[] = [];
  private readonly gameplay: Measured[] = [];
  private readonly options: CostOptions;
  private readonly held: FxCost = { calls: 0, triangles: 0 };
  private clock = 0;

  constructor(
    private readonly limits: FxCost,
    shadows: boolean,
  ) {
    this.options = { shadows };
  }

  pool(
    category: FxCategory,
    object: Object3D,
    label = object.type,
    { rank = 0, lasting = false }: PoolOptions = {},
  ): FxPool {
    const pool: Pool = {
      label,
      category,
      object,
      cost: fullCost(object, { calls: 0, triangles: 0 }, this.options.shadows),
      live: { calls: 0, triangles: 0 },
      order: FX_PRIORITY.indexOf(category) * RANKS + rank,
      forced: FORCED.has(category),
      lasting,
      state: "idle",
      until: 0,
    };
    const at = this.pools.findIndex((other) => other.order > pool.order);
    this.pools.splice(at < 0 ? this.pools.length : at, 0, pool);
    return pool;
  }

  measure(object: Object3D, label = object.type): void {
    this.gameplay.push({ label, object, cost: { calls: 0, triangles: 0 } });
  }

  ask(handle: FxPool, as: FxCategory = handle.category): boolean {
    const pool = handle as Pool;
    const forced = FORCED.has(as);
    if (pool.state === "revoked") return forced;
    pool.until = this.clock + HOLD_SECONDS;
    if (pool.state === "reserved") return true;
    if (!forced && !this.fits(pool)) return false;
    pool.state = "reserved";
    this.revokeBelow(pool);
    return true;
  }

  resolve(dt = 0): void {
    this.clock += dt;
    for (const { object, cost } of this.gameplay) liveCost(object, cost, this.options);
    for (const pool of this.pools) {
      liveCost(pool.object, pool.live, this.options);
      if (isLive(pool.live)) {
        if (pool.state === "idle" && !this.ask(pool)) pool.state = "revoked";
        if (pool.state === "reserved") pool.until = this.clock + HOLD_SECONDS;
      } else if (pool.state === "revoked" || this.clock >= pool.until) {
        pool.state = "idle";
      }
    }
  }

  reset(): void {
    for (const pool of this.pools) {
      pool.state = "idle";
      pool.until = 0;
    }
  }

  report(): PoolReport[] {
    const effects = this.pools.map(({ label, category, live, state, cost }) => ({
      label,
      gameplay: false,
      category,
      ...live,
      state,
      fixed: { ...cost },
    }));
    const objects = this.gameplay.map(({ label, cost }) => ({
      label,
      gameplay: true,
      category: "gameplay" as const,
      ...cost,
      state: "reserved" as const,
      fixed: { ...cost },
    }));
    return [...effects, ...objects];
  }

  private fits(pool: Pool): boolean {
    let calls = pool.cost.calls;
    let triangles = pool.cost.triangles;
    let above = true;
    for (const other of this.pools) {
      if (other === pool) above = false;
      if (other === pool || other.state === "idle" || !(above || other.lasting)) continue;
      calls += other.cost.calls;
      triangles += other.cost.triangles;
    }
    return calls <= this.limits.calls && triangles <= this.limits.triangles;
  }

  private revokeBelow(granted: Pool): void {
    const held = this.held;
    held.calls = 0;
    held.triangles = 0;
    for (const pool of this.pools) {
      if (pool.state !== "reserved") continue;
      held.calls += pool.cost.calls;
      held.triangles += pool.cost.triangles;
    }
    for (let i = this.pools.length - 1; i >= 0 && this.over(held); i--) {
      const pool = this.pools[i]!;
      if (pool === granted || pool.state !== "reserved" || pool.forced || pool.lasting) continue;
      pool.state = "revoked";
      held.calls -= pool.cost.calls;
      held.triangles -= pool.cost.triangles;
    }
  }

  private over(held: FxCost): boolean {
    return held.calls > this.limits.calls || held.triangles > this.limits.triangles;
  }
}
