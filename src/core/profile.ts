import { matchText, type Track } from './model';
import type { Album } from './directory';

export type ListenerProfile = { name: string; avatar?: string; bio: string; badge: string };
export const defaultProfile: ListenerProfile = { name: 'Demo Profile', bio: '', badge: 'Listener' };
export type FavoriteAlbum = Album & { tracks?: Track[] };

export function albumKey(album: Pick<Album, 'title' | 'artist'>) {
  return JSON.stringify([matchText(album.title), matchText(album.artist)]);
}

export function albumFromTrack(track: Track): FavoriteAlbum | undefined {
  if (!track.album || track.live) return;
  const label = { title: track.album, artist: track.artist };
  return { ...label, id: albumKey(label), artwork: track.artwork, source: 'Library', tracks: [track] };
}

export function topGenres(rows: Record<string, number>, liked: Track[], loved: Track[]) {
  const totals = new Map(Object.entries(rows).filter(([name]) => name !== 'Unspecified' && name !== 'Live radio'));
  for (const [tracks, weight] of [[liked, 90], [loved, 180]] as const) {
    for (const { genre } of tracks) {
      if (genre) totals.set(genre, (totals.get(genre) || 0) + weight);
    }
  }
  return [...totals].sort((a,b) => b[1] - a[1]).map(([genre]) => genre);
}
