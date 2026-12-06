import { encodePersona, type Persona } from "@taxiworld/shared";

export function badgeKey(persona: Persona, size: number): string {
  return `${encodePersona(persona)}@${size}`;
}

export interface RenderedBadge {
  url: string;
  /** False when a kit file failed to load and the badge lacks it. */
  complete: boolean;
}

/**
 * Runs badge renders one at a time and caches each result by key. A failed or incomplete render is
 * not cached, so the next request renders again.
 * `release` runs whenever the queue drains, so the renderer behind it can give up its context.
 */
export class BadgeQueue {
  private readonly cache = new Map<string, Promise<string>>();
  private tail: Promise<unknown> = Promise.resolve();
  private waiting = 0;

  constructor(private readonly release: () => void) {}

  request(key: string, render: () => Promise<RenderedBadge>): Promise<string> {
    const cached = this.cache.get(key);
    if (cached) return cached;
    this.waiting++;
    const rendered = this.tail.then(render).finally(() => {
      this.waiting--;
      if (this.waiting === 0) this.release();
    });
    this.tail = rendered.catch(() => undefined);
    rendered.then(
      ({ complete }) => complete || this.cache.delete(key),
      () => this.cache.delete(key),
    );
    const badge = rendered.then(({ url }) => url);
    this.cache.set(key, badge);
    return badge;
  }
}
