/** The player's own pictures of what they found. They stay in this browser, beside the progress and not in it, because of their size. */
const NAME = 'explore-sg-game', TABLE = 'photos', urls = new Map<string, string>();
let base: Promise<IDBDatabase> | undefined;
const open = () => base ??= new Promise((ok, fail) => {
  const r = indexedDB.open(NAME, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(TABLE);
  r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error);
});
const ask = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const db = await open();
  return new Promise<T>((ok, fail) => { const r = f(db.transaction(TABLE, mode).objectStore(TABLE)); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
};

/** Copies the middle of the picture that has just been drawn. */
export function snap(canvas: HTMLCanvasElement, id: string, then: () => void) {
  const small = document.createElement('canvas'), w = canvas.width, h = canvas.height, k = Math.min(w / 4, h / 3) * 0.86;
  small.width = 360; small.height = 270;
  small.getContext('2d')!.drawImage(canvas, (w - k * 4) / 2, (h - k * 3) * 0.3, k * 4, k * 3, 0, 0, 360, 270);
  small.toBlob((b) => {
    if (!b) return;
    urls.set(id, URL.createObjectURL(b));
    void ask('readwrite', (s) => s.put(b, id)).catch(() => {});
    then();
  }, 'image/jpeg', 0.82);
}
/** Address of a picture, or null when there is none. */
export async function photo(id: string): Promise<string | null> {
  const have = urls.get(id);
  if (have) return have;
  try {
    const b = await ask<Blob | undefined>('readonly', (s) => s.get(id));
    if (!b) return null;
    if (!urls.has(id)) urls.set(id, URL.createObjectURL(b));
    return urls.get(id)!;
  } catch { return null; }
}
