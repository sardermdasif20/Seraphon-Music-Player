import { Capacitor } from '@capacitor/core';
import { createStore, get, set } from 'idb-keyval';
import { fetchDeezer, type DeezerData, type DeezerTrack } from '@/core/catalog';
import { hasBlockedCreator, normalizeArtwork } from '@/core/content-policy';
import { query, request } from '@/core/http';
import { matchText, type Track } from '@/core/model';

export type ArtworkKind = 'track' | 'station' | 'artist' | 'album';
export type ArtworkSubject = {
  src?: string; title?: string; artist?: string; kind?: ArtworkKind;
  homepage?: string; album?: string; genres?: string;
};
type ArtworkContext = { blocked: readonly string[] };
type Cover = { url: string; minWidth?: number };
type CoverEntry = { url?: string; expires: number };
type DeezerAlbum = NonNullable<DeezerTrack['album']> & { artist?: { name?: string } };
type DeezerPortrait = { name?: string; picture_xl?: string; picture_big?: string; picture_medium?: string };
type AppleItem = { artworkUrl100?: string; artworkUrl60?: string; trackName?: string; collectionName?: string; artistName?: string };
type Credit = { name?: string; artist?: { name?: string } };
type Release = { id: string; title?: string; status?: string; 'artist-credit'?: Credit[]; 'release-group'?: { 'primary-type'?: string } };
type Recording = { title?: string; 'artist-credit'?: Credit[]; releases?: Release[] };

const releaseId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const memory = new Map<string, CoverEntry>();
const pending = new Map<string, Promise<string | undefined>>();
const createCoverStore = () => createStore('seraphon-artwork-v2', 'verified-covers');
let db: ReturnType<typeof createCoverStore> | undefined;
const work: (() => void)[] = [];
let activeLookups = 0;
let nextBrainz = 0;

export function trackArtwork(track: Track, src = track.artwork): ArtworkSubject {
  return {
    src, title: track.title, artist: track.artist, kind: track.live ? 'station' : 'track',
    homepage: track.live ? track.homepage || track.sourceUrl : undefined,
    album: track.album, genres: [track.genre, ...(track.tags || [])].filter(Boolean).join(' '),
  };
}

export function localArtwork(url?: string) {
  return url && /^(?:\/art\/[a-z0-9-]+\.(?:webp|svg)$|data:image\/(?:jpeg|png|webp|avif|gif);base64,|blob:)/i.test(url) ? url : undefined;
}

export function illustratedArtwork({ kind, genres }: ArtworkSubject) {
  const style = matchText(genres || '');
  if (/\b(?:classical|opera|baroque|orchestral|symphony)\b/.test(style)) return '/art/fallback-concert.svg';
  if (/\b(?:electronic|synthwave|techno|trance|dance|phonk|house|edm)\b/.test(style)) return '/art/fallback-neon.svg';
  if (/\b(?:jazz|blues|soul|acoustic|lo fi|lofi|bossa)\b/.test(style)) return '/art/fallback-jazz.svg';
  if (kind === 'station') return '/art/fallback-radio.svg';
  return '/art/fallback-vinyl.svg';
}

const removeBrackets = (value: string) => value.replace(/\([^()]*\)|\[[^\[\]]*\]/g, ' ');
const trimSpacing = (value: string) => value.replace(/\s+/g, ' ').trim();
const feature = /\s+(?:[-–—]\s*)?(?:ft\.?|feat\.?|featuring)\s+.+$/i;
const mediaTags = /(?:\s+(?:[-–—]\s*)?(?:official(?:\s+(?:music|lyric))?\s+(?:video|audio)|(?:music|lyric)\s+video|audio|lyrics?|visuali[sz]er|(?:(?:19|20)\d{2}\s+|[248]k\s+)?remaster(?:ed)?(?:\s+in\s+[248]k)?|[248]k|u?hd|hq))+$/i;

export function cleanMetadataForArtwork(title = '', artist = '') {
  const cleanArtist = trimSpacing(removeBrackets(artist)
    .replace(/\s+official\s*$/i, '').replace(feature, ''));
  const by = matchText(cleanArtist) === 'unknown artist' ? '' : cleanArtist;
  let cleanTitle = trimSpacing(removeBrackets(title)).replace(feature, '').replace(mediaTags, '').replace(/\s+[-–—]\s*$/, '').trim();
  const pair = cleanTitle.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (pair && by && matchText(pair[1]) === matchText(by)) cleanTitle = pair[2];
  return { title: (cleanTitle || title.trim()).slice(0, 135), artist: by.slice(0, 100) };
}

export function artworkKey(subject: ArtworkSubject, { blocked }: ArtworkContext) {
  return JSON.stringify([subject.kind, subject.src, subject.title, subject.artist, subject.homepage, subject.album, blocked]);
}

export function cachedArtwork(key: string) {
  const entry = memory.get(key);
  if (!entry) return undefined;
  memory.delete(key);
  if (entry.expires <= Date.now()) return undefined;
  memory.set(key, entry);
  return entry;
}

function remember(key: string, entry: CoverEntry) {
  memory.delete(key);
  if (memory.size >= 320) memory.delete(memory.keys().next().value!);
  memory.set(key, entry);
}

function imageWidth(url: string, timeout = 2400) {
  return new Promise<number>(resolve => {
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    const finish = (width: number) => {
      clearTimeout(timer);
      image.onload = image.onerror = null;
      if (!width) image.removeAttribute('src');
      resolve(width);
    };
    const timer = setTimeout(() => finish(0), timeout);
    image.onload = () => finish(image.naturalWidth);
    image.onerror = () => finish(0);
    image.src = url;
  });
}

function coverLoader(attempted: Set<string>) {
  const allowHttp = Capacitor.isNativePlatform() || location.protocol === 'http:';
  return async (covers: Cover[]) => {
    for (const { url, minWidth = 16 } of covers) {
      const source = normalizeArtwork(url);
      if (!source) continue;
      const secure = source.replace(/^http:/i, 'https:');
      const routes = allowHttp && source !== secure ? [secure, source] : [secure];
      for (const candidate of routes) {
        if (attempted.has(candidate)) continue;
        attempted.add(candidate);
        const width = await imageWidth(candidate);
        if (width >= minWidth) return candidate;
        if (width) break;
      }
    }
    return undefined;
  };
}

function metadataSlot<T>(task: () => Promise<T>) {
  return new Promise<T | undefined>(resolve => {
    const run = () => {
      activeLookups++;
      void task().then(resolve, () => resolve(undefined)).finally(() => { activeLookups--; work.shift()?.(); });
    };
    if (activeLookups < 6) run();
    else if (work.length < 64) work.push(run);
    else resolve(undefined);
  });
}

type Clean = ReturnType<typeof cleanMetadataForArtwork>;

function matches(clean: Clean, name: string | undefined, by: string | undefined, blocked: readonly string[]) {
  if (!name || hasBlockedCreator([by || ''], blocked)) return false;
  const candidate = cleanMetadataForArtwork(name, by);
  return matchText(candidate.title) === matchText(clean.title) &&
    (!clean.artist || matchText(candidate.artist) === matchText(clean.artist));
}

const coversOf = (...urls: (string | undefined)[]): Cover[] => urls.filter((url): url is string => Boolean(url)).map(url => ({ url }));
const deezerCovers = (album?: DeezerTrack['album']) => coversOf(album?.cover_xl, album?.cover_big, album?.cover_medium);

async function deezerArtwork(kind: ArtworkKind, clean: Clean, { blocked }: ArtworkContext) {
  const params = { q: [clean.title, clean.artist].filter(Boolean).join(' '), limit: 1 };
  if (kind === 'artist') {
    const result = await fetchDeezer<DeezerData & { data?: DeezerPortrait[] }>('search/artist', params, undefined, 2600);
    const row = result.data?.find(item => matches(clean, item.name, undefined, blocked));
    return coversOf(row?.picture_xl, row?.picture_big, row?.picture_medium);
  }
  if (kind === 'album') {
    const result = await fetchDeezer<DeezerData & { data?: DeezerAlbum[] }>('search/album', params, undefined, 2600);
    return deezerCovers(result.data?.find(row => matches(clean, row.title, row.artist?.name, blocked)));
  }
  const result = await fetchDeezer<DeezerData & { data?: DeezerTrack[] }>('search', params, undefined, 2600);
  return deezerCovers(result.data?.find(row => matches(clean, row.title, row.artist?.name, blocked))?.album);
}

async function itunesArtwork(kind: ArtworkKind, clean: Clean, { blocked }: ArtworkContext) {
  const params = { term: [clean.title, clean.artist].filter(Boolean).join(' '), media: 'music', entity: kind === 'album' ? 'album' : 'song', limit: 1 };
  const direct = query('https://itunes.apple.com/search', params);
  const local = query('/api/itunes', params);
  const urls = Capacitor.isNativePlatform() ? [direct] : [local, direct];
  const scope = new AbortController();
  try {
    const data = await Promise.any(urls.map(url => request<{ results?: AppleItem[] }>(url, scope.signal, 3400)));
    const item = data.results?.find(row => matches(clean, kind === 'album' ? row.collectionName : row.trackName, row.artistName, blocked));
    const original = normalizeArtwork(item?.artworkUrl100 || item?.artworkUrl60);
    return coversOf(original?.replace(/\/\d+x\d+(?:bb)?(?=\.[a-z]+(?:[?#]|$))/i, '/600x600bb'), original);
  } finally { scope.abort(); }
}

const lucid = (text: string) => '"' + text.replace(/["\\]/g, '') + '"';

async function brainzArtwork(kind: ArtworkKind, clean: Clean, album: string | undefined, { blocked }: ArtworkContext) {
  const delay = Math.max(0, nextBrainz - Date.now());
  nextBrainz = Date.now() + delay + 1100;
  if (delay) await new Promise(resolve => setTimeout(resolve, delay));
  const isAlbum = kind === 'album';
  const field = isAlbum ? 'release' : 'recording';
  const params = { fmt: 'json', limit: 5,
    query: field + ':' + lucid(clean.title) + (clean.artist ? ' AND artist:' + lucid(clean.artist) : '') };
  const result = await request<{ recordings?: Recording[]; releases?: Release[] }>(
    query('https://musicbrainz.org/ws/2/' + field, params), undefined, 3200);
  const matched = (row: Recording | Release) => (row['artist-credit'] || []).some(credit =>
    matches(clean, row.title, credit.name || credit.artist?.name, blocked));
  const releases = isAlbum ? (result.releases || []).filter(matched) :
    (result.recordings || []).filter(matched).flatMap(row => row.releases || []);
  const weight = (row: Release) => Number(Boolean(album && matchText(row.title) === matchText(album))) * 4 +
    Number(row['release-group']?.['primary-type'] === 'Album') * 2 + Number(row.status === 'Official');
  const ids = new Set(releases.filter(row => releaseId.test(row.id)).sort((a, b) => weight(b) - weight(a)).map(row => row.id));
  return [...ids].slice(0, 3).map(id => ({ url: 'https://coverartarchive.org/release/' + id + '/front-500' }));
}

async function wikiArtwork(title: string, kind: ArtworkKind) {
  const name = title.replace(/\|/g, ' ').trim().slice(0, 140);
  const qualifier = kind === 'station' ? 'radio station' : 'musician';
  const data = await request<{ query?: {
    pages?: { missing?: boolean; pageprops?: { disambiguation?: string }; thumbnail?: { source?: string } }[];
  } }>(query('https://en.wikipedia.org/w/api.php', {
    action: 'query', titles: name + '|' + name + ' (' + qualifier + ')', prop: 'pageimages|pageprops', format: 'json',
    formatversion: 2, piprop: 'thumbnail', pithumbsize: 500, pilicense: 'any', redirects: 1, origin: '*',
  }), undefined, 2900);
  return coversOf(...(data.query?.pages || []).filter(row => !row.missing && row.pageprops?.disambiguation === undefined)
    .map(row => row.thumbnail?.source));
}

function stationIcons(homepage?: string) {
  const url = normalizeArtwork(homepage);
  if (!url) return [];
  const domain = new URL(url).hostname.replace(/^www\./, '');
  if (!domain.includes('.') || /^\d+(?:\.\d+){3}$/.test(domain)) return [];
  return [
    { url: query('https://www.google.com/s2/favicons', { domain, sz: 256 }), minWidth: 24 },
    { url: 'https://icons.duckduckgo.com/ip3/' + domain + '.ico', minWidth: 24 },
  ];
}

async function findCover(subject: ArtworkSubject, context: ArtworkContext, attempted: Set<string>) {
  const load = coverLoader(attempted);
  const primary = await load(coversOf(subject.src));
  if (primary) return primary;
  const kind = subject.kind || 'track';
  const title = subject.title?.trim();
  if (!title) return undefined;
  if (kind === 'station') {
    return metadataSlot(async () => {
      const logo = await load(stationIcons(subject.homepage));
      if (logo) return logo;
      return load(await wikiArtwork(title, kind).catch(() => []));
    });
  }
  const clean = cleanMetadataForArtwork(title, kind === 'artist' ? '' : subject.artist);
  if (!clean.title) return undefined;
  return metadataSlot(async () => {
    const deezer = await load(await deezerArtwork(kind, clean, context).catch(() => []));
    if (deezer) return deezer;
    if (kind === 'artist') return load(await wikiArtwork(title, kind).catch(() => []));
    const apple = await load(await itunesArtwork(kind, clean, context).catch(() => []));
    if (apple) return apple;
    return load(await brainzArtwork(kind, clean, subject.album, context).catch(() => []));
  });
}

export function resolveArtwork(subject: ArtworkSubject, context: ArtworkContext, key: string, rejected: readonly string[]) {
  const hit = cachedArtwork(key);
  if (hit && (!rejected.length || (hit.url && !rejected.includes(hit.url)))) return Promise.resolve(hit.url);
  const pendingKey = JSON.stringify([key, rejected]);
  const shared = pending.get(pendingKey);
  if (shared) return shared;
  const job = (async () => {
    if (navigator.onLine === false) return undefined;
    const attempted = new Set(rejected);
    db ??= createCoverStore();
    const stored = await get<CoverEntry>(key, db).catch(() => undefined);
    if (stored?.url && stored.expires > Date.now() && !attempted.has(stored.url)) {
      if (await imageWidth(stored.url) >= 16) {
        remember(key, stored);
        return stored.url;
      }
      attempted.add(stored.url);
    }
    const url = await findCover(subject, context, attempted);
    const entry = { url, expires: Date.now() + (url ? 14 * 86400000 : 45_000) };
    remember(key, entry);
    if (url) void set(key, entry, db).catch(() => undefined);
    return url;
  })().catch(() => undefined).finally(() => pending.delete(pendingKey));
  pending.set(pendingKey, job);
  return job;
}
