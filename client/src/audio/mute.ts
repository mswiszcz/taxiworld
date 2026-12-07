export interface MuteSources {
  player: boolean;
  ad: boolean;
}

export function effectiveMute(sources: MuteSources): boolean {
  return sources.player || sources.ad;
}

export function muteNotice(sources: MuteSources): string {
  return sources.player ? "Sound off" : "Sound on";
}
