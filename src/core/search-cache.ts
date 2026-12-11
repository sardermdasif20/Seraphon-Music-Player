import { create } from 'zustand';

type Entry = { expires: number; staleUntil: number; data: unknown };
const limit = 280;
export const searchTtl = 15 * 60000;
export const searchFailureTtl = 30000;
export const useSearchCache = create<{ entries: Map<string, Entry> }>(() => ({ entries: new Map() }));

export function searchCacheKey(...parts: unknown[]) {
  return JSON.stringify(parts);
}

export function readSearchCache<T>(key: string, stale = false): T | undefined {
  const entries = useSearchCache.getState().entries;
  const entry = entries.get(key);
  if (!entry) return undefined;
  entries.delete(key);
  if (entry.staleUntil <= Date.now()) return undefined;
  entries.set(key, entry);
  if (!stale && entry.expires <= Date.now()) return undefined;
  return entry.data as T;
}

export function writeSearchCache<T>(key: string, data: T, ttl = searchTtl, staleFor = 0): T {
  const entries = useSearchCache.getState().entries;
  entries.delete(key);
  while (entries.size >= limit) entries.delete(entries.keys().next().value!);
  const expires = Date.now() + ttl;
  entries.set(key, { data, expires, staleUntil: expires + staleFor });
  return data;
}

export function removeSearchCache(key: string, item: unknown) {
  const entries = useSearchCache.getState().entries;
  if (entries.get(key)?.data === item) entries.delete(key);
}

export type SearchCacheOptions = { failureTtl?: number; retryUnavailable?: boolean; refresh?: boolean };
type SearchOutcome<T> = { ok: true; data: T } | { ok: false; error: unknown };

export async function cachedSearch<T>(key: string, load: () => Promise<T>, signal?: AbortSignal,
  { failureTtl, retryUnavailable, refresh }: SearchCacheOptions = {}) {
  if (signal?.aborted) throw signal.reason;
  const hit = readSearchCache<SearchOutcome<T>>(key);
  if (hit?.ok && !refresh) return hit.data;
  if (hit?.ok === false && !retryUnavailable && !refresh) throw hit.error;
  try {
    const data = await load();
    if (signal?.aborted) throw signal.reason;
    writeSearchCache<SearchOutcome<T>>(key, { ok: true, data });
    return data;
  } catch (error) {
    if (failureTtl && !signal?.aborted && !readSearchCache<SearchOutcome<T>>(key)?.ok) {
      writeSearchCache<SearchOutcome<T>>(key, { ok: false, error }, failureTtl);
    }
    throw error;
  }
}
