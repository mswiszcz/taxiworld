import type { MixStore } from "../audio/mix.ts";
import {
  BUS_IDS,
  MAX_DB,
  MIN_DB,
  MIX_SAVE_PATH,
  MUSIC_IDS,
  SOUND_IDS,
  type MixKey,
  type MixSection,
  type MusicId,
  type SoundId,
} from "../audio/mixFile.ts";
import type { Sound } from "../audio/sound.ts";
import type { StingId } from "../audio/tracks.ts";

export interface MixRow {
  label: string;
  level(): number;
  setLevel(db: number): void;
  preview?: () => void;
}

export interface MixGroup {
  title: string;
  rows: MixRow[];
}

export interface Previews {
  sound(): Sound;
  sting(id: StingId): void;
}

export interface SaveOutcome {
  ok: boolean;
  message: string;
}

const SOUND_LABELS: Record<SoundId, string> = {
  engine: "Engine (drive to hear)",
  screech: "Drift screech (drive to hear)",
  thud: "Landing thud",
  wall: "Impact: wall",
  bump: "Impact: bump",
  splash: "Impact: splash",
  spin: "Impact: spin",
  glass: "Crunch: glass",
  wood: "Crunch: wood",
  metal: "Crunch: metal",
  foliage: "Crunch: foliage",
  coin: "Coin",
  trailBonus: "Trail bonus",
  whoosh: "Whoosh / nitro",
  horn: "Horn",
  kaching: "Kaching",
  click: "Click",
  beep: "Beep",
  go: "Go",
  tick: "Tick",
  slam: "Slam",
  fail: "Fail",
  doorOpen: "Door open",
  doorClose: "Door close",
  blip: "Blip",
  bark: "Dog bark",
  cheer: "Crowd cheer",
  poached: "Fare poached",
  stolen: "Fare stolen",
  hurryUp: "Ten seconds warning",
  lastFare: "Last fare bell",
  timeUp: "Time up buzzer",
};

const MUSIC_LABELS: Record<MusicId, string> = {
  "theme-a": "Song: theme A",
  "theme-b": "Song: theme B",
  garage: "Song: garage",
  timeUp: "Sting: time up",
  goodResult: "Sting: good result",
  badResult: "Sting: bad result",
  fareLost: "Sting: fare lost",
};

const STING_IDS: readonly string[] = [
  "timeUp",
  "goodResult",
  "badResult",
  "fareLost",
] satisfies StingId[];

function isSting(id: MusicId): id is MusicId & StingId {
  return STING_IDS.includes(id);
}

function row<S extends MixSection>(
  store: MixStore,
  section: S,
  key: MixKey<S>,
  label: string,
  preview?: () => void,
): MixRow {
  return {
    label,
    level: () => store.levels[section][key] as number,
    setLevel: (db) => store.set(section, key, db),
    preview,
  };
}

function soundPreview(id: SoundId, sound: () => Sound): (() => void) | undefined {
  switch (id) {
    case "engine":
    case "screech":
      return undefined;
    case "thud":
      return () => sound().thud(1);
    case "wall":
    case "bump":
    case "splash":
    case "spin":
      return () => sound().impact(id, 1);
    case "glass":
    case "wood":
    case "metal":
    case "foliage":
      return () => sound().crunch(id, 1);
    case "coin":
      return () => sound().coin(0);
    case "trailBonus":
      return () => sound().trailBonus();
    case "blip":
      return () => sound().blip();
    case "bark":
      return () => sound().bark(1);
    case "cheer":
      return () => sound().cheer();
    default:
      return () => sound().cue(id);
  }
}

export function mixGroups(store: MixStore, previews: Previews): MixGroup[] {
  return [
    {
      title: "Buses",
      rows: [
        ...BUS_IDS.map((key) => row(store, "buses", key, `Bus: ${key}`)),
        row(store, "clips", "trim", "Recorded clip trim"),
      ],
    },
    {
      title: "Sound effects",
      rows: SOUND_IDS.map((key) =>
        row(store, "sfx", key, SOUND_LABELS[key], soundPreview(key, previews.sound)),
      ),
    },
    {
      title: "Music",
      rows: MUSIC_IDS.map((key) =>
        row(
          store,
          "music",
          key,
          MUSIC_LABELS[key],
          isSting(key) ? () => previews.sting(key) : undefined,
        ),
      ),
    },
  ];
}

export function clampDb(db: number): number | undefined {
  return Number.isFinite(db) ? Math.min(MAX_DB, Math.max(MIN_DB, db)) : undefined;
}

export async function saveMix(store: MixStore, post: typeof fetch = fetch): Promise<SaveOutcome> {
  try {
    const response = await post(MIX_SAVE_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(store.levels),
    });
    const message = await response.text();
    if (response.ok) store.markSaved();
    return { ok: response.ok, message: response.ok ? message : `${response.status}: ${message}` };
  } catch (error) {
    return { ok: false, message: `Save failed: ${String(error)}` };
  }
}
