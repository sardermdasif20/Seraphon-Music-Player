import { createStore, del, delMany, entries, get, set, update } from 'idb-keyval';

type RecordEntry<T> = { value: T; freshUntil: number; expiresAt: number; writtenAt: number };
let database: ReturnType<typeof createStore> | undefined;
const db = () => database ??= createStore('seraphon-cache-v1', 'entries');
let writes = 0;
const diskLimit = 160;

export async function readPersistent<T>(key: string): Promise<RecordEntry<T> | undefined> {
  try {
    const entry = await get<RecordEntry<T>>(key, db());
    if (entry && entry.expiresAt > Date.now()) return entry;
  } catch { /* IndexedDB is optional for playback. */ }
}

export async function savePersistent<T>(key: string, value: T, freshUntil: number, expiresAt = freshUntil) {
  try {
    await set(key, { value, freshUntil, expiresAt, writtenAt: Date.now() }, db());
    if (++writes % 24 !== 1) return;
    const cutoff = Date.now();
    const all = await entries<string, RecordEntry<unknown>>(db());
    const expired = all.filter(([, entry]) => !entry || entry.expiresAt <= cutoff);
    const excess = all.filter(([, entry]) => entry && entry.expiresAt > cutoff)
      .sort((a, b) => b[1].writtenAt - a[1].writtenAt).slice(diskLimit);
    const stale = [...expired, ...excess];
    if (stale.length) await delMany(stale.map(([name]) => name), db());
  } catch { /* Continue using the memory cache. */ }
}

export async function forgetPersistent(key: string, expectedDeadline?: number) {
  try {
    if (expectedDeadline === undefined) await del(key, db());
    else await update<RecordEntry<unknown> | undefined>(key,
      current => current?.freshUntil === expectedDeadline ? undefined : current, db());
  } catch { /* The current playback request can still refresh the source. */ }
}
