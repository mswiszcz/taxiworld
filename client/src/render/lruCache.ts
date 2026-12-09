export class LruCache<Key, Value> {
  private readonly entries = new Map<Key, Value>();

  constructor(
    private readonly capacity: number,
    private readonly evict: (value: Value) => void,
  ) {}

  get(key: Key, make: () => Value): Value {
    const value = this.entries.has(key) ? this.entries.get(key)! : make();
    this.entries.delete(key);
    this.entries.set(key, value);
    if (this.entries.size > this.capacity) {
      const [oldest, stale] = this.entries.entries().next().value!;
      this.entries.delete(oldest);
      this.evict(stale);
    }
    return value;
  }

  clear(): void {
    for (const value of this.entries.values()) this.evict(value);
    this.entries.clear();
  }
}
