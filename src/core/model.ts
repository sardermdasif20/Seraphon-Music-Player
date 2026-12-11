export type Provider = 'audius' | 'jamendo' | 'archive' | 'deezer' | 'radio' | 'local' | 'seraphon';
export type Stream = {
  provider: Provider;
  id?: string;
  url?: string;
  hls?: boolean;
  preview?: boolean;
  downloadUrl?: string;
};

export type Track = {
  id: string;
  title: string;
  artist: string;
  uploader?: string;
  creatorNames?: string[];
  album?: string;
  duration?: number;
  artwork?: string;
  genre?: string;
  mood?: string;
  tags?: string[];
  bpm?: number;
  isrc?: string;
  artistId?: string;
  sourceUrl?: string;
  homepage?: string;
  license?: string;
  country?: string;
  countryCode?: string;
  bitRate?: number;
  codec?: string;
  hasLyrics?: boolean;
  original?: boolean;
  instrumental?: boolean;
  live?: boolean;
  streams: Stream[];
};

export type Playlist = { id: string; name: string; tracks: Track[] };
export type LyricLine = { at: number; text: string };
export type LyricResult = { synced: LyricLine[]; plain?: string; instrumental?: boolean };

export type AudioMetrics = {
  bass: number;
  centroid: number;
  bpm: number;
  confidence: number;
  pulse: number;
};

export const providerName: Record<Provider, string> = {
  audius: 'Audius', jamendo: 'Jamendo', archive: 'Internet Archive', deezer: 'Deezer',
  radio: 'Radio Browser', local: 'Local file', seraphon: 'Seraphon Originals',
};

export function isSupportedStream(stream: Stream) {
  return Object.hasOwn(providerName, stream.provider);
}

export function supportedTrack(track: Track) {
  if (track.streams.length && track.streams.every(isSupportedStream)) return track;
  const streams = track.streams.filter(isSupportedStream);
  if (!streams.length) return undefined;
  if (streams[0] === track.streams[0]) return { ...track, streams };
  return { ...track, streams, sourceUrl: undefined, artwork: undefined };
}

export function formatTime(seconds?: number) {
  if (seconds == null || !Number.isFinite(seconds)) return '—';
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  return minutes + ':' + (total % 60).toString().padStart(2, '0');
}

export function matchText(value = '') {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function safeUrl(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {
    return undefined;
  }
}
