export interface Removable {
  remove(): void;
}

export class TimedNotice {
  private shown: { item: Removable; until: number } | undefined;

  constructor(private readonly seconds: number) {}

  show(item: Removable, now: number): void {
    this.shown?.item.remove();
    this.shown = { item, until: now + this.seconds };
  }

  tick(now: number): void {
    if (!this.shown || now < this.shown.until) return;
    this.shown.item.remove();
    this.shown = undefined;
  }
}
