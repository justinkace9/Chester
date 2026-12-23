/**
 * Persistent browser audio cache backed by IndexedDB.
 * Stores synthesized Gemini TTS WAV clips so hints, tactical explanations,
 * and narrated walkthrough lines play immediately even after a page reload.
 */

const DB_NAME = 'chess_academy_voice_cache_v1';
const STORE_NAME = 'clips';
const DB_VERSION = 1;
const MAX_ENTRIES = 120;
const MAX_TOTAL_BYTES = 35 * 1024 * 1024; // 35 MB cap

export interface CachedVoiceClip {
  key: string;
  data: ArrayBuffer;
  byteSize: number;
  lastUsedAt: number;
  createdAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIdbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (!isIdbAvailable()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('lastUsedAt', 'lastUsedAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

/**
 * Pure helper computing which oldest keys should be evicted to keep cache within LRU limits.
 * Exported directly for unit testing.
 */
export function selectEvictionKeys(
  entries: Array<{ key: string; byteSize: number; lastUsedAt: number }>,
  maxEntries = MAX_ENTRIES,
  maxBytes = MAX_TOTAL_BYTES
): string[] {
  const sorted = [...entries].sort((a, b) => a.lastUsedAt - b.lastUsedAt);
  let totalEntries = sorted.length;
  let totalBytes = sorted.reduce((sum, e) => sum + e.byteSize, 0);
  const toEvict: string[] = [];

  for (const item of sorted) {
    if (totalEntries <= maxEntries && totalBytes <= maxBytes) break;
    toEvict.push(item.key);
    totalEntries -= 1;
    totalBytes -= item.byteSize;
  }

  return toEvict;
}

export async function getPersistedVoiceClip(key: string): Promise<ArrayBuffer | null> {
  const db = await openCacheDb();
  if (!db) return null;

  return new Promise<ArrayBuffer | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const rec = req.result as CachedVoiceClip | undefined;
        if (!rec || !rec.data) {
          resolve(null);
          return;
        }
        // Touch recency asynchronously without blocking playback
        rec.lastUsedAt = Date.now();
        try {
          store.put(rec);
        } catch {
          // Ignore LRU touch error
        }
        resolve(rec.data.slice(0));
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePersistedVoiceClip(key: string, data: ArrayBuffer): Promise<void> {
  if (!data || data.byteLength < 64) return;
  const db = await openCacheDb();
  if (!db) return;

  const now = Date.now();
  const cloned = data.slice(0);
  const record: CachedVoiceClip = {
    key,
    data: cloned,
    byteSize: cloned.byteLength,
    lastUsedAt: now,
    createdAt: now,
  };

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  // Best-effort LRU pruning
  try {
    const meta: Array<{ key: string; byteSize: number; lastUsedAt: number }> = await new Promise(
      (resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const all = (req.result as CachedVoiceClip[]) ?? [];
          resolve(all.map((r) => ({ key: r.key, byteSize: r.byteSize, lastUsedAt: r.lastUsedAt })));
        };
        req.onerror = () => resolve([]);
      }
    );

    const evictKeys = selectEvictionKeys(meta);
    if (evictKeys.length > 0) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const k of evictKeys) store.delete(k);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  } catch {
    // Ignore pruning failures
  }
}

export async function clearPersistedVoiceCache(): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Encodes Float32 mono PCM chunks into a standard 16-bit PCM WAV ArrayBuffer
 * so completed streamed responses can be saved directly to IndexedDB.
 */
export function encodeFloat32ChunksAsWav(chunks: Float32Array[], sampleRate = 24000): ArrayBuffer | null {
  const totalSamples = chunks.reduce((sum, c) => sum + c.length, 0);
  if (totalSamples === 0) return null;

  const buffer = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, totalSamples * 2, true);

  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const clamped = Math.max(-1, Math.min(1, chunk[i]));
      view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
      offset += 2;
    }
  }

  return buffer;
}
