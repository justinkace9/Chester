export type StoreName =
  | 'profiles'
  | 'lessons'
  | 'quizzes'
  | 'games'
  | 'xp'
  | 'achievements'
  | 'videos'
  | 'puzzles'
  | 'openings';

export interface StoredEntity {
  id: string;
}

export interface StorageProvider {
  readonly providerName: string;
  init(): Promise<void>;
  get<T extends StoredEntity>(store: StoreName, id: string): Promise<T | null>;
  getAll<T extends StoredEntity>(store: StoreName): Promise<T[]>;
  put<T extends StoredEntity>(store: StoreName, value: T): Promise<void>;
  bulkPut<T extends StoredEntity>(store: StoreName, values: T[]): Promise<void>;
  delete(store: StoreName, id: string): Promise<void>;
  clear(store: StoreName): Promise<void>;
  clearAll(): Promise<void>;
}

export interface PreferenceProvider {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
