import type { QuickChatId } from "@taxiworld/shared";
import type { HornVariant } from "../game/cabLook.ts";
import type { ComboAudioTier } from "../game/tipStack.ts";
import { audioEngine, type AudioEngine } from "./audioEngine.ts";
import { dbToGain } from "./mix.ts";
import { cachedMusic } from "./musicCache.ts";
import sfxLevels from "./sfxLevels.json";

const FILES = import.meta.glob<string>("./sfx/*.mp3", {
  query: "?url",
  import: "default",
  eager: true,
});

interface LoopLevelEntry {
  name: string;
  lufs: number;
  loopStart: number;
  loopEnd: number;
}

interface SfxLevelsFile {
  clips: Record<string, number>;
  screechLoop?: LoopLevelEntry;
  nitroBurnLoop?: LoopLevelEntry;
  windRushLoop?: LoopLevelEntry;
  wetSprayLoop?: LoopLevelEntry;
}

const LEVELS = sfxLevels as SfxLevelsFile;
const DEFAULT_CLIP_LUFS = -14;

export type SfxId =
  | "doorOpen"
  | "doorClose"
  | "wall"
  | "bump"
  | "splash"
  | "spin"
  | "thud"
  | "glass"
  | "wood"
  | "metal"
  | "foliage"
  | "coin"
  | "trailBonus"
  | "speedyBonus"
  | "kaching"
  | "tick"
  | "click"
  | "whoosh"
  | "closeShave"
  | "turboBov"
  | "nitroEmpty"
  | "trafficHonk"
  | "comboBreak"
  | "slam"
  | "poach"
  | "pinball"
  | "electricZap"
  | "shiftPop"
  | "exhaustBurble"
  | "horn"
  | "bark"
  | "cheer"
  | "lastFare";

export interface SfxClip {
  url: string;
  lufs: number;
}

export interface LoopClip extends SfxClip {
  loopStart: number;
  loopEnd: number;
}

export interface EngineLoop extends LoopClip {
  rpm: number;
}

export interface PickedClip {
  clip: SfxClip;
  buffer: AudioBuffer;
}

type Loader = (url: string) => Promise<Blob | undefined>;

async function fetchUncached(url: string): Promise<Blob | undefined> {
  try {
    const response = await fetch(url, { cache: "no-store" });
    return response.ok ? await response.blob() : undefined;
  } catch {
    return undefined;
  }
}

const DEFAULT_SFX_LOADER: Loader = import.meta.env.DEV ? fetchUncached : cachedMusic;

function clipUrl(name: string): string | undefined {
  return FILES[`./sfx/${name}.mp3`];
}

function clips(...names: string[]): SfxClip[] {
  const ready: SfxClip[] = [];
  for (const name of names) {
    const url = clipUrl(name);
    if (!url) continue;
    ready.push({ url, lufs: LEVELS.clips[name] ?? DEFAULT_CLIP_LUFS });
  }
  return ready;
}

function loop(
  name: string,
  lufs: number,
  rpm: number,
  loopStart: number,
  loopEnd: number,
): EngineLoop {
  return { url: clipUrl(name)!, lufs, rpm, loopStart, loopEnd };
}

function optionalLoop(entry: LoopLevelEntry | undefined): LoopClip | undefined {
  if (!entry) return undefined;
  const url = clipUrl(entry.name);
  if (!url) return undefined;
  return { url, lufs: entry.lufs, loopStart: entry.loopStart, loopEnd: entry.loopEnd };
}

export function clipGain(clip: SfxClip, level: number, trim: number): number {
  return dbToGain(level + trim - clip.lufs);
}

export const SFX: Record<SfxId, readonly SfxClip[]> = {
  doorOpen: clips("door-open-1", "door-open-2"),
  doorClose: clips("door-close-1", "door-close-2"),
  wall: clips("impact-wall-1", "impact-wall-2", "impact-wall-3"),
  bump: clips("impact-bump-1", "impact-bump-2", "impact-bump-3", "impact-bump-4"),
  splash: clips("splash-1", "splash-2"),
  spin: clips("spin-1", "spin-2"),
  thud: clips("thud-1", "thud-2"),
  glass: clips("crunch-glass-1", "crunch-glass-2", "crunch-glass-3"),
  wood: clips("crunch-wood-1", "crunch-wood-2", "crunch-wood-3"),
  metal: clips("crunch-metal-1", "crunch-metal-2", "crunch-metal-3"),
  foliage: clips("crunch-foliage-1", "crunch-foliage-2"),
  coin: clips("coin-1", "coin-2", "coin-3"),
  trailBonus: clips("trail-bonus"),
  speedyBonus: clips("speedy-bonus-1", "speedy-bonus-2"),
  kaching: clips("kaching-1", "kaching-2"),
  tick: clips("tick"),
  click: clips("click-1", "click-2"),
  whoosh: clips("whoosh-nitro-1", "whoosh-nitro-2", "whoosh-nitro-3"),
  closeShave: clips("close-shave"),
  turboBov: clips("turbo-bov"),
  nitroEmpty: clips("nitro-empty"),
  trafficHonk: clips("traffic-honk"),
  comboBreak: clips("combo-break"),
  slam: clips("heavy-slam"),
  poach: clips("poach-steal"),
  pinball: clips("pinball-boing"),
  electricZap: clips("electric-zap"),
  shiftPop: clips("shift-pop-1", "shift-pop-2"),
  exhaustBurble: clips("exhaust-burble-1"),
  horn: clips("horn-classic"),
  bark: clips("bark-1", "bark-2"),
  cheer: clips("cheer-1", "cheer-2", "cheer-3"),
  lastFare: clips("last-fare"),
};

export const HORN_SFX: Record<HornVariant, readonly SfxClip[]> = {
  classic: SFX.horn,
  bugle: clips("horn-bugle"),
  duck: clips("horn-duck"),
  bus: clips("horn-bus"),
  foghorn: clips("horn-foghorn"),
  chime: clips("horn-chime"),
  tuk: clips("horn-tuk"),
};

export const COMBO_TIER_SFX: Record<ComboAudioTier, readonly SfxClip[]> = {
  fire: clips("combo-fire"),
  overdrive: clips("combo-overdrive"),
  unstoppable: clips("combo-unstoppable"),
};

export const EMOTE_SFX: Record<QuickChatId, readonly SfxClip[]> = {
  yoink: clips("emote-yoink"),
  rip: clips("emote-rip"),
  laugh: clips("emote-laugh"),
  fire: clips("emote-fire"),
  sorry: clips("emote-sorry"),
  beep: clips("emote-beep"),
  crown: clips("emote-crown"),
  tea: clips("emote-tea"),
  salute: clips("emote-salute"),
  cool: clips("emote-cool"),
  mindblown: clips("emote-mindblown"),
  clown: clips("emote-clown"),
  heart: clips("emote-heart"),
  rocket: clips("emote-rocket"),
  cash: clips("emote-cash"),
  goat: clips("emote-goat"),
  tooth: clips("emote-tooth"),
  cry: clips("emote-cry"),
  fart: clips("emote-fart"),
  pig: clips("emote-pig"),
  chicken: clips("emote-chicken"),
  mine: clips("emote-mine"),
  ez: clips("emote-ez"),
  bruh: clips("emote-bruh"),
  gg: clips("emote-gg"),
  oof: clips("emote-oof"),
  cooked: clips("emote-cooked"),
  innit: clips("emote-innit"),
  mvp: clips("emote-mvp"),
};

export const SCREECH_LOOP: LoopClip | undefined = optionalLoop(LEVELS.screechLoop);
export const NITRO_BURN_LOOP: LoopClip | undefined = optionalLoop(LEVELS.nitroBurnLoop);
export const WIND_RUSH_LOOP: LoopClip | undefined = optionalLoop(LEVELS.windRushLoop);
export const WET_SPRAY_LOOP: LoopClip | undefined = optionalLoop(LEVELS.wetSprayLoop);

export const ENGINE_LOOPS: readonly EngineLoop[] = [
  loop("engine-idle", -21.2, 820, 0.05, 3.01),
  loop("engine-low", -16.4, 2140, 0.05, 3.016),
  loop("engine-mid", -16.5, 3090, 0.05, 3.006),
  loop("engine-high", -16.5, 3840, 0.05, 3.047),
];

export const SFX_URLS: readonly string[] = [
  ...new Set([
    ...Object.values(SFX).flatMap((entries) => entries.map((entry) => entry.url)),
    ...Object.values(HORN_SFX).flatMap((entries) => entries.map((entry) => entry.url)),
    ...Object.values(COMBO_TIER_SFX).flatMap((entries) => entries.map((entry) => entry.url)),
    ...Object.values(EMOTE_SFX).flatMap((entries) => entries.map((entry) => entry.url)),
    ...ENGINE_LOOPS.map((entry) => entry.url),
    ...[SCREECH_LOOP, NITRO_BURN_LOOP, WIND_RUSH_LOOP, WET_SPRAY_LOOP].flatMap((entry) =>
      entry ? [entry.url] : [],
    ),
  ]),
];

export class SfxBank {
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly last = new Map<readonly SfxClip[], SfxClip>();
  private warming = false;

  constructor(
    private readonly engine: AudioEngine = audioEngine,
    private readonly urls: readonly string[] = SFX_URLS,
    private readonly load: Loader = DEFAULT_SFX_LOADER,
    private readonly random: () => number = Math.random,
  ) {}

  warm(): void {
    if (this.warming) return;
    this.warming = true;
    this.engine.onReady(({ context }) => {
      for (const url of this.urls) void this.decode(context, url);
    });
  }

  buffer(url: string): AudioBuffer | undefined {
    return this.buffers.get(url);
  }

  pick(clips: readonly SfxClip[]): PickedClip | undefined {
    const ready = clips.filter((entry) => this.buffers.has(entry.url));
    const last = this.last.get(clips);
    const pool = ready.length > 1 ? ready.filter((entry) => entry !== last) : ready;
    const picked = pool[Math.floor(this.random() * pool.length)];
    if (!picked) return undefined;
    this.last.set(clips, picked);
    return { clip: picked, buffer: this.buffers.get(picked.url)! };
  }

  private async decode(context: AudioContext, url: string): Promise<void> {
    try {
      const blob = await this.load(url);
      if (!blob) {
        console.warn(`sfx: cannot load ${url}`);
        return;
      }
      this.buffers.set(url, await context.decodeAudioData(await blob.arrayBuffer()));
    } catch (error) {
      console.warn(`sfx: cannot load ${url}`, error);
    }
  }
}

export const sfxBank = new SfxBank();
