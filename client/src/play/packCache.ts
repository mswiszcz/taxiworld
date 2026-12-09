import {
  CITY_PACK_VERSION,
  levelDataId,
  type CityPackQuality,
  type LevelId,
} from "@taxiworld/shared";
import { fetchCityPack } from "../app/api.ts";
import { unpackCityPack, type BakedCityPack } from "../render/cityPack.ts";

const DB_NAME = "poki_ignore_taxiworld_city_packs";
const LEGACY_DB_NAME = "taxiworld-city-packs";
const DB_VERSION = 1;
const STORE_NAME = "packs";
const MEMORY_LIMIT = 2;

const bufferCache = new Map<string, Promise<ArrayBuffer | undefined>>();
let dbPromise: Promise<IDBDatabase | null> | undefined;
let legacyCleaned = false;

function packKey(level: LevelId, quality: CityPackQuality, hash: string | undefined): string {
  const dataId = levelDataId(level);
  return `poki_ignore:${dataId}:${quality}:${hash ?? "latest"}:v${CITY_PACK_VERSION}`;
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (!legacyCleaned) {
    legacyCleaned = true;
    try {
      indexedDB.deleteDatabase(LEGACY_DB_NAME);
    } catch {
      // Best-effort cleanup of legacy unprefixed database.
    }
  }
  dbPromise ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = undefined;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = undefined;
        resolve(null);
      };
    } catch {
      dbPromise = undefined;
      resolve(null);
    }
  });
  return dbPromise;
}

async function readIdb(key: string): Promise<ArrayBuffer | undefined> {
  const db = await openDatabase();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result instanceof ArrayBuffer ? req.result : undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function writeIdb(key: string, stalePrefix: string, buffer: ArrayBuffer): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const keysReq = store.getAllKeys();
    keysReq.onsuccess = () => {
      for (const existing of keysReq.result) {
        if (typeof existing === "string" && existing.startsWith(stalePrefix) && existing !== key) {
          store.delete(existing);
        }
      }
      store.put(buffer, key);
    };
  } catch {
    // Best-effort persistent cache.
  }
}

function touchMemory(key: string, promise: Promise<ArrayBuffer | undefined>): void {
  bufferCache.delete(key);
  bufferCache.set(key, promise);
  for (const oldest of bufferCache.keys()) {
    if (bufferCache.size <= MEMORY_LIMIT) break;
    bufferCache.delete(oldest);
  }
}

function loadPackBuffer(
  level: LevelId,
  quality: CityPackQuality,
  hash?: string,
): Promise<ArrayBuffer | undefined> {
  const dataId = levelDataId(level);
  const key = packKey(dataId, quality, hash);
  const cached = bufferCache.get(key);
  if (cached) {
    touchMemory(key, cached);
    return cached;
  }

  const task = (async (): Promise<ArrayBuffer | undefined> => {
    try {
      if (hash) {
        const stored = await readIdb(key);
        if (stored) return stored;
        const inFlight = bufferCache.get(packKey(dataId, quality, undefined));
        if (inFlight) {
          const shared = await inFlight;
          if (shared) return shared;
        }
      }
      const downloaded = await fetchCityPack(dataId, quality, hash);
      if (!downloaded) return undefined;
      return downloaded;
    } catch {
      return undefined;
    }
  })();

  touchMemory(key, task);
  void task.then((result) => {
    if (!result && bufferCache.get(key) === task) bufferCache.delete(key);
  });
  return task;
}

/**
 * Loads and unpacks a pre-baked binary city pack from memory, IndexedDB, or the server.
 * Unpacks fresh Three.js BufferGeometries per call (~0.2 ms) so scene disposal never corrupts cache.
 */
export async function loadBakedCityPack(
  level: LevelId,
  quality: CityPackQuality,
  hash?: string,
): Promise<BakedCityPack | undefined> {
  const dataId = levelDataId(level);
  const buffer = await loadPackBuffer(dataId, quality, hash);
  if (!buffer) return undefined;
  try {
    const unpacked = unpackCityPack(buffer);
    if (hash && unpacked.cityHash !== hash) {
      bufferCache.delete(packKey(dataId, quality, hash));
      bufferCache.delete(packKey(dataId, quality, undefined));
      return undefined;
    }
    const resolvedKey = packKey(dataId, quality, unpacked.cityHash);
    if (!bufferCache.has(resolvedKey)) touchMemory(resolvedKey, Promise.resolve(buffer));
    void writeIdb(resolvedKey, `poki_ignore:${dataId}:${quality}:`, buffer);
    return unpacked;
  } catch (error) {
    console.warn(`City pack "${level}/${quality}" failed; falling back to procedural`, error);
    return undefined;
  }
}
