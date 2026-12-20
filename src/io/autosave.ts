/**
 * Autosave record kept in key-value storage (localStorage in the browser, injected by app).
 * Pure: no timers and no browser globals here.
 */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const AUTOSAVE_KEY = 'webcad.autosave.v1';

export interface AutosaveRecord {
  /** Epoch milliseconds. */
  readonly savedAt: number;
  /** True when the drawing changed after it was last saved to (or opened from) a file. */
  readonly dirty: boolean;
  /** File name the drawing was last saved as / opened from, if any. */
  readonly name: string | null;
  /** Project JSON (io/project.ts). */
  readonly project: string;
}

export type AutosaveWriteResult = { readonly ok: true } | { readonly ok: false; readonly reason: 'quota' | 'unavailable' };

export function writeAutosave(store: KeyValueStore, rec: AutosaveRecord): AutosaveWriteResult {
  try {
    store.setItem(AUTOSAVE_KEY, JSON.stringify(rec));
    return { ok: true };
  } catch (e) {
    const name = typeof e === 'object' && e !== null && 'name' in e ? String((e as { name: unknown }).name) : '';
    // Browsers name it QuotaExceededError (Firefox historically NS_ERROR_DOM_QUOTA_REACHED).
    const quota = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
    return { ok: false, reason: quota ? 'quota' : 'unavailable' };
  }
}

/** Reads the record; null when missing, unreadable or malformed. */
export function readAutosave(store: KeyValueStore): AutosaveRecord | null {
  let raw: string | null;
  try {
    raw = store.getItem(AUTOSAVE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const o: unknown = JSON.parse(raw);
    if (typeof o !== 'object' || o === null) return null;
    const r = o as Record<string, unknown>;
    if (typeof r.savedAt !== 'number' || typeof r.dirty !== 'boolean' || typeof r.project !== 'string') return null;
    return { savedAt: r.savedAt, dirty: r.dirty, name: typeof r.name === 'string' ? r.name : null, project: r.project };
  } catch {
    return null;
  }
}

export function clearAutosave(store: KeyValueStore): void {
  try {
    store.removeItem(AUTOSAVE_KEY);
  } catch {
    // Storage unavailable: nothing to clear.
  }
}
