import type { Object3D } from "three";
import { allocate, type FxCategory, type FxCost, type FxDemand, type FxGrant } from "./fxBudget.ts";
import { liveCost, type CostOptions } from "./fxCost.ts";

export const HOLD_SECONDS = 0.5;

export interface FxClaim {
  readonly grant: FxGrant;
  growth: number;
}

export interface ClaimReport extends FxCost {
  label: string;
  gameplay: boolean;
  category: FxCategory;
  shown: boolean;
  granted: number;
}

interface Hold {
  open: boolean;
  until: number;
  wasLive: boolean;
  fresh: boolean;
}

interface Entry {
  label: string;
  object: Object3D;
  rank: number;
  claim: FxClaim | undefined;
  demand: FxDemand;
  hold: Hold;
  idle: boolean;
  woken: boolean;
}

interface Measured {
  label: string;
  object: Object3D;
  cost: FxCost;
}

const FORCED: ReadonlySet<FxCategory> = new Set(["delivery", "pickup"]);

const freshHold = (): Hold => ({ open: true, until: 0, wasLive: false, fresh: true });

export class FxDirector {
  private readonly entries: Entry[] = [];
  private readonly demands: FxDemand[] = [];
  private readonly grants: FxGrant[] = [];
  private readonly gameplay: Measured[] = [];
  private readonly entryOf = new Map<FxClaim, Entry>();
  private readonly spare: FxCost;
  private clock = 0;

  private readonly costOptions: CostOptions;

  constructor(
    private readonly limits: FxCost,
    shadows: boolean,
  ) {
    this.costOptions = { shadows };
    this.spare = { ...limits };
  }

  claim(category: FxCategory, object: Object3D, label = object.type, { rank = 0 } = {}): FxClaim {
    const claim: FxClaim = { grant: { shown: true, triangles: Infinity }, growth: 0 };
    this.register(label, category, object, rank, claim);
    return claim;
  }

  watch(category: FxCategory, object: Object3D, label = object.type): void {
    this.register(label, category, object, 0, undefined);
  }

  measure(object: Object3D, label = object.type): void {
    this.gameplay.push({ label, object, cost: { calls: 0, triangles: 0 } });
  }

  wake(claim: FxClaim, as?: FxCategory): boolean {
    const entry = this.entryOf.get(claim)!;
    const forced = FORCED.has(as ?? entry.demand.category);
    if (!forced && !claim.grant.shown) return false;
    if (!entry.idle || entry.woken) return true;
    const need = entry.demand.need ?? 1;
    if (!forced && this.spare.calls < need) return false;
    entry.woken = true;
    this.spare.calls = Math.max(0, this.spare.calls - need);
    return true;
  }

  lend(triangles: number): number {
    const lent = Math.min(triangles, this.spare.triangles);
    this.spare.triangles -= lent;
    return lent;
  }

  resolve(dt = 0): void {
    this.clock += dt;
    for (const { object, cost } of this.gameplay) liveCost(object, cost, this.costOptions);
    for (const entry of this.entries) {
      const { object, demand, claim } = entry;
      liveCost(object, demand, this.costOptions);
      entry.idle = demand.calls === 0 && demand.triangles === 0;
      entry.woken = false;
      demand.need = Math.max(demand.need ?? 1, demand.calls);
      demand.growth = claim?.growth ?? 0;
    }
    allocate(this.limits, this.demands, this.grants, this.spare);
    for (let i = 0; i < this.entries.length; i++) {
      const { claim, demand, hold } = this.entries[i]!;
      const grant = this.grants[i]!;
      if (!claim) continue;
      const live = demand.calls > 0 || demand.triangles > 0;
      claim.grant.shown = this.settle(hold, grant.shown, live);
      claim.grant.triangles = grant.triangles;
    }
  }

  report(): ClaimReport[] {
    const effects = this.entries.map(({ label, demand, claim }, i) => ({
      label,
      gameplay: false,
      category: demand.category,
      calls: demand.calls,
      triangles: demand.triangles,
      shown: claim?.grant.shown ?? true,
      granted: this.grants[i]!.triangles,
    }));
    const objects = this.gameplay.map(({ label, cost }) => ({
      label,
      gameplay: true,
      category: "ambient" as const,
      ...cost,
      shown: true,
      granted: Infinity,
    }));
    return [...effects, ...objects];
  }

  private settle(hold: Hold, raw: boolean, live: boolean): boolean {
    if (hold.fresh) {
      hold.fresh = false;
      hold.open = raw;
    }
    if (!live) {
      hold.wasLive = false;
      hold.open = raw;
      return raw;
    }
    if (!hold.wasLive) {
      hold.wasLive = true;
      hold.until = this.clock + HOLD_SECONDS;
    }
    if (this.clock < hold.until) return hold.open;
    if (raw !== hold.open) {
      hold.open = raw;
      hold.until = this.clock + HOLD_SECONDS;
    }
    return hold.open;
  }

  private register(
    label: string,
    category: FxCategory,
    object: Object3D,
    rank: number,
    claim: FxClaim | undefined,
  ): void {
    const demand: FxDemand = { category, calls: 0, triangles: 0, growth: 0, need: 1 };
    const entry: Entry = {
      label,
      object,
      rank,
      claim,
      demand,
      hold: freshHold(),
      idle: true,
      woken: false,
    };
    if (claim) this.entryOf.set(claim, entry);
    const at = this.entries.findIndex((other) => other.rank > rank);
    const index = at < 0 ? this.entries.length : at;
    this.entries.splice(index, 0, entry);
    this.demands.splice(index, 0, demand);
    this.grants.splice(index, 0, { shown: true, triangles: 0 });
  }
}
