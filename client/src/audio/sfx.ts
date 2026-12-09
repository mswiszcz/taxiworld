import { audioEngine, type AudioEngine } from "./audioEngine.ts";
import { dbToGain } from "./mix.ts";
import { cachedMusic } from "./musicCache.ts";

const FILES = import.meta.glob<string>("./sfx/*.mp3", {
  query: "?url",
  import: "default",
  eager: true,
});

export type SfxId =
  | "doorOpen"
  | "doorClose"
  | "wall"
  | "bump"
  | "splash"
  | "glass"
  | "wood"
  | "metal"
  | "coin"
  | "trailBonus"
  | "tick"
  | "click"
  | "whoosh"
  | "horn";

export interface SfxClip {
  url: string;
  lufs: number;
}

export interface EngineLoop extends SfxClip {
  rpm: number;
  loopStart: number;
  loopEnd: number;
}

export interface PickedClip {
  clip: SfxClip;
  buffer: AudioBuffer;
}

type Loader = (url: string) => Promise<Blob | undefined>;

function clipUrl(name: string): string {
  return FILES[`./sfx/${name}.mp3`]!;
}

function clips(...entries: [name: string, lufs: number][]): SfxClip[] {
  return entries.map(([name, lufs]) => ({ url: clipUrl(name), lufs }));
}

function loop(
  name: string,
  lufs: number,
  rpm: number,
  loopStart: number,
  loopEnd: number,
): EngineLoop {
  return { url: clipUrl(name), lufs, rpm, loopStart, loopEnd };
}

export function clipGain(clip: SfxClip, level: number, trim: number): number {
  return dbToGain(level + trim - clip.lufs);
}

export const SFX: Record<SfxId, readonly SfxClip[]> = {
  doorOpen: clips(["door-open-1", -13.4], ["door-open-2", -13.4]),
  doorClose: clips(["door-close-1", -10.7], ["door-close-2", -10.8]),
  wall: clips(["impact-wall-1", -13.5], ["impact-wall-2", -13.5]),
  bump: clips(["impact-bump-1", -13.4], ["impact-bump-2", -13.4], ["impact-bump-3", -13.4]),
  splash: clips(["splash-1", -13.6], ["splash-2", -13.5]),
  glass: clips(["crunch-glass-1", -13.6], ["crunch-glass-2", -16.4], ["crunch-glass-3", -13.9]),
  wood: clips(["crunch-wood-1", -13.7], ["crunch-wood-2", -13.2]),
  metal: clips(["crunch-metal-1", -13.2]),
  coin: clips(["coin-1", -13.4], ["coin-2", -13.7], ["coin-3", -13.3]),
  trailBonus: clips(["trail-bonus", -14.6]),
  tick: clips(["tick", -13.6]),
  click: clips(["click-1", -14.9], ["click-2", -13.3], ["click-3", -14.4]),
  whoosh: clips(["whoosh-nitro-1", -13.4], ["whoosh-nitro-2", -13.5], ["whoosh-nitro-3", -13.5]),
  horn: clips(["horn-1", -16.8]),
};

export const ENGINE_LOOPS: readonly EngineLoop[] = [
  loop("engine-idle", -21.2, 820, 0.05, 3.01),
  loop("engine-low", -16.4, 2140, 0.05, 3.016),
  loop("engine-mid", -16.5, 3090, 0.05, 3.006),
  loop("engine-high", -16.5, 3840, 0.05, 3.047),
];

export const SFX_URLS: readonly string[] = [
  ...Object.values(SFX).flatMap((clips) => clips.map((entry) => entry.url)),
  ...ENGINE_LOOPS.map((entry) => entry.url),
];

export class SfxBank {
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly last = new Map<readonly SfxClip[], SfxClip>();
  private warming = false;

  constructor(
    private readonly engine: AudioEngine = audioEngine,
    private readonly urls: readonly string[] = SFX_URLS,
    private readonly load: Loader = cachedMusic,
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
