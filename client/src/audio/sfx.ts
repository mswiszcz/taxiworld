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
  doorOpen: clips(["door-open-1", -23.2], ["door-open-2", -23.2]),
  doorClose: clips(["door-close-1", -19.3], ["door-close-2", -20.6]),
  wall: clips(["impact-wall-1", -22.1], ["impact-wall-2", -28.1]),
  bump: clips(["impact-bump-1", -27.9], ["impact-bump-2", -23.3], ["impact-bump-3", -16.9]),
  splash: clips(["splash-1", -23.7], ["splash-2", -21.3]),
  glass: clips(["crunch-glass-1", -20.2], ["crunch-glass-2", -16.4], ["crunch-glass-3", -23.4]),
  wood: clips(["crunch-wood-1", -17.4], ["crunch-wood-2", -25.9]),
  metal: clips(["crunch-metal-1", -17.2]),
  coin: clips(["coin-1", -25.6], ["coin-2", -27.3], ["coin-3", -21.5]),
  trailBonus: clips(["trail-bonus", -32.8]),
  tick: clips(["tick", -24.7]),
  click: clips(["click-1", -29.3], ["click-2", -24.1], ["click-3", -28.9]),
  whoosh: clips(["whoosh-nitro-1", -20.4], ["whoosh-nitro-2", -18.8], ["whoosh-nitro-3", -17.2]),
  horn: clips(["horn-1", -16.4]),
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
