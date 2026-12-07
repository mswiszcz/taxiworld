import type { SongRole } from "./musicDirector.ts";

export type StingId = "go" | "panicEnter" | "timeUp" | "goodResult" | "badResult" | "fareLost";

export interface ClipEntry {
  url: string;
  gain: number;
}

export interface SongEntry extends ClipEntry {
  id: string;
  role: SongRole;
}

export interface LoopEntry extends ClipEntry {
  loopStart: number;
  loopEnd: number;
}

export interface MusicCatalogue {
  songs: readonly SongEntry[];
  panic: LoopEntry;
  stings: Readonly<Record<StingId, ClipEntry>>;
}

export const MUSIC: MusicCatalogue = {
  songs: [],
  panic: { url: "", gain: 1, loopStart: 0, loopEnd: 0 },
  stings: {
    go: { url: "", gain: 1 },
    panicEnter: { url: "", gain: 1 },
    timeUp: { url: "", gain: 1 },
    goodResult: { url: "", gain: 1 },
    badResult: { url: "", gain: 1 },
    fareLost: { url: "", gain: 1 },
  },
};
