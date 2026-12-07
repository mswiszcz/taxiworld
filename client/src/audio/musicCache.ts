export const MUSIC_DB_NAME = "poki_ignore_taxiworld_music";

export function cachedMusic(
  _url: string,
  _fetcher: typeof fetch = fetch,
): Promise<Blob | undefined> {
  throw new Error("not implemented");
}

export function pruneMusicCache(_keep: readonly string[]): Promise<void> {
  throw new Error("not implemented");
}
