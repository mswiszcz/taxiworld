import type { SongRole } from "./musicDirector.ts";
import themeA from "./music/theme-a.mp3?url";
import themeB from "./music/theme-b.mp3?url";
import garage from "./music/garage.mp3?url";
import panic from "./music/panic.mp3?url";
import go from "./music/go.mp3?url";
import panicEnter from "./music/panic-enter.mp3?url";
import timeUp from "./music/time-up.mp3?url";
import goodResult from "./music/good-result.mp3?url";
import badResult from "./music/bad-result.mp3?url";
import fareLost from "./music/fare-lost.mp3?url";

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
  songs: [
    { id: "theme-a", url: themeA, role: "shift", gain: 1 },
    { id: "theme-b", url: themeB, role: "shift", gain: 1 },
    { id: "garage", url: garage, role: "menu", gain: 1 },
  ],
  panic: { url: panic, gain: 1, loopStart: 0.023, loopEnd: 22.314 },
  stings: {
    go: { url: go, gain: 1 },
    panicEnter: { url: panicEnter, gain: 1 },
    timeUp: { url: timeUp, gain: 1 },
    goodResult: { url: goodResult, gain: 1 },
    badResult: { url: badResult, gain: 1 },
    fareLost: { url: fareLost, gain: 1 },
  },
};
