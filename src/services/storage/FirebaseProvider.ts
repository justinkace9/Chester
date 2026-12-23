import type { StorageProvider, StoreName, StoredEntity } from './StorageProvider';

export class FirebaseProviderNotConfiguredError extends Error {
  constructor() {
    super(
      'FirebaseProvider is prepared as a future architectural extension and is not enabled in Phase 1. Continue using IndexedDBProvider for local-first storage.'
    );
    this.name = 'FirebaseProviderNotConfiguredError';
  }
}

/**
 * Architectural extension point for future Google Sign-In + Firestore sync.
 * Intentionally inactive in Phase 1.
 */
export class FirebaseProvider implements StorageProvider {
  readonly providerName = 'firebase_stub';

  async init(): Promise<void> {
    throw new FirebaseProviderNotConfiguredError();
  }

  async get<T extends StoredEntity>(_store: StoreName, _id: string): Promise<T | null> {
    throw new FirebaseProviderNotConfiguredError();
  }

  async getAll<T extends StoredEntity>(_store: StoreName): Promise<T[]> {
    throw new FirebaseProviderNotConfiguredError();
  }

  async put<T extends StoredEntity>(_store: StoreName, _value: T): Promise<void> {
    throw new FirebaseProviderNotConfiguredError();
  }

  async bulkPut<T extends StoredEntity>(_store: StoreName, _values: T[]): Promise<void> {
    throw new FirebaseProviderNotConfiguredError();
  }

  async delete(_store: StoreName, _id: string): Promise<void> {
    throw new FirebaseProviderNotConfiguredError();
  }

  async clear(_store: StoreName): Promise<void> {
    throw new FirebaseProviderNotConfiguredError();
  }

  async clearAll(): Promise<void> {
    throw new FirebaseProviderNotConfiguredError();
  }
}
