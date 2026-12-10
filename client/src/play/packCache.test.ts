import { afterEach, describe, expect, it, vi } from "vitest";
import type { BakedCityPack } from "../render/cityPack.ts";

vi.mock("../app/api.ts", () => ({ fetchCityPack: vi.fn() }));
vi.mock("../render/cityPack.ts", () => ({ unpackCityPack: vi.fn() }));

interface FakeIdbHarness {
  openedNames: string[];
  deletedNames: string[];
  stores: Map<string, Map<string, ArrayBuffer>>;
  indexedDB: IDBFactory;
}

function createFakeIndexedDb(): FakeIdbHarness {
  const openedNames: string[] = [];
  const deletedNames: string[] = [];
  const stores = new Map<string, Map<string, ArrayBuffer>>();

  function fireSuccess(request: { result?: unknown; onsuccess?: (() => void) | null }): void {
    queueMicrotask(() => {
      request.onsuccess?.();
    });
  }

  const fakeIndexedDB = {
    deleteDatabase: vi.fn((name: string) => {
      deletedNames.push(name);
      stores.delete(name);
      const req: { onsuccess?: (() => void) | null; onerror?: (() => void) | null } = {};
      fireSuccess(req);
      return req as unknown as IDBOpenDBRequest;
    }),
    open: vi.fn((name: string) => {
      openedNames.push(name);
      let store = stores.get(name);
      const needsUpgrade = !store;
      if (!store) {
        store = new Map<string, ArrayBuffer>();
        stores.set(name, store);
      }
      const db = {
        objectStoreNames: { contains: () => !needsUpgrade },
        createObjectStore: vi.fn(),
        close: vi.fn(),
        onversionchange: null,
        transaction: () => ({
          objectStore: () => ({
            get: (key: string) => {
              const req: { result?: unknown; onsuccess?: (() => void) | null } = {
                result: store.get(key),
              };
              fireSuccess(req);
              return req;
            },
            getAllKeys: () => {
              const req: { result: string[]; onsuccess?: (() => void) | null } = {
                result: [...store.keys()],
              };
              fireSuccess(req);
              return req;
            },
            put: (value: ArrayBuffer, key: string) => {
              store.set(key, value);
              return {};
            },
            delete: (key: string) => {
              store.delete(key);
              return {};
            },
          }),
        }),
      };
      const openReq: {
        result: typeof db;
        onupgradeneeded?: (() => void) | null;
        onsuccess?: (() => void) | null;
        onerror?: (() => void) | null;
      } = { result: db };
      queueMicrotask(() => {
        if (needsUpgrade) openReq.onupgradeneeded?.();
        openReq.onsuccess?.();
      });
      return openReq as unknown as IDBOpenDBRequest;
    }),
  } as unknown as IDBFactory;

  return { openedNames, deletedNames, stores, indexedDB: fakeIndexedDB };
}

async function flushAsync(): Promise<void> {
  for (let i = 0; i < 6; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

const originalIndexedDb = globalThis.indexedDB;

describe("packCache", () => {
  afterEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    Object.defineProperty(globalThis, "indexedDB", {
      value: originalIndexedDb,
      configurable: true,
      writable: true,
    });
  });

  it("uses a poki_ignore IndexedDB name, cleans up the legacy DB once, and evicts stale hashes", async () => {
    const harness = createFakeIndexedDb();
    Object.defineProperty(globalThis, "indexedDB", {
      value: harness.indexedDB,
      configurable: true,
      writable: true,
    });

    const api = await import("../app/api.ts");
    const cityPack = await import("../render/cityPack.ts");
    const { loadBakedCityPack } = await import("./packCache.ts");

    const fetchCityPack = vi.mocked(api.fetchCityPack);
    const unpackCityPack = vi.mocked(cityPack.unpackCityPack);

    const bufLondonV1 = new ArrayBuffer(8);
    const bufSoho = new ArrayBuffer(8);
    const bufLondonV2 = new ArrayBuffer(8);

    fetchCityPack
      .mockResolvedValueOnce(bufLondonV1)
      .mockResolvedValueOnce(bufSoho)
      .mockResolvedValueOnce(bufLondonV2);

    unpackCityPack.mockImplementation((buf) => {
      if (buf === bufLondonV1) return { cityHash: "hash-a" } as unknown as BakedCityPack;
      if (buf === bufSoho) return { cityHash: "hash-soho" } as unknown as BakedCityPack;
      return { cityHash: "hash-b" } as unknown as BakedCityPack;
    });

    await loadBakedCityPack("london", "desktop", "hash-a");
    await flushAsync();

    expect(harness.openedNames).toHaveLength(1);
    expect(harness.openedNames[0]!.startsWith("poki_ignore")).toBe(true);
    expect(harness.deletedNames).toEqual(["taxiworld-city-packs"]);

    await loadBakedCityPack("london-soho", "desktop", "hash-soho");
    await loadBakedCityPack("london", "desktop", "hash-b");
    await flushAsync();

    // Legacy DB deletion only runs once on first openDatabase().
    expect(harness.deletedNames).toEqual(["taxiworld-city-packs"]);

    const storedKeys = [...(harness.stores.get(harness.openedNames[0]!)?.keys() ?? [])];
    expect(storedKeys.every((key) => key.startsWith("poki_ignore"))).toBe(true);
    expect(storedKeys.some((key) => key.includes("london:desktop:hash-a"))).toBe(false);
    expect(storedKeys.some((key) => key.includes("london:desktop:hash-b"))).toBe(true);
    expect(fetchCityPack).toHaveBeenCalledWith("london", "desktop", "hash-soho");
    expect(storedKeys.some((key) => key.includes("london-soho"))).toBe(false);

    const bufWestminster = new ArrayBuffer(8);
    fetchCityPack.mockResolvedValueOnce(bufWestminster);
    unpackCityPack.mockReturnValueOnce({ cityHash: "hash-west" } as unknown as BakedCityPack);
    await loadBakedCityPack("london-westminster", "low", "hash-west");
    await flushAsync();
    expect(fetchCityPack).toHaveBeenCalledWith("london-westminster", "low", "hash-west");
    const updatedKeys = [...(harness.stores.get(harness.openedNames[0]!)?.keys() ?? [])];
    expect(updatedKeys.some((key) => key.includes("london-westminster:low:hash-west"))).toBe(true);
  });
});
