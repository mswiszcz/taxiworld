import { audioEngine, type AudioEngine } from "./audioEngine.ts";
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
  gain: number;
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

const ENGINE_LEVEL = -28;

function clip(name: string, lufs: number, level: number): SfxClip {
  return { url: FILES[`./sfx/${name}.mp3`]!, gain: 10 ** ((level - lufs) / 20) };
}

function group(level: number, ...clips: [name: string, lufs: number][]): SfxClip[] {
  return clips.map(([name, lufs]) => clip(name, lufs, level));
}

function loop(
  name: string,
  lufs: number,
  rpm: number,
  loopStart: number,
  loopEnd: number,
): EngineLoop {
  return { ...clip(name, lufs, ENGINE_LEVEL), rpm, loopStart, loopEnd };
}

export const SFX: Record<SfxId, readonly SfxClip[]> = {
  doorOpen: group(-22, ["door-open-1", -23.2], ["door-open-2", -23.2]),
  doorClose: group(-20, ["door-close-1", -19.3], ["door-close-2", -20.6]),
  wall: group(-16, ["impact-wall-1", -22.1], ["impact-wall-2", -28.1]),
  bump: group(-18, ["impact-bump-1", -27.9], ["impact-bump-2", -23.3], ["impact-bump-3", -16.9]),
  splash: group(-18, ["splash-1", -23.7], ["splash-2", -21.3]),
  glass: group(
    -16,
    ["crunch-glass-1", -20.2],
    ["crunch-glass-2", -16.4],
    ["crunch-glass-3", -23.4],
  ),
  wood: group(-16, ["crunch-wood-1", -17.4], ["crunch-wood-2", -25.9]),
  metal: group(
    -16,
    ["crunch-metal-1", -17.2],
    ["crunch-metal-2", -24.0],
    ["crunch-metal-3", -16.5],
  ),
  coin: group(-24, ["coin-1", -25.6], ["coin-2", -27.3], ["coin-3", -21.5]),
  trailBonus: group(-22, ["trail-bonus", -32.8]),
  tick: group(-28, ["tick", -24.7]),
  click: group(-26, ["click-1", -29.3], ["click-2", -24.1], ["click-3", -28.9]),
  whoosh: group(
    -24,
    ["whoosh-nitro-1", -20.4],
    ["whoosh-nitro-2", -18.8],
    ["whoosh-nitro-3", -17.2],
  ),
  horn: group(-20, ["horn-1", -16.4]),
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
