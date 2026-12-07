import { afterEach, describe, expect, it, vi } from "vitest";

interface FakeIdbHarness {
  records: Map<string, unknown>;
  indexedDB: IDBFactory;
}

function createFakeIndexedDb(options: { openFails?: boolean } = {}): FakeIdbHarness {
  const records = new Map<string, unknown>();

  const store = {
    get: (key: string) => {
      const request: { result?: unknown; onsuccess?: (() => void) | null } = {
        result: records.get(key),
      };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
    getAllKeys: () => {
      const request: { result: string[]; onsuccess?: (() => void) | null } = {
        result: [...records.keys()],
      };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
    put: (value: unknown, key: string) => {
      records.set(key, value);
      return {};
    },
    delete: (key: string) => {
      records.delete(key);
      return {};
    },
  };

  const fakeIndexedDb = {
    open: () => {
      const request: {
        result: unknown;
        onupgradeneeded?: (() => void) | null;
        onsuccess?: (() => void) | null;
        onerror?: (() => void) | null;
      } = {
        result: {
          objectStoreNames: { contains: () => true },
          createObjectStore: vi.fn(),
          close: vi.fn(),
          onversionchange: null,
          transaction: () => ({ objectStore: () => store }),
        },
      };
      queueMicrotask(() => {
        if (options.openFails) request.onerror?.();
        else request.onsuccess?.();
      });
      return request;
    },
  } as unknown as IDBFactory;

  return { records, indexedDB: fakeIndexedDb };
}

async function flushAsync(): Promise<void> {
  for (let i = 0; i < 6; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

const URL_A = "/music/a.m4a";
const URL_B = "/music/b.m4a";

function okResponse(body: Blob): Response {
  return new Response(body, { status: 200 });
}

async function loadModule(): Promise<typeof import("./musicCache.ts")> {
  return import("./musicCache.ts");
}

describe("musicCache", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("returns a stored blob without fetching", async () => {
    const harness = createFakeIndexedDb();
    vi.stubGlobal("indexedDB", harness.indexedDB);
    const stored = new Blob(["stored"]);
    harness.records.set(URL_A, stored);
    const fetcher = vi.fn<typeof fetch>();
    const { cachedMusic } = await loadModule();

    const blob = await cachedMusic(URL_A, fetcher);

    expect(blob).toBe(stored);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("fetches a miss, stores it, and hits the store next time", async () => {
    const harness = createFakeIndexedDb();
    vi.stubGlobal("indexedDB", harness.indexedDB);
    const fetched = new Blob(["fetched"]);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(okResponse(fetched));
    const { cachedMusic } = await loadModule();

    const first = await cachedMusic(URL_A, fetcher);
    await flushAsync();
    const second = await cachedMusic(URL_A, fetcher);

    expect(first).toBeInstanceOf(Blob);
    expect(await first?.text()).toBe("fetched");
    expect(harness.records.get(URL_A)).toBeInstanceOf(Blob);
    expect(second).toBe(harness.records.get(URL_A));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("fetches once for two concurrent calls", async () => {
    const harness = createFakeIndexedDb();
    vi.stubGlobal("indexedDB", harness.indexedDB);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(okResponse(new Blob(["x"])));
    const { cachedMusic } = await loadModule();

    const first = cachedMusic(URL_A, fetcher);
    const second = cachedMusic(URL_A, fetcher);

    expect(second).toBe(first);
    await Promise.all([first, second]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("returns undefined and stores nothing when fetch is not ok", async () => {
    const harness = createFakeIndexedDb();
    vi.stubGlobal("indexedDB", harness.indexedDB);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 404 }));
    const { cachedMusic } = await loadModule();

    const blob = await cachedMusic(URL_A, fetcher);
    await flushAsync();

    expect(blob).toBeUndefined();
    expect(harness.records.size).toBe(0);
  });

  it("returns undefined when fetch throws", async () => {
    const harness = createFakeIndexedDb();
    vi.stubGlobal("indexedDB", harness.indexedDB);
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("offline"));
    const { cachedMusic } = await loadModule();

    await expect(cachedMusic(URL_A, fetcher)).resolves.toBeUndefined();
  });

  it("fetches when the stored value is not a blob", async () => {
    const harness = createFakeIndexedDb();
    vi.stubGlobal("indexedDB", harness.indexedDB);
    harness.records.set(URL_A, "corrupt");
    const fetched = new Blob(["fresh"]);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(okResponse(fetched));
    const { cachedMusic } = await loadModule();

    const blob = await cachedMusic(URL_A, fetcher);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await blob?.text()).toBe("fresh");
  });

  it("fetches every time without indexedDB and never throws", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => okResponse(new Blob(["y"])));
    const { cachedMusic } = await loadModule();

    const first = await cachedMusic(URL_A, fetcher);
    const second = await cachedMusic(URL_A, fetcher);

    expect(await first?.text()).toBe("y");
    expect(second).toBeInstanceOf(Blob);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("fetches without storing when the database fails to open", async () => {
    const harness = createFakeIndexedDb({ openFails: true });
    vi.stubGlobal("indexedDB", harness.indexedDB);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(okResponse(new Blob(["z"])));
    const { cachedMusic } = await loadModule();

    const blob = await cachedMusic(URL_A, fetcher);
    await flushAsync();

    expect(await blob?.text()).toBe("z");
    expect(harness.records.size).toBe(0);
  });

  it("deletes keys not kept and retains the kept ones", async () => {
    const harness = createFakeIndexedDb();
    vi.stubGlobal("indexedDB", harness.indexedDB);
    harness.records.set(URL_A, new Blob(["a"]));
    harness.records.set(URL_B, new Blob(["b"]));
    const { pruneMusicCache } = await loadModule();

    await pruneMusicCache([URL_B]);

    expect([...harness.records.keys()]).toEqual([URL_B]);
  });

  it("resolves when pruning without indexedDB", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const { pruneMusicCache } = await loadModule();

    await expect(pruneMusicCache([URL_A])).resolves.toBeUndefined();
  });
});
