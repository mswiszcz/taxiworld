import { Group, type Object3D } from "three";
import { allocate, type FxCategory, type FxCost, type FxDemand, type FxGrant } from "./fxBudget.ts";
import { liveCost } from "./fxCost.ts";

export interface FxClaim {
  readonly gate: Group;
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

interface Entry {
  label: string;
  object: Object3D;
  claim: FxClaim | undefined;
  finish: boolean;
  demand: FxDemand;
}

export class FxDirector {
  private readonly entries: Entry[] = [];
  private readonly gameplay: { label: string; object: Object3D; cost: FxCost }[] = [];
  private readonly demands: FxDemand[] = [];
  private readonly grants: FxGrant[] = [];

  readonly shadowFactor: number;

  constructor(
    private readonly limits: FxCost,
    private readonly shadows: boolean,
  ) {
    this.shadowFactor = shadows ? 2 : 1;
  }

  claim(
    category: FxCategory,
    object: Object3D,
    label = object.type,
    { finish = false } = {},
  ): FxClaim {
    const gate = new Group().add(object);
    const claim: FxClaim = { gate, grant: { shown: true, triangles: Infinity }, growth: 0 };
    this.register(label, category, gate, claim, finish);
    return claim;
  }

  watch(category: FxCategory, object: Object3D, label = object.type): void {
    this.register(label, category, object, undefined, false);
  }

  measure(object: Object3D, label = object.type): void {
    this.gameplay.push({ label, object, cost: { calls: 0, triangles: 0 } });
  }

  resolve(): void {
    for (const { object, cost } of this.gameplay) liveCost(object, cost, { shadows: this.shadows });
    for (const { object, claim, demand } of this.entries) {
      liveCost(object, demand, { ignoreRootFlag: claim !== undefined, shadows: this.shadows });
      demand.growth = claim?.growth ?? 0;
    }
    allocate(this.limits, this.demands, this.grants);
    this.entries.forEach(({ claim, finish, demand }, i) => {
      if (!claim) return;
      claim.grant.shown = this.grants[i]!.shown;
      claim.grant.triangles = this.grants[i]!.triangles;
      claim.gate.visible = claim.grant.shown || (finish && demand.calls > 0);
    });
  }

  report(): ClaimReport[] {
    const effects = this.entries.map(({ label, demand }, i) => ({
      label,
      gameplay: false,
      category: demand.category,
      calls: demand.calls,
      triangles: demand.triangles,
      shown: this.grants[i]!.shown,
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

  private register(
    label: string,
    category: FxCategory,
    object: Object3D,
    claim: FxClaim | undefined,
    finish: boolean,
  ): void {
    const demand: FxDemand = { category, calls: 0, triangles: 0, growth: 0 };
    this.entries.push({ label, object, claim, finish, demand });
    this.demands.push(demand);
    this.grants.push({ shown: true, triangles: 0 });
  }
}
