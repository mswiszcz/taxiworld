import { encodePersona, type Persona } from "@taxiworld/shared";

export function badgeKey(persona: Persona, size: number): string {
  return `${encodePersona(persona)}@${size}`;
}

/**
 * Runs badge renders one at a time and caches each result by key. A failed render is not cached.
 * `release` runs whenever the queue drains, so the renderer behind it can give up its context.
 */
export class BadgeQueue {
  private readonly cache = new Map<string, Promise<string>>();
  private tail: Promise<unknown> = Promise.resolve();
  private waiting = 0;

  constructor(private readonly release: () => void) {}

  request(key: string, render: () => Promise<string>): Promise<string> {
    const cached = this.cache.get(key);
    if (cached) return cached;
    this.waiting++;
    const badge = this.tail.then(render).finally(() => {
      this.waiting--;
      if (this.waiting === 0) this.release();
    });
    this.tail = badge.catch(() => undefined);
    badge.catch(() => this.cache.delete(key));
    this.cache.set(key, badge);
    return badge;
  }
}
