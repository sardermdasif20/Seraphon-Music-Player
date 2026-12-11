import { fetchDeezer, numeric, query, request, type DeezerData, type DeezerTrack } from './catalog';
import { matchText, providerName, safeUrl, type LyricLine, type LyricResult, type Track } from './model';

const lrclib = 'https://lrclib.net/api';
const brainz = 'https://musicbrainz.org/ws/2';
type LrcItem = { trackName: string; artistName: string; syncedLyrics?: string; plainLyrics?: string; instrumental?: boolean; duration?: number };

export function parseLrc(text?: string): LyricLine[] {
  if (!text) return [];
  const offset = Number(text.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] || 0) / 1000;
  const lines: LyricLine[] = [];
  for (const line of text.split(/\r?\n/)) {
    const tags = [...line.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!tags.length) continue;
    const lastTag = tags[tags.length - 1];
    const lyric = line.slice(lastTag.index! + lastTag[0].length).trim();
    for (const [, minutes, seconds, fraction] of tags) {
      const at = Math.max(0, Number(minutes) * 60 + Number(seconds) + Number('0.' + (fraction || '0')) + offset);
      lines.push({ at, text: lyric });
    }
  }
  return lines.sort((a, b) => a.at - b.at);
}

export async function lyrics(track: Track, signal?: AbortSignal): Promise<LyricResult> {
  if (track.instrumental) return { synced: [], instrumental: true };
  if (track.live) return { synced: [] };
  const metadata = { track_name: track.title, artist_name: track.artist, ...(track.album ? { album_name: track.album } : {}) };
  let selected: LrcItem | undefined;
  try {
    selected = await request<LrcItem>(query(lrclib + '/get', { ...metadata, ...(track.duration ? { duration: Math.round(track.duration) } : {}) }), signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    const similar = await request<LrcItem[]>(query(lrclib + '/search', metadata), signal);
    selected = similar.filter(item => matchText(item.trackName) === matchText(track.title) && matchText(item.artistName) === matchText(track.artist) &&
      (!track.duration || !item.duration || Math.abs(item.duration - track.duration) < 8))
      .sort((a, b) => Number(Boolean(b.syncedLyrics)) - Number(Boolean(a.syncedLyrics)))[0];
  }
  return { synced: parseLrc(selected?.syncedLyrics), plain: selected?.plainLyrics, instrumental: selected?.instrumental };
}

type ArtistCredit = { name?: string; artist?: { id: string; name: string; disambiguation?: string } };
type Recording = { id: string; title: string; score: number; tags?: { name: string; count: number }[];
  'artist-credit'?: ArtistCredit[]; 'first-release-date'?: string };
type BrainzArtist = { type?: string; country?: string; disambiguation?: string;
  relations?: { type: string; url: { resource: string } }[]; tags?: { name: string; count: number }[] };
type DeezerArtist = { id: number; name?: string; link?: string; picture_xl?: string; nb_fan?: number };
export type TrackDetails = { bpm?: number; releaseDate?: string; tags: string[]; biography?: string; artistCountry?: string;
  artistType?: string; cover?: string; fans?: number; links: { label: string; url: string }[] };

const lucid = (value: string) => '"' + value.replace(/["\\]/g, '') + '"';
async function wikipediaDescription(pageUrl: string, signal?: AbortSignal) {
  const page = new URL(pageUrl);
  if (!/^[a-z-]+\.wikipedia\.org$/.test(page.hostname) || !page.pathname.startsWith('/wiki/')) return undefined;
  const api = query('https://' + page.hostname + '/w/api.php', {
    origin: '*', action: 'query', prop: 'extracts', exintro: '1', explaintext: '1', exsentences: 3, format: 'json', formatversion: 2,
    titles: decodeURIComponent(page.pathname.slice(6)).replace(/_/g, ' '), redirects: '1',
  });
  const result = await request<{ query?: { pages: { extract?: string }[] } }>(api, signal);
  return result.query?.pages[0]?.extract;
}

export async function trackDetails(track: Track, signal?: AbortSignal): Promise<TrackDetails> {
  const data: TrackDetails = { bpm: track.bpm, tags: [...(track.tags || [])], links: [] };
  if (track.sourceUrl) data.links.push({ label: providerName[track.streams[0].provider], url: track.sourceUrl });
  if (track.original || track.live) return data;
  const deezerId = track.streams.find(stream => stream.provider === 'deezer')?.id;
  const [mb, dz] = await Promise.allSettled([
    request<{ recordings: Recording[] }>(query(brainz + '/recording', {
      fmt: 'json', limit: 5, query: 'recording:' + lucid(track.title) + ' AND artist:' + lucid(track.artist),
    }), signal),
    deezerId ? fetchDeezer<DeezerTrack & DeezerData>('track/' + deezerId, {}, signal) : Promise.resolve(null),
  ]);
  const recording = mb.status === 'fulfilled' ? mb.value.recordings?.find(item => item.score >= 85 &&
    matchText(item.title) === matchText(track.title) && item['artist-credit']?.some(credit => matchText(credit.name || credit.artist?.name) === matchText(track.artist))) : undefined;
  if (recording) {
    data.releaseDate = recording['first-release-date'];
    data.tags.push(...(recording.tags || []).map(tag => tag.name));
    data.links.push({ label: 'MusicBrainz', url: 'https://musicbrainz.org/recording/' + recording.id });
  }
  const deezerTrack = dz.status === 'fulfilled' ? dz.value : null;
  if (deezerTrack) {
    data.bpm = numeric(deezerTrack.bpm) || data.bpm;
    data.cover = safeUrl(deezerTrack.album?.cover_xl) || safeUrl(deezerTrack.album?.cover_big);
  }
  const artistId = recording?.['artist-credit']?.find(credit => credit.artist)?.artist?.id;
  const deezerArtistId = deezerTrack?.artist?.id ? String(deezerTrack.artist.id) : track.artistId;
  // Public MusicBrainz requests are kept at least a second apart for this lookup.
  if (artistId) await new Promise(resolve => setTimeout(resolve, 1100));
  if (signal?.aborted) throw signal.reason;
  const [artist, dzArtist] = await Promise.allSettled([
    artistId ? request<BrainzArtist>(query(brainz + '/artist/' + artistId, { fmt: 'json', inc: 'url-rels+tags' }), signal) : Promise.resolve(null),
    deezerArtistId ? fetchDeezer<DeezerArtist & DeezerData>('artist/' + deezerArtistId, {}, signal) : Promise.resolve(null),
  ]);
  if (dzArtist.status === 'fulfilled' && dzArtist.value) {
    const id = safeUrl(dzArtist.value.link);
    if (id && !data.links.some(link => link.url === id)) data.links.push({ label: 'Deezer artist', url: id });
    data.fans = dzArtist.value.nb_fan;
  }
  if (artist.status === 'fulfilled' && artist.value) {
    data.artistCountry = artist.value.country;
    data.artistType = artist.value.type;
    data.tags.push(...(artist.value.tags || []).map(tag => tag.name));
    const wiki = safeUrl(artist.value.relations?.find(rel => rel.type === 'wikipedia')?.url.resource);
    if (wiki) {
      data.links.push({ label: 'Wikipedia', url: wiki });
      data.biography = await wikipediaDescription(wiki, signal).catch(() => undefined);
    }
    data.biography ||= artist.value.disambiguation;
  }
  data.tags = Array.from(new Set(data.tags.filter(Boolean))).slice(0, 18);
  return data;
}
