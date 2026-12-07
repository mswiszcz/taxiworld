export const MUSIC_DB_NAME = "poki_ignore_taxiworld_music";

const DB_VERSION = 1;
const STORE_NAME = "clips";

const inFlight = new Map<string, Promise<Blob | undefined>>();
let dbPromise: Promise<IDBDatabase | null> | undefined;

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  dbPromise ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(MUSIC_DB_NAME, DB_VERSION);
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

async function readStoredBlob(url: string): Promise<Blob | undefined> {
  const db = await openDatabase();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(url);
      request.onsuccess = () =>
        resolve(request.result instanceof Blob ? request.result : undefined);
      request.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function writeStoredBlob(url: string, blob: Blob): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  try {
    db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).put(blob, url);
  } catch {
    // Best-effort cache: a failed write only costs a refetch next time.
  }
}

async function fetchBlob(url: string, fetcher: typeof fetch): Promise<Blob | undefined> {
  try {
    const response = await fetcher(url);
    return response.ok ? await response.blob() : undefined;
  } catch {
    return undefined;
  }
}

async function loadClip(url: string, fetcher: typeof fetch): Promise<Blob | undefined> {
  const stored = await readStoredBlob(url);
  if (stored) return stored;
  const blob = await fetchBlob(url, fetcher);
  if (blob) void writeStoredBlob(url, blob);
  return blob;
}

export function cachedMusic(url: string, fetcher: typeof fetch = fetch): Promise<Blob | undefined> {
  const pending = inFlight.get(url);
  if (pending) return pending;
  const task = loadClip(url, fetcher);
  inFlight.set(url, task);
  void task.finally(() => inFlight.delete(url));
  return task;
}

export async function pruneMusicCache(keep: readonly string[]): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  const kept = new Set(keep);
  await new Promise<void>((resolve) => {
    try {
      const store = db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME);
      const keysRequest = store.getAllKeys();
      keysRequest.onsuccess = () => {
        for (const key of keysRequest.result) {
          if (typeof key === "string" && !kept.has(key)) store.delete(key);
        }
        resolve();
      };
      keysRequest.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
