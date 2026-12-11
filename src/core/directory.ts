import { audiusArtistTracks, audiusAlbumTracks, deezerCover, fetchDeezer, mapDeezerTracks, type DeezerData, type DeezerTrack } from './catalog';
import { creatorNames, hasBlockedCreator, normalizeArtwork } from './content-policy';
import { query, request } from './http';
import { matchText, safeUrl, type Track } from './model';
import { cachedSearch, searchCacheKey } from './search-cache';

export type Artist = { id: string; name: string; source: 'Deezer' | 'Audius'; artwork?: string; aliases: string[] };
export type Album = { id: string; title: string; artist: string; artwork?: string; source: 'Deezer' | 'Audius' | 'Library'; sourceUrl?: string };
type DeezerArtist = { id: number; name: string; picture_xl?: string; picture_big?: string; picture_medium?: string };
type DeezerAlbum = { id: number; title: string; artist?: { name?: string }; cover_xl?: string; cover_big?: string; cover_medium?: string; link?: string };
type DeezerList<T> = DeezerData & { data?: T[] };
type AudiusUser = { id: string; handle?: string; name: string; profile_picture?: Record<string, string> };
type AudiusAlbum = { id: string; playlist_name?: string; artwork?: Record<string, string>; permalink?: string };
const audius = 'https://api.audius.co/v1';

export function artistSearch(phrase: string, signal?: AbortSignal, publish?: (rows: Artist[]) => void) {
  const deezer = cachedSearch(searchCacheKey('artist-deezer', phrase.toLowerCase()), async () => {
    const result = await fetchDeezer<DeezerList<DeezerArtist>>('search/artist', { q: phrase, limit: 6 }, signal);
    return (result.data || []).filter(item => item.id && item.name).map((item): Artist => ({
      id: String(item.id), name: item.name, source: 'Deezer', aliases: [item.name],
      artwork: normalizeArtwork(item.picture_xl) || normalizeArtwork(item.picture_big) || normalizeArtwork(item.picture_medium),
    }));
  }, signal);
  const audio = cachedSearch(searchCacheKey('artist-audius', phrase.toLowerCase()), async () => {
    const result = await request<{ data?: AudiusUser[] }>(query(audius + '/users/search', { query: phrase, app_name: 'Seraphon', limit: 6 }), signal, 4500);
    return (result.data || []).filter(item => item.id && item.name).map((item): Artist => ({
      id: item.id, name: item.name, source: 'Audius', aliases: creatorNames(item.name, item.handle),
      artwork: normalizeArtwork(item.profile_picture?.['1000x1000']) || normalizeArtwork(item.profile_picture?.['480x480']),
    }));
  }, signal);
  const rows: Artist[][] = [[], []];
  return Promise.allSettled([deezer, audio].map((work, index) => work.then(items => {
    rows[index] = items;
    if (!signal?.aborted) publish?.(rows.flat());
  }))).then(() => rows.flat());
}

function mapAlbum(item: DeezerAlbum, artist = 'Unknown Artist'): Album {
  return { id: String(item.id), title: item.title, artist: item.artist?.name || artist,
    artwork: deezerCover(item), source: 'Deezer', sourceUrl: safeUrl(item.link) };
}

export function albumSearch(phrase: string, signal?: AbortSignal) {
  return cachedSearch(searchCacheKey('album-deezer', phrase.toLowerCase()), async () => {
    const result = await fetchDeezer<DeezerList<DeezerAlbum>>('search/album', { q: phrase, limit: 16 }, signal);
    return (result.data || []).filter(item => item.id && item.title).map(item => mapAlbum(item));
  }, signal);
}

export function artistTopTracks(artist: Artist, signal?: AbortSignal) {
  return cachedSearch(searchCacheKey('artist-tracks', artist.source, artist.id), async () => {
    if (artist.source === 'Audius') return audiusArtistTracks(artist.id, signal);
    const result = await fetchDeezer<DeezerList<DeezerTrack>>('artist/' + artist.id + '/top', { limit: 12 }, signal);
    return mapDeezerTracks(result.data || []);
  }, signal);
}

export function artistAlbums(artist: Artist, signal?: AbortSignal) {
  return cachedSearch(searchCacheKey('artist-albums', artist.source, artist.id), async () => {
    if (artist.source === 'Deezer') {
      const response = await fetchDeezer<DeezerList<DeezerAlbum>>('artist/' + artist.id + '/albums', { limit: 10 }, signal);
      return (response.data || []).filter(item => item.id && item.title).map(item => mapAlbum(item, artist.name));
    }
    const response = await request<{ data?: AudiusAlbum[] }>(query(audius + '/users/' + encodeURIComponent(artist.id) + '/albums', {
      app_name: 'Seraphon', limit: 10,
    }), signal, 4500);
    return (response.data || []).flatMap((item): Album[] => item.id && item.playlist_name ? [{
      id: item.id, title: item.playlist_name, artist: artist.name, source: 'Audius',
      artwork: normalizeArtwork(item.artwork?.['1000x1000']) || normalizeArtwork(item.artwork?.['480x480']),
      sourceUrl: item.permalink?.startsWith('/') ? safeUrl('https://audius.co' + item.permalink) : safeUrl(item.permalink),
    }] : []);
  }, signal);
}

export function albumTracks(album: Album, signal?: AbortSignal) {
  return cachedSearch(searchCacheKey('album-tracks', album.source, album.id), async () => {
    if (album.source === 'Audius') return audiusAlbumTracks(album.id, signal);
    if (album.source !== 'Deezer') return [];
    const result = await fetchDeezer<DeezerData & DeezerAlbum & { tracks?: { data?: DeezerTrack[] } }>('album/' + album.id, {}, signal);
    return mapDeezerTracks(result.tracks?.data || [], { id: result.id, title: result.title, cover_xl: result.cover_xl, cover_big: result.cover_big });
  }, signal);
}

export function allowedArtist(artist: Artist, blocked: readonly string[]) {
  return !hasBlockedCreator(artist.aliases, blocked);
}

export function matchesArtist(track: Pick<Track, 'artist' | 'uploader' | 'creatorNames' | 'title'>, phrase: string) {
  const key = matchText(phrase);
  return Boolean(key && (creatorNames(track.artist, track.uploader, track.creatorNames).some(name => matchText(name).includes(key)) ||
    (matchText(track.artist) === 'unknown artist' && matchText(track.title).startsWith(key + ' '))));
}

type LyricsHit = { trackName?: string; artistName?: string; duration?: number; syncedLyrics?: string; plainLyrics?: string; instrumental?: boolean };

export function getLyricsMatches(phrase: string, signal?: AbortSignal) {
  return cachedSearch(searchCacheKey('search-lyrics', phrase.toLowerCase()), async () => {
    const hits = await request<LyricsHit[]>(query('https://lrclib.net/api/search', { q: phrase }), signal, 3200);
    return hits.filter(hit => hit.trackName && hit.artistName && !hit.instrumental && Boolean(hit.syncedLyrics || hit.plainLyrics))
      .map(hit => ({ title: matchText(hit.trackName!), artist: matchText(hit.artistName!), duration: hit.duration }));
  }, signal);
}

export function trackHasLyrics(track: Track, hits: Awaited<ReturnType<typeof getLyricsMatches>>) {
  if (track.hasLyrics) return true;
  if (track.live || track.instrumental) return false;
  const title = matchText(track.title);
  const artist = matchText(track.artist);
  return hits.some(hit => (hit.title === title && hit.artist === artist || title === hit.artist + ' ' + hit.title) &&
    (!hit.duration || !track.duration || Math.abs(hit.duration - track.duration) <= 8));
}

export function highQuality(track: Track) {
  return (track.bitRate || 0) >= 256 || /flac|alac|pcm|wave|wavpack/i.test(track.codec || '');
}
