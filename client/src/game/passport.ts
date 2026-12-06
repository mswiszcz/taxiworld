import type { StampKind, StampView } from "@taxiworld/shared";
import type { StampState } from "./garage.ts";

export class Passport {
  readonly total: number;
  private readonly onPage: ReadonlySet<string>;
  private readonly marks: Map<string, boolean>;

  constructor(page: readonly string[], stamps: readonly StampView[]) {
    this.total = page.length;
    this.onPage = new Set(page);
    this.marks = new Map();
    for (const stamp of stamps) {
      if (this.onPage.has(stamp.landmark)) this.marks.set(stamp.landmark, stamp.gold);
    }
  }

  get stamped(): number {
    return this.marks.size;
  }

  get gold(): number {
    let count = 0;
    for (const isGold of this.marks.values()) if (isGold) count++;
    return count;
  }

  isMissing(landmark: string): boolean {
    return this.onPage.has(landmark) && !this.marks.has(landmark);
  }

  state(landmark: string): StampState | undefined {
    if (!this.onPage.has(landmark)) return undefined;
    const gold = this.marks.get(landmark);
    if (gold === undefined) return "empty";
    return gold ? "gold" : "stamped";
  }

  apply(landmark: string, kind: StampKind): void {
    if (!this.onPage.has(landmark)) return;
    const wasGold = this.marks.get(landmark) === true;
    this.marks.set(landmark, wasGold || kind === "gold");
  }
}
