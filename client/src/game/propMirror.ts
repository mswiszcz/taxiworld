import type { CollisionWorld } from "@taxiworld/shared";

export type PropWorld = Pick<CollisionWorld, "breakProp" | "restoreProp" | "brokenProps">;

export interface PropChanges {
  hidden: number[];
  shown: number[];
}

export class PropMirror {
  private readonly rendered = new Set<number>();

  constructor(private readonly world: PropWorld) {}

  reset(broken: readonly number[]): void {
    for (const index of [...this.world.brokenProps]) this.world.restoreProp(index);
    for (const index of broken) this.world.breakProp(index);
  }

  broke(index: number): void {
    this.world.breakProp(index);
  }

  restored(index: number): void {
    this.world.restoreProp(index);
  }

  changes(): PropChanges {
    const hidden: number[] = [];
    const shown: number[] = [];
    for (const index of this.world.brokenProps) {
      if (this.rendered.has(index)) continue;
      this.rendered.add(index);
      hidden.push(index);
    }
    for (const index of this.rendered) {
      if (this.world.brokenProps.has(index)) continue;
      this.rendered.delete(index);
      shown.push(index);
    }
    return { hidden, shown };
  }
}
