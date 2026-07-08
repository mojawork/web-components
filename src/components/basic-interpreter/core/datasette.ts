/**
 * The "datasette": LOAD/SAVE/VERIFY storage. The browser implementation is
 * backed by localStorage, the in-memory one keeps unit tests hermetic.
 */
export interface Storage64 {
  save(name: string, program: string): void;
  load(name: string): string | undefined;
  /** Program names for the LOAD"$" directory listing. */
  list(): string[];
}

export class MemoryDatasette implements Storage64 {
  private store = new Map<string, string>();

  save(name: string, program: string): void {
    this.store.set(name.toUpperCase(), program);
  }

  load(name: string): string | undefined {
    return this.store.get(name.toUpperCase());
  }

  list(): string[] {
    return [...this.store.keys()];
  }
}

const PREFIX = 'mwork-c64:';

export class LocalStorageDatasette implements Storage64 {
  save(name: string, program: string): void {
    localStorage.setItem(PREFIX + name.toUpperCase(), program);
  }

  load(name: string): string | undefined {
    return localStorage.getItem(PREFIX + name.toUpperCase()) ?? undefined;
  }

  list(): string[] {
    const names: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(PREFIX)) names.push(key.slice(PREFIX.length));
    }
    return names.sort();
  }
}
