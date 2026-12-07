import { Group, type Object3D } from "three";
import { allocate, type FxCategory, type FxCost, type FxDemand, type FxGrant } from "./fxBudget.ts";
import { liveCost } from "./fxCost.ts";

export interface FxClaim {
  readonly gate: Group;
  readonly grant: FxGrant;
  growth: number;
}

interface Entry {
  object: Object3D;
  claim: FxClaim | undefined;
  demand: FxDemand;
}

export class FxDirector {
  private readonly entries: Entry[] = [];
  private readonly demands: FxDemand[] = [];
  private readonly grants: FxGrant[] = [];

  constructor(private readonly limits: FxCost) {}

  claim(category: FxCategory, object: Object3D): FxClaim {
    const gate = new Group().add(object);
    const claim: FxClaim = { gate, grant: { shown: true, triangles: 0 }, growth: 0 };
    this.register(category, gate, claim);
    return claim;
  }

  watch(category: FxCategory, object: Object3D): void {
    this.register(category, object, undefined);
  }

  resolve(): void {
    for (const { object, claim, demand } of this.entries) {
      liveCost(object, demand, claim !== undefined);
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

  private register(category: FxCategory, object: Object3D, claim: FxClaim | undefined): void {
    const demand: FxDemand = { category, calls: 0, triangles: 0, growth: 0 };
    this.entries.push({ object, claim, demand });
    this.demands.push(demand);
    this.grants.push({ shown: true, triangles: 0 });
  }
}
