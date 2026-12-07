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
  category: FxCategory;
  shown: boolean;
  granted: number;
}

interface Entry {
  label: string;
  object: Object3D;
  claim: FxClaim | undefined;
  demand: FxDemand;
}

export class FxDirector {
  private readonly entries: Entry[] = [];
  private readonly demands: FxDemand[] = [];
  private readonly grants: FxGrant[] = [];

  readonly shadowFactor: number;

  constructor(
    private readonly limits: FxCost,
    private readonly shadows: boolean,
  ) {
    this.shadowFactor = shadows ? 2 : 1;
  }

  claim(category: FxCategory, object: Object3D, label = object.type): FxClaim {
    const gate = new Group().add(object);
    const claim: FxClaim = { gate, grant: { shown: true, triangles: Infinity }, growth: 0 };
    this.register(label, category, gate, claim);
    return claim;
  }

  watch(category: FxCategory, object: Object3D, label = object.type): void {
    this.register(label, category, object, undefined);
  }

  resolve(): void {
    for (const { object, claim, demand } of this.entries) {
      liveCost(object, demand, { ignoreRootFlag: claim !== undefined, shadows: this.shadows });
      demand.growth = claim?.growth ?? 0;
    }
    allocate(this.limits, this.demands, this.grants);
    this.entries.forEach(({ claim }, i) => {
      if (!claim) return;
      claim.grant.shown = this.grants[i]!.shown;
      claim.grant.triangles = this.grants[i]!.triangles;
      claim.gate.visible = claim.grant.shown;
    });
  }

  report(): ClaimReport[] {
    return this.entries.map(({ label, demand }, i) => ({
      label,
      category: demand.category,
      calls: demand.calls,
      triangles: demand.triangles,
      shown: this.grants[i]!.shown,
      granted: this.grants[i]!.triangles,
    }));
  }

  private register(
    label: string,
    category: FxCategory,
    object: Object3D,
    claim: FxClaim | undefined,
  ): void {
    const demand: FxDemand = { category, calls: 0, triangles: 0, growth: 0 };
    this.entries.push({ label, object, claim, demand });
    this.demands.push(demand);
    this.grants.push({ shown: true, triangles: 0 });
  }
}
