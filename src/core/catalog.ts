import { Capacitor } from '@capacitor/core';
import { query, request } from './http';
import { creatorNames, isBlockedTrack, normalizeArtwork } from './content-policy';
import { radioSearch, type RadioOptions } from './radio';
import { cachedSearch, searchCacheKey, searchFailureTtl } from './search-cache';
export { radioSearch } from './radio';
export { query, request } from './http';
import { isSupportedStream, matchText, providerName, safeUrl, supportedTrack } from './model';
import type { Provider, Stream, Track } from './model';
import { originals } from './originals';

const audius = 'https://api.audius.co/v1';
const jamendo = 'https://api.jamendo.com/v3.0/tracks/';
const archive = 'https://archive.org';
export const defaultJamendoId = process.env.NEXT_PUBLIC_JAMENDO_CLIENT_ID ?? '';
const encode = encodeURIComponent;


function tagList(tags?: string) {
  return tags?.split(/[,;]+/).map(tag => tag.trim()).filter(Boolean).slice(0, 20) || [];
}

export function numeric(value: string | number | undefined) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

type AudiusItem = {
  id: string; title: string; duration: number; genre?: string; mood?: string; tags?: string; bpm?: number;
  artwork?: Record<string, string>; user?: { name?: string; handle?: string }; permalink?: string; license?: string;
  isrc?: string; is_streamable?: boolean; is_unlisted?: boolean; is_preview?: boolean;
  access?: { stream?: boolean; download?: boolean };
};

async function fetchAudius(phrase: string, page: number, signal?: AbortSignal): Promise<Track[]> {
  const params = { app_name: 'Seraphon', limit: 24, offset: page * 24 };
  const body = await request<{ data: AudiusItem[] }>(phrase
    ? query(audius + '/tracks/search', { ...params, query: phrase })
    : query(audius + '/tracks/trending', params), signal);
  return mapAudiusTracks(body.data || []);
}

function mapAudiusTracks(rows: AudiusItem[]): Track[] {
  return rows.filter(item => item.id && item.title && item.is_streamable !== false && item.access?.stream !== false &&
    !item.is_unlisted && !item.is_preview).map(item => ({
    id: 'audius:' + item.id, title: item.title, artist: item.user?.name || item.user?.handle || 'Unknown artist',
    creatorNames: creatorNames(item.user?.name, item.user?.handle), duration: numeric(item.duration), genre: item.genre, mood: item.mood, bpm: numeric(item.bpm), tags: tagList(item.tags),
    artwork: normalizeArtwork(item.artwork?.['1000x1000']) || normalizeArtwork(item.artwork?.['480x480']), license: item.license,
    sourceUrl: item.permalink?.startsWith('/') ? 'https://audius.co' + item.permalink : safeUrl(item.permalink),
    isrc: item.isrc, streams: [{
      provider: 'audius', id: item.id,
      downloadUrl: item.access?.download ? query(audius + '/tracks/' + encode(item.id) + '/download', { app_name: 'Seraphon' }) : undefined,
    }],
  }));
}

export async function audiusArtistTracks(id: string, signal?: AbortSignal) {
  const result = await request<{ data: AudiusItem[] }>(query(audius + '/users/' + encode(id) + '/tracks', { app_name: 'Seraphon', limit: 16 }), signal, 4800);
  return mapAudiusTracks(result.data || []);
}

export async function audiusAlbumTracks(id: string, signal?: AbortSignal) {
  const result = await request<{ data: AudiusItem[] }>(query(audius + '/playlists/' + encode(id) + '/tracks', { app_name: 'Seraphon', limit: 20 }), signal, 4800);
  return mapAudiusTracks(result.data || []);
}

type JamendoItem = {
  id: string; name: string; artist_name: string; image?: string; album_image?: string; album_name?: string; duration?: number;
  audio?: string; audiodownload?: string; audiodownload_allowed?: boolean; license_ccurl?: string; shareurl?: string;
  musicinfo?: { tags?: { genres?: string[]; vartags?: string[]; instruments?: string[] }; speed?: string };
};

async function fetchJamendo(phrase: string, clientId: string, page: number, signal?: AbortSignal): Promise<Track[]> {
  const params = {
    client_id: clientId, format: 'json', limit: 20, offset: page * 20, audioformat: 'mp32',
    include: 'musicinfo', ...(phrase ? { search: phrase } : { order: 'popularity_week_desc' }),
  };
  const body = await request<{ headers: { status: string; error_message?: string }; results: JamendoItem[] }>(query(jamendo, params), signal);
  if (body.headers?.status !== 'success') throw new Error(body.headers?.error_message || 'Jamendo rejected the client ID.');
  return body.results.filter(item => safeUrl(item.audio)).map(item => ({
    id: 'jamendo:' + item.id, title: item.name, artist: item.artist_name, album: item.album_name,
    duration: numeric(item.duration), sourceUrl: safeUrl(item.shareurl), license: safeUrl(item.license_ccurl),
    artwork: normalizeArtwork(item.image) || normalizeArtwork(item.album_image), genre: item.musicinfo?.tags?.genres?.[0],
    tags: [...(item.musicinfo?.tags?.genres ?? []), ...(item.musicinfo?.tags?.vartags ?? []), ...(item.musicinfo?.tags?.instruments ?? [])],
    streams: [{ provider: 'jamendo', id: item.id, url: safeUrl(item.audio), downloadUrl: item.audiodownload_allowed ? safeUrl(item.audiodownload) : undefined }],
  }));
}

type ArchiveDocument = { identifier: string; title?: string; creator?: string | string[]; subject?: string | string[]; licenseurl?: string | string[]; collection?: string | string[] };
type ArchiveFile = { name: string; title?: string; creator?: string; format: string; length?: string; private?: string | boolean; size?: string };
type ArchiveMetadata = {
  is_dark?: boolean; metadata?: ArchiveDocument & { 'access-restricted-item'?: string | boolean; nodownload?: string | boolean; stream_only?: string | boolean };
  files?: ArchiveFile[];
};
const truthy = (value?: string | boolean) => value === true || value === 'true' || value === '1';
const items = (value?: string | string[]) => typeof value === 'string' ? [value] : value || [];

function archiveLicense(item?: ArchiveDocument) {
  return items(item?.licenseurl).find(link => /^https?:\/\/creativecommons\.org\/(licenses|publicdomain)\//i.test(link));
}

async function archiveTracks(doc: ArchiveDocument, count: number, signal?: AbortSignal): Promise<Track[]> {
  const id = doc.identifier;
  if (!id) return [];
  const record = await request<ArchiveMetadata>(archive + '/metadata/' + encode(id), signal, 6500);
  if (record.is_dark || truthy(record.metadata?.['access-restricted-item'])) return [];
  const licenseUrl = archiveLicense(record.metadata) || archiveLicense(doc);
  const taperArchive = [...items(doc.collection), ...items(record.metadata?.collection)].includes('etree');
  if (!licenseUrl && !taperArchive) return [];
  // Prefer one format per musical recording. IA frequently has FLAC plus several derivatives.
  const files = (record.files || []).filter(file => !truthy(file.private) && /\.(mp3|ogg|flac|m4a)$/i.test(file.name) && Number(file.size || 0) > 64000);
  const mp3s = files.filter(file => /\.mp3$/i.test(file.name));
  const preferredMp3s = mp3s.filter(file => /^(VBR )?MP3$/i.test(file.format));
  const oggs = files.filter(file => /\.ogg$/i.test(file.name));
  const chosen = preferredMp3s.length ? preferredMp3s : mp3s.length ? mp3s : oggs.length ? oggs : files;
  const downloadable = !truthy(record.metadata?.nodownload) && !truthy(record.metadata?.stream_only) && Boolean(licenseUrl);
  return chosen.slice(0, count).map(file => {
    const url = archive + '/download/' + encode(id) + '/' + file.name.split('/').map(encode).join('/');
    const length = file.length ? String(file.length).split(':').map(Number) : undefined;
    const duration = length?.reduce((total, value) => total * 60 + value, 0);
    return {
      id: 'archive:' + id + ':' + file.name, title: file.title || (chosen.length === 1 && doc.title) || file.name.split('/').pop()!.replace(/\.[^.]+$/, ''),
      artist: file.creator || items(record.metadata?.creator || doc.creator)[0] || 'Internet Archive',
      creatorNames: creatorNames(file.creator, record.metadata?.creator, doc.creator),
      album: doc.title, duration: numeric(duration), codec: /\.flac$/i.test(file.name) ? 'FLAC' : undefined, artwork: archive + '/services/img/' + encode(id), genre: items(doc.subject)[0],
      tags: items(doc.subject).slice(0, 20), sourceUrl: archive + '/details/' + encode(id),
      license: licenseUrl?.replace(/^http:/, 'https:') || 'Live Music Archive artist collection',
      streams: [{ provider: 'archive', id, url, downloadUrl: downloadable ? url : undefined }],
    };
  });
}

async function fetchArchive(phrase: string, page: number, signal?: AbortSignal) {
  const terms = matchText(phrase).split(' ').filter(Boolean).slice(0, 8);
  const args = new URLSearchParams({
    q: 'mediatype:audio AND (collection:etree OR licenseurl:*)' + terms.map(term => ' AND "' + term + '"').join(''),
    rows: '5', page: String(page + 1), output: 'json',
  });
  for (const field of ['identifier','title','creator','subject','licenseurl','collection']) args.append('fl[]', field);
  if (!terms.length) args.append('sort[]', 'downloads desc');
  const data = await request<{ response?: { docs: ArchiveDocument[] }; error?: string }>(archive + '/advancedsearch.php?' + args, signal);
  if (data.error) throw new Error('Internet Archive rejected the search.');
  const result = await Promise.allSettled((data.response?.docs || []).map(doc => archiveTracks(doc, 5, signal)));
  if (result.length && result.every(value => value.status === 'rejected')) throw new Error('Internet Archive file metadata is unavailable.');
  return result.flatMap(entry => entry.status === 'fulfilled' ? entry.value : []);
}

export type DeezerData = { error?: { message?: string } };
export type DeezerTrack = { id: number; readable?: boolean; title: string; isrc?: string; link?: string; duration?: number; preview?: string;
  bpm?: number; artist?: { id: number; name: string }; album?: { id?: number; title?: string; cover_xl?: string; cover_big?: string; cover_medium?: string } };


export async function fetchDeezer<T extends DeezerData>(path: string, params: Record<string, string | number>, signal?: AbortSignal,
  timeout = 4500): Promise<T> {
  const endpoint = query('https://api.deezer.com/' + path, params);
  const resolve = async (url: string, scope?: AbortSignal) => {
    const data = await request<T>(url, scope, timeout);
    if (data.error) throw new Error(data.error.message || 'Deezer returned an error.');
    return data;
  };
  if (Capacitor.isNativePlatform()) return resolve(endpoint, signal);
  const urls = [query(process.env.NEXT_PUBLIC_DEEZER_BRIDGE || '/api/deezer', { path, ...params }), endpoint];
  const group = new AbortController();
  const abort = () => group.abort(signal?.reason);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  try { return await Promise.any(urls.map(url => resolve(url, group.signal))); }
  finally { signal?.removeEventListener('abort', abort); group.abort(); }
}

export function deezerCover(item?: { cover_xl?: string; cover_big?: string; cover_medium?: string }) {
  return normalizeArtwork(item?.cover_xl) || normalizeArtwork(item?.cover_big) || normalizeArtwork(item?.cover_medium);
}
export function mapDeezerTracks(rows: DeezerTrack[], album?: DeezerTrack['album']): Track[] {
  return rows.filter(item => item.id && item.title && item.readable !== false && safeUrl(item.preview)).map(item => ({
    id: 'deezer:' + item.id, title: item.title, artist: item.artist?.name || 'Unknown Artist',
    artistId: item.artist?.id ? String(item.artist.id) : undefined, isrc: item.isrc, album: item.album?.title || album?.title,
    artwork: deezerCover(item.album) || deezerCover(album), duration: numeric(item.duration), sourceUrl: safeUrl(item.link), bpm: numeric(item.bpm),
    streams: [{ provider: 'deezer', id: String(item.id), url: safeUrl(item.preview), preview: true }],
  }));
}

export function mergeTracks(tracks: Track[], blockedCreators?: readonly string[]) {
  const result: Track[] = [];
  for (const entry of tracks) {
    const track = supportedTrack(entry);
    if (!track || isBlockedTrack(track, blockedCreators)) continue;
    const primary = matchText(track.title) + '|' + matchText(track.artist);
    const index = result.findIndex(other => {
      if (other.id === track.id) return true;
      if (other.live || track.live || other.original || track.original) return false;
      if (other.isrc && track.isrc && matchText(other.isrc) === matchText(track.isrc)) return true;
      const reference = matchText(other.title) + '|' + matchText(other.artist);
      return primary !== '|' && primary === reference && (!other.duration || !track.duration || Math.abs(other.duration - track.duration) <= 7);
    });
    if (index < 0) { result.push(track); continue; }
    const previous = result[index];
    const prefer = previous.streams.every(stream => stream.preview) && track.streams.some(stream => !stream.preview);
    const main = prefer ? track : previous;
    const alternate = prefer ? previous : track;
    const streams = [...main.streams];
    for (const stream of alternate.streams) {
      if (!streams.some(existing => existing.provider === stream.provider && existing.url === stream.url && existing.id === stream.id)) streams.push(stream);
    }
    result[index] = {
      ...main, streams, creatorNames: creatorNames(main.creatorNames, alternate.creatorNames, alternate.artist, alternate.uploader), artwork: main.artwork || alternate.artwork, album: main.album || alternate.album,
      bitRate: main.bitRate || alternate.bitRate, codec: main.codec || alternate.codec, hasLyrics: main.hasLyrics || alternate.hasLyrics,
      isrc: main.isrc || alternate.isrc, bpm: main.bpm || alternate.bpm, genre: main.genre || alternate.genre,
      tags: Array.from(new Set([...(main.tags || []), ...(alternate.tags || [])])),
    };
  }
  return result;
}

export type CatalogFilter = 'all' | 'audius' | 'jamendo' | 'archive' | 'radio';
export type CatalogSources = { jamendoId: string; blockedCreators?: readonly string[] };
export type SearchResult = { tracks: Track[]; unavailable: string[]; jamendoSetup: boolean };

export type CatalogQuery = {
  includeRadio?: boolean; radio?: RadioOptions; retryUnavailable?: boolean; refresh?: boolean; onPartial?: (result: SearchResult) => void;
};

export async function searchCatalog(phrase: string, filter: CatalogFilter, sources: CatalogSources, page = 0, signal?: AbortSignal,
  options: CatalogQuery = {}): Promise<SearchResult> {
  const { jamendoId } = sources;
  const deadline = AbortSignal.timeout(4000);
  const sourceSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const cacheOptions = { failureTtl: searchFailureTtl, retryUnavailable: options.retryUnavailable, refresh: options.refresh };
  const tasks: { provider: Provider; load: Promise<Track[]> }[] = [];
  const search = phrase.trim().slice(0, 120);
  const add = (provider: Provider, producer: () => Promise<Track[]>, ...variant: unknown[]) => {
    const cacheKey = searchCacheKey('source', provider, search.toLowerCase(), page, ...variant);
    tasks.push({ provider, load: cachedSearch(cacheKey, producer, signal, cacheOptions) });
  };
  if (filter === 'all' || filter === 'audius') add('audius', () => fetchAudius(search, page, sourceSignal));
  if ((filter === 'all' || filter === 'jamendo') && jamendoId) add('jamendo', () => fetchJamendo(search, jamendoId, page, sourceSignal), jamendoId);
  if (filter === 'all' || filter === 'archive') add('archive', () => fetchArchive(search, page, sourceSignal));
  if (filter === 'radio' || (filter === 'all' && search && options.includeRadio)) {
    tasks.push({ provider: 'radio', load: radioSearch(search, page, sourceSignal, options.radio, cacheOptions) });
  }
  const candidates = filter === 'all' && page === 0 && search ? originals.filter(track =>
    matchText([track.title, track.artist, track.genre, track.mood, track.album].join(' ')).includes(matchText(search))) : [];
  const bySource: Track[][] = tasks.map(() => []);
  const reached = new Set<Provider>();
  const failed = new Set<Provider>();
  const assemble = (finished = false): SearchResult => ({
    tracks: mergeTracks([...candidates, ...bySource.flat()], sources.blockedCreators),
    unavailable: finished ? [...failed].filter(provider => !reached.has(provider)).map(provider => providerName[provider]) : [],
    jamendoSetup: filter === 'jamendo' && !jamendoId,
  });
  const publish = () => { if (!signal?.aborted) options.onPartial?.(assemble()); };
  if (candidates.length) publish();
  await Promise.allSettled(tasks.map(({ provider, load }, index) => load.then(rows => {
    reached.add(provider);
    bySource[index] = rows;
    if (rows.length) publish();
  }, () => { if (!signal?.aborted) failed.add(provider); })));
  return assemble(true);
}

export function streamUrl(stream: Stream) {
  if (!isSupportedStream(stream)) return undefined;
  if (stream.provider === 'audius' && stream.id) return query(audius + '/tracks/' + encode(stream.id) + '/stream', { app_name: 'Seraphon' });
  return stream.url;
}

export function candidatesForPlayback(track: Track) {
  const supported = track.streams.filter(isSupportedStream);
  const full = supported.filter(stream => !stream.preview);
  return full.length ? full : supported;
}

export async function getFallbacks(track: Track, sources: CatalogSources, signal?: AbortSignal) {
  if (track.live || track.original || track.streams.every(stream => stream.preview || stream.provider === 'local')) return [];
  const rows = await searchCatalog(track.title + (matchText(track.artist) === 'unknown artist' ? '' : ' ' + track.artist), 'all', sources, 0, signal);
  return mergeTracks([track, ...rows.tracks], sources.blockedCreators).find(item => item.id === track.id)?.streams || [];
}
