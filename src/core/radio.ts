import { countryFlag, normalizeCountryCode } from '@/data/countries';
import { loadRadioCountryCounts, loadRadioStations } from '@/lib/radioResolver';
import { cachedSearch, readSearchCache, searchCacheKey, searchTtl, writeSearchCache, type SearchCacheOptions } from './search-cache';
import { readPersistent, savePersistent } from './persistent-cache';

export { countryFlag };
export const radioGenres = ['Pop','Rock','Lo-Fi','Jazz','Classical','Electronic','News','Ambient'] as const;
export type RadioOptions = { countryCode?: string; tag?: string };

const countryCountKey = 'radio-country-counts';
const countsGrace = 7 * 24 * 60 * 60000;
type CountryCounts = ReadonlyMap<string, number>;
let pendingCountryCounts: Promise<CountryCounts> | undefined;

export async function cachedRadioCountryCounts() {
  const current = readSearchCache<CountryCounts>(countryCountKey, true);
  if (current) return current;
  const entry = await readPersistent<CountryCounts>(countryCountKey);
  if (!entry || !(entry.value instanceof Map)) return undefined;
  const refreshed = readSearchCache<CountryCounts>(countryCountKey);
  return refreshed ?? writeSearchCache(countryCountKey, entry.value, entry.freshUntil - Date.now(), entry.expiresAt - entry.freshUntil);
}

export async function fetchRadioCountryCounts() {
  await cachedRadioCountryCounts();
  const current = readSearchCache<CountryCounts>(countryCountKey);
  if (current) return current;
  pendingCountryCounts ??= loadRadioCountryCounts(AbortSignal.timeout(4000)).then(counts => {
    if (!counts.size) return readSearchCache<CountryCounts>(countryCountKey, true) ?? counts;
    writeSearchCache(countryCountKey, counts, searchTtl, countsGrace);
    const deadline = Date.now() + searchTtl;
    void savePersistent(countryCountKey, counts, deadline, deadline + countsGrace);
    return counts;
  }).finally(() => { pendingCountryCounts = undefined; });
  return pendingCountryCounts;
}

export function radioSearch(phrase: string, page = 0, signal?: AbortSignal, { countryCode, tag }: RadioOptions = {}, cacheOptions?: SearchCacheOptions) {
  const name = phrase.trim().slice(0, 120);
  const country = normalizeCountryCode(countryCode);
  const genre = tag?.trim().toLowerCase().slice(0, 40) || '';
  return cachedSearch(searchCacheKey('radio', name.toLowerCase(), country, genre, page),
    () => loadRadioStations(name, country, genre, page, signal), signal, cacheOptions);
}
