import type { StorageProvider, StoreName, StoredEntity } from './StorageProvider';

const DB_NAME = 'chess_academy_db';
const DB_VERSION = 3;
const STORES: StoreName[] = [
  'profiles',
  'lessons',
  'quizzes',
  'games',
  'xp',
  'achievements',
  'videos',
  'puzzles',
  'openings',
];

function deepClone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Primary local-first persistence provider backed by IndexedDB.
 * Automatically falls back to an isolated in-memory store when IndexedDB
 * is unavailable (e.g., Node-based automated tests or restricted sandboxes).
 */
export class IndexedDBProvider implements StorageProvider {
  readonly providerName = 'indexeddb';
  private db: IDBDatabase | null = null;
  private initPromise: Promise<void> | null = null;
  private readonly memoryStores = new Map<StoreName, Map<string, StoredEntity>>();
  private useMemory = false;

  constructor(options?: { forceMemory?: boolean; dbName?: string }) {
    this.useMemory = Boolean(options?.forceMemory);
    this.dbName = options?.dbName ?? DB_NAME;
    for (const name of STORES) {
      this.memoryStores.set(name, new Map());
    }
  }

  private readonly dbName: string;

  async init(): Promise<void> {
    if (this.useMemory) return;
    if (this.db) return;
    if (this.initPromise) return this.initPromise;

    if (typeof indexedDB === 'undefined') {
      this.useMemory = true;
      return;
    }

    this.initPromise = new Promise<void>((resolve) => {
      try {
        const request = indexedDB.open(this.dbName, DB_VERSION);

        request.onupgradeneeded = () => {
          const database = request.result;
          for (const storeName of STORES) {
            if (!database.objectStoreNames.contains(storeName)) {
              database.createObjectStore(storeName, { keyPath: 'id' });
            }
          }
        };

        request.onsuccess = () => {
          this.db = request.result;
          this.db.onversionchange = () => {
            this.db?.close();
            this.db = null;
          };
          resolve();
        };

        request.onerror = () => {
          this.useMemory = true;
          resolve();
        };

        request.onblocked = () => {
          this.useMemory = true;
          resolve();
        };
      } catch {
        this.useMemory = true;
        resolve();
      }
    });

    return this.initPromise;
  }

  private getMemStore(store: StoreName): Map<string, StoredEntity> {
    let map = this.memoryStores.get(store);
    if (!map) {
      map = new Map();
      this.memoryStores.set(store, map);
    }
    return map;
  }

  async get<T extends StoredEntity>(store: StoreName, id: string): Promise<T | null> {
    await this.init();
    if (this.useMemory || !this.db) {
      const value = this.getMemStore(store).get(id);
      return value ? deepClone(value as T) : null;
    }

    return new Promise<T | null>((resolve, reject) => {
      const tx = this.db!.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(id);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error(`Failed reading ${store}/${id}`));
    });
  }

  async getAll<T extends StoredEntity>(store: StoreName): Promise<T[]> {
    await this.init();
    if (this.useMemory || !this.db) {
      return Array.from(this.getMemStore(store).values()).map((v) => deepClone(v as T));
    }

    return new Promise<T[]>((resolve, reject) => {
      const tx = this.db!.transaction(store, 'readonly');
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error(`Failed reading store ${store}`));
    });
  }

  async put<T extends StoredEntity>(store: StoreName, value: T): Promise<void> {
    await this.init();
    if (this.useMemory || !this.db) {
      this.getMemStore(store).set(value.id, deepClone(value));
      return;
    }

    return new Promise<void>((resolve, reject) => {
      const tx = this.db!.transaction(store, 'readwrite');
      tx.objectStore(store).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(`Failed saving to ${store}`));
    });
  }

  async bulkPut<T extends StoredEntity>(store: StoreName, values: T[]): Promise<void> {
    if (values.length === 0) return;
    await this.init();
    if (this.useMemory || !this.db) {
      const map = this.getMemStore(store);
      for (const value of values) {
        map.set(value.id, deepClone(value));
      }
      return;
    }

    return new Promise<void>((resolve, reject) => {
      const tx = this.db!.transaction(store, 'readwrite');
      const os = tx.objectStore(store);
      for (const value of values) {
        os.put(value);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(`Failed bulk saving to ${store}`));
    });
  }

  async delete(store: StoreName, id: string): Promise<void> {
    await this.init();
    if (this.useMemory || !this.db) {
      this.getMemStore(store).delete(id);
      return;
    }

    return new Promise<void>((resolve, reject) => {
      const tx = this.db!.transaction(store, 'readwrite');
      tx.objectStore(store).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(`Failed deleting ${store}/${id}`));
    });
  }

  async clear(store: StoreName): Promise<void> {
    await this.init();
    if (this.useMemory || !this.db) {
      this.getMemStore(store).clear();
      return;
    }

    return new Promise<void>((resolve, reject) => {
      const tx = this.db!.transaction(store, 'readwrite');
      tx.objectStore(store).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(`Failed clearing ${store}`));
    });
  }

  async clearAll(): Promise<void> {
    await this.init();
    if (this.useMemory || !this.db) {
      for (const name of STORES) {
        this.getMemStore(name).clear();
      }
      return;
    }

    return new Promise<void>((resolve, reject) => {
      const tx = this.db!.transaction(STORES, 'readwrite');
      for (const name of STORES) {
        tx.objectStore(name).clear();
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed clearing IndexedDB stores'));
    });
  }
}
