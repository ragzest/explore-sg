import { fresh, revive, type Save } from './progress';

/**
 * Where a player's progress is kept. The game knows nothing else about it, so a server can take over by offering the same
 * three functions. Until then it stays in this browser.
 */
export interface Store { load(): Promise<Save>; save(s: Save): Promise<boolean>; /** Called when the same player goes on in another tab. */ watch(changed: (s: Save) => void): () => void }

const KEY = 'explore-sg:game', SPARE = `${KEY}:before`;
export const id = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
export const read = (text: string | null): Save | null => { try { return text ? revive(JSON.parse(text), Date.now(), id()) : null; } catch { return null; } };

export const onDevice: Store = {
  async load() {
    try {
      const text = localStorage.getItem(KEY), s = read(text) ?? read(localStorage.getItem(SPARE));
      // Something is there that this version cannot read: keep it rather than write over it
      if (text && !read(text)) localStorage.setItem(`${KEY}:unread`, text);
      if (s) { localStorage.setItem(SPARE, JSON.stringify(s)); return s; }
    } catch { /* storage may be switched off */ }
    return fresh(Date.now(), id());
  },
  async save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } },
  watch(changed) {
    const on = (e: StorageEvent) => { if (e.key === KEY) { const s = read(e.newValue); if (s) changed(s); } };
    addEventListener('storage', on);
    return () => removeEventListener('storage', on);
  },
};
