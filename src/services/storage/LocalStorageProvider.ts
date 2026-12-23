import type { PreferenceProvider } from './StorageProvider';

const memoryFallback = new Map<string, string>();

export class LocalStorageProvider implements PreferenceProvider {
  private readonly prefix: string;

  constructor(prefix = 'chess_academy_') {
    this.prefix = prefix;
  }

  private isBrowserStorageAvailable(): boolean {
    try {
      return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
    } catch {
      return false;
    }
  }

  getItem(key: string): string | null {
    const fullKey = `${this.prefix}${key}`;
    if (!this.isBrowserStorageAvailable()) {
      return memoryFallback.get(fullKey) ?? null;
    }
    try {
      return window.localStorage.getItem(fullKey);
    } catch {
      return memoryFallback.get(fullKey) ?? null;
    }
  }

  setItem(key: string, value: string): void {
    const fullKey = `${this.prefix}${key}`;
    if (!this.isBrowserStorageAvailable()) {
      memoryFallback.set(fullKey, value);
      return;
    }
    try {
      window.localStorage.setItem(fullKey, value);
    } catch {
      memoryFallback.set(fullKey, value);
    }
  }

  removeItem(key: string): void {
    const fullKey = `${this.prefix}${key}`;
    memoryFallback.delete(fullKey);
    if (!this.isBrowserStorageAvailable()) return;
    try {
      window.localStorage.removeItem(fullKey);
    } catch {
      // Ignore restricted storage environments
    }
  }
}
