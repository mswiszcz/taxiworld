import { dbToGain, mixStore } from "./mix.ts";
import type { MusicId } from "./mixFile.ts";
import type { SongRole } from "./musicDirector.ts";
import themeA from "./music/theme-a.mp3?url";
import themeB from "./music/theme-b.mp3?url";
import garage from "./music/garage.mp3?url";
import timeUp from "./music/time-up.mp3?url";
import goodResult from "./music/good-result.mp3?url";
import badResult from "./music/bad-result.mp3?url";
import fareLost from "./music/fare-lost.mp3?url";

export type StingId = "timeUp" | "goodResult" | "badResult" | "fareLost";

export interface ClipEntry {
  url: string;
  gain: number;
}

export interface SongEntry extends ClipEntry {
  id: string;
  role: SongRole;
}

export interface MusicCatalogue {
  songs: readonly SongEntry[];
  stings: Readonly<Record<StingId, ClipEntry>>;
}

function clip(id: MusicId, url: string): ClipEntry {
  return {
    url,
    get gain() {
      return dbToGain(mixStore.levels.music[id]);
    },
  };
}

function song(id: MusicId, url: string, role: SongRole): SongEntry {
  return Object.assign(clip(id, url), { id, role });
}

export const MUSIC: MusicCatalogue = {
  songs: [
    song("theme-a", themeA, "shift"),
    song("theme-b", themeB, "shift"),
    song("garage", garage, "menu"),
  ],
  stings: {
    timeUp: clip("timeUp", timeUp),
    goodResult: clip("goodResult", goodResult),
    badResult: clip("badResult", badResult),
    fareLost: clip("fareLost", fareLost),
  },
};
