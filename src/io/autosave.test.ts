import { describe, expect, it } from 'vitest';
import { AUTOSAVE_KEY, clearAutosave, readAutosave, writeAutosave, type KeyValueStore } from './autosave';

class MemoryStore implements KeyValueStore {
  readonly map = new Map<string, string>();
  constructor(private readonly limit = Infinity) {}
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (v.length > this.limit) {
      const e = new Error('full');
      e.name = 'QuotaExceededError';
      throw e;
    }
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

const rec = { savedAt: 1, dirty: true, name: 'a.webcad.json', project: '{}' };

describe('autosave record', () => {
  it('writes, reads and clears', () => {
    const s = new MemoryStore();
    expect(writeAutosave(s, rec)).toEqual({ ok: true });
    expect(readAutosave(s)).toEqual(rec);
    clearAutosave(s);
    expect(readAutosave(s)).toBeNull();
  });

  it('reports a full storage instead of losing data silently', () => {
    expect(writeAutosave(new MemoryStore(10), rec)).toEqual({ ok: false, reason: 'quota' });
  });

  it('reports unavailable storage', () => {
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    expect(writeAutosave(broken, rec)).toEqual({ ok: false, reason: 'unavailable' });
    expect(readAutosave(broken)).toBeNull();
    expect(() => clearAutosave(broken)).not.toThrow();
  });

  it('ignores malformed records', () => {
    const s = new MemoryStore();
    s.setItem(AUTOSAVE_KEY, '{bad');
    expect(readAutosave(s)).toBeNull();
    s.setItem(AUTOSAVE_KEY, JSON.stringify({ savedAt: 'x', dirty: true, project: '{}' }));
    expect(readAutosave(s)).toBeNull();
    s.setItem(AUTOSAVE_KEY, JSON.stringify({ savedAt: 1, dirty: false, project: '{}' }));
    expect(readAutosave(s)?.name).toBeNull();
  });
});
