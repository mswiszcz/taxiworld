export class FirstDrive {
  private reported = false;

  observe(throttle: number, onShift: boolean, now: number): number | undefined {
    if (this.reported || !onShift || throttle <= 0) return undefined;
    this.reported = true;
    return Math.round(now);
  }
}
