import type { Object3D } from "three";
import {
  allocate,
  FX_PRIORITY,
  type FxCategory,
  type FxCost,
  type FxDemand,
  type FxGrant,
  type FxRooms,
} from "./fxBudget.ts";
import { liveCost } from "./fxCost.ts";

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
}

interface Measured {
  label: string;
  object: Object3D;
  cost: FxCost;
}

const freshHold = (): Hold => ({ open: true, until: 0, wasLive: false, fresh: true });

export class FxDirector {
  private readonly entries: Entry[] = [];
  private readonly demands: FxDemand[] = [];
  private readonly grants: FxGrant[] = [];
  private readonly gameplay: Measured[] = [];
  private readonly raw: FxRooms = {
    delivery: true,
    pickup: true,
    boost: true,
    drift: true,
    ambient: true,
  };
  private readonly rooms: FxRooms = { ...this.raw };
  private readonly roomHolds = new Map<FxCategory, Hold>(
    FX_PRIORITY.map((category) => [category, freshHold()]),
  );
  private clock = 0;

  readonly shadowFactor: number;

  constructor(
    private readonly limits: FxCost,
    private readonly shadows: boolean,
  ) {
    this.shadowFactor = shadows ? 2 : 1;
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

  admits(category: FxCategory): boolean {
    return this.rooms[category];
  }

  resolve(dt = 0): void {
    this.clock += dt;
    for (const { object, cost } of this.gameplay) liveCost(object, cost, { shadows: this.shadows });
    for (const { object, demand, claim } of this.entries) {
      liveCost(object, demand, { shadows: this.shadows });
      demand.need = Math.max(demand.need ?? 1, demand.calls);
      demand.growth = claim?.growth ?? 0;
    }
    allocate(this.limits, this.demands, this.grants, this.raw);
    for (let i = 0; i < this.entries.length; i++) {
      const { claim, demand, hold } = this.entries[i]!;
      const grant = this.grants[i]!;
      if (!claim) continue;
      const live = demand.calls > 0 || demand.triangles > 0;
      claim.grant.shown = this.settle(hold, grant.shown, live);
      claim.grant.triangles = grant.triangles;
    }
    for (const category of FX_PRIORITY) {
      this.rooms[category] = this.settle(this.roomHolds.get(category)!, this.raw[category], true);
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
    };
    const at = this.entries.findIndex((other) => other.rank > rank);
    const index = at < 0 ? this.entries.length : at;
    this.entries.splice(index, 0, entry);
    this.demands.splice(index, 0, demand);
    this.grants.splice(index, 0, { shown: true, triangles: 0 });
  }
}
