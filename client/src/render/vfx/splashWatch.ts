export class SplashWatch {
  private submerged = false;

  update(splashed: boolean): boolean {
    const entered = splashed && !this.submerged;
    this.submerged = splashed;
    return entered;
  }
}
