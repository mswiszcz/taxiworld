export interface MuteSources {
  player: boolean;
  platform: boolean;
  ad: boolean;
}

export function effectiveMute(sources: MuteSources): boolean {
  return sources.player || sources.platform || sources.ad;
}

export function muteNotice(sources: MuteSources): string {
  if (sources.player) return "Sound off";
  if (sources.platform) return "Sound is muted by the game site";
  return "Sound on";
}
