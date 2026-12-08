import type { Unsubscribe } from "../platform/index.ts";
import saved from "./mix.json";
import { formatMix, mixSchema, type Mix, type MixKey, type MixSection } from "./mixFile.ts";

export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

export class MixStore {
  private live: Mix;
  private readonly listeners = new Set<() => void>();

  constructor(private saved: Mix) {
    this.live = structuredClone(saved);
  }

  get levels(): Readonly<Mix> {
    return this.live;
  }

  set<S extends MixSection>(section: S, key: MixKey<S>, db: number): void {
    (this.live[section] as Record<MixKey<S>, number>)[key] = db;
    this.notify();
  }

  load(mix: Mix): void {
    if (formatMix(mix) === formatMix(this.saved)) return;
    this.saved = mix;
    this.revert();
  }

  markSaved(): void {
    this.saved = structuredClone(this.live);
  }

  revert(): void {
    this.live = structuredClone(this.saved);
    this.notify();
  }

  onChange(listener: () => void): Unsubscribe {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}

export const mixStore = new MixStore(mixSchema.parse(saved));

if (import.meta.hot) {
  import.meta.hot.accept("./mix.json", (next) => {
    const parsed = mixSchema.safeParse(next?.default);
    if (parsed.success) mixStore.load(parsed.data);
    else console.warn("mix.json is invalid; the current levels stay", parsed.error);
  });
}
