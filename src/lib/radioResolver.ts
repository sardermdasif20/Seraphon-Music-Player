import { Capacitor } from '@capacitor/core';
import { normalizeArtwork } from '@/core/content-policy';
import { query, request } from '@/core/http';
import { safeUrl, type Track } from '@/core/model';
import { allCountries, normalizeCountryCode } from '@/data/countries';

const mirrors = ['de1', 'nl1', 'at1', 'de2', 'fi1', 'all'];
const agent = 'SeraphonApp/1.0';
const pageSize = 60;
type RadioAction = 'countries' | 'stations';
type RadioParams = Record<string, string | number>;

type CountryItem = { iso_3166_1?: string; stationcount?: number };
type StationItem = {
  stationuuid?: string; name?: string; url_resolved?: string; url?: string; favicon?: string; tags?: string;
  hls?: number; country?: string; countrycode?: string; homepage?: string; bitrate?: number; codec?: string;
};

function stagger(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

async function requestRadio<Row extends object, Result>(action: RadioAction, params: RadioParams,
  parse: (rows: Row[]) => Result[], caller?: AbortSignal): Promise<Result[]> {
  const scope = new AbortController();
  const abort = () => scope.abort(caller?.reason);
  caller?.throwIfAborted();
  caller?.addEventListener('abort', abort, { once: true });

  const { countrycode, ...common } = params;
  const exact = action === 'stations' && countrycode && !params.name && !params.tag;
  const endpoint = action === 'countries' ? '/json/countries' : exact
    ? '/json/stations/bycountrycodeexact/' + countrycode : '/json/stations/search';
  const native = Capacitor.isNativePlatform();
  let validEmpty = false;

  async function load(url: string, timeout: number) {
    const payload = await request<unknown>(url, scope.signal, timeout, agent);
    if (!Array.isArray(payload)) throw new Error('Invalid Radio Browser response.');
    const rows = parse(payload.filter((row): row is Row => !!row && typeof row === 'object'));
    if (rows.length) return rows;
    validEmpty = true;
    throw new Error('No matching entries from this mirror.');
  }

  const tasks = mirrors.map(async (mirror, index) => {
    await stagger(index * 270 + (native ? 0 : 150), scope.signal);
    const host = 'https://' + mirror + '.api.radio-browser.info';
    return load(query(host + endpoint, exact ? common : params), 2700);
  });
  if (!native) tasks.unshift(load(query('/api/radio', { action, ...params }), 3900));
  try { return await Promise.any(tasks); }
  catch (error) {
    caller?.throwIfAborted();
    if (validEmpty) return [];
    throw error;
  } finally {
    caller?.removeEventListener('abort', abort);
    scope.abort();
  }
}

export async function loadRadioCountryCounts(signal?: AbortSignal): Promise<ReadonlyMap<string, number>> {
  const rows = await requestRadio<CountryItem, readonly [string, number]>('countries', { limit: 500 }, items =>
    items.flatMap(item => {
      const code = typeof item.iso_3166_1 === 'string' ? normalizeCountryCode(item.iso_3166_1) : undefined;
      const count = item.stationcount;
      return code && typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? [[code, count] as const] : [];
    }), signal);
  const counts = new Map(rows);
  if (counts.size) counts.set(allCountries.code, [...counts.values()].reduce((total, count) => total + count, 0));
  return counts;
}

function radioAudioUrl(value?: string) {
  const secure = safeUrl(value);
  if (secure || !value) return secure;
  const permitsHttp = Capacitor.isNativePlatform() || typeof location !== 'undefined' && location.protocol === 'http:';
  if (!permitsHttp) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === 'http:' && !url.username && !url.password) return url.href;
  } catch { /* Ignore malformed station addresses. */ }
}

export function loadRadioStations(name: string, countryCode: string | undefined, tag: string, page: number, signal?: AbortSignal) {
  const params = {
    ...(countryCode && { countrycode: countryCode }), ...(name && { name }), ...(tag && { tag }),
    limit: pageSize, offset: pageSize * page, hidebroken: 'true', order: 'clickcount', reverse: 'true',
  };
  return requestRadio<StationItem, Track>('stations', params, rows => rows.flatMap(item => {
    const code = typeof item.countrycode === 'string' ? item.countrycode.trim().toUpperCase() : undefined;
    if (countryCode && code !== countryCode) return [];
    const urls = [...new Set([radioAudioUrl(item.url_resolved), radioAudioUrl(item.url)].filter((url): url is string => Boolean(url)))];
    const title = typeof item.name === 'string' ? item.name.trim() : '';
    if (!urls.length || !title || !item.stationuuid) return [];
    const tags = (item.tags || '').split(',').map(value => value.trim()).filter(Boolean).slice(0, 15);
    const homepage = normalizeArtwork(item.homepage);
    const favicon = normalizeArtwork(item.favicon, homepage);
    return [{
      id: 'radio:' + item.stationuuid, title, artist: item.country || 'Live radio', uploader: title, live: true,
      country: item.country, countryCode: code, bitRate: item.bitrate || undefined, codec: item.codec || undefined,
      artwork: favicon, tags, genre: tags[0], homepage, sourceUrl: safeUrl(item.homepage),
      streams: urls.map((url, index) => ({
        provider: 'radio' as const, id: item.stationuuid, url, hls: (index === 0 && Boolean(item.hls)) || /\.m3u8(\?|$)/i.test(url),
      })),
    }];
  }), signal);
}
