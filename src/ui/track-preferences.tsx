import { Bookmark, Heart, Sparkles } from 'lucide-react';
import type { Track } from '@/core/model';
import { albumFromTrack, albumKey, type FavoriteAlbum } from '@/core/profile';
import { useUser } from '@/core/state';
import { tapFeedback } from '@/lib/haptics';

export function LikeButton({ track, className = '' }: { track: Track; className?: string }) {
  const liked = useUser(state => state.liked.some(item => item.id === track.id));
  return <button className={'icon-button ' + className + (liked ? ' is-active' : '')} type="button" title={liked ? 'Unlike' : 'Like'}
    aria-label={(liked ? 'Unlike ' : 'Like ') + track.title} aria-pressed={liked} onClick={event => { event.stopPropagation(); useUser.getState().toggleLike(track); tapFeedback(); }}>
    <Heart size={17} fill={liked ? 'currentColor' : 'none'}/>
  </button>;
}

export function AlbumFavoriteButton({ album }: { album: FavoriteAlbum }) {
  const key = albumKey(album);
  const saved = useUser(state => state.favoriteAlbums.some(item => albumKey(item) === key));
  return <button className={'icon-button album-favorite' + (saved ? ' is-active' : '')} type="button"
    aria-pressed={saved} aria-label={(saved ? 'Unfavorite album ' : 'Favorite album ') + album.title}
    title={saved ? 'Remove from favorite albums' : 'Favorite album'} onClick={() => { useUser.getState().toggleAlbum(album); tapFeedback(); }}>
    <Bookmark size={16} fill={saved ? 'currentColor' : 'none'}/>
  </button>;
}

export function TrackPreferences({ track, className = '' }: { track: Track; className?: string }) {
  const loved = useUser(state => state.loved.some(item => item.id === track.id));
  const album = albumFromTrack(track);
  return <div className={'track-preferences ' + className}>
    <LikeButton track={track}/>
    <button className={'icon-button love-button' + (loved ? ' is-active' : '')} type="button"
      title={loved ? 'Remove from Loved Songs' : 'Love'} aria-label={(loved ? 'Unlove ' : 'Love ') + track.title}
      aria-pressed={loved} onClick={event => { event.stopPropagation(); useUser.getState().toggleLove(track); tapFeedback(); }}>
      <Sparkles size={17} fill={loved ? 'currentColor' : 'none'}/>
    </button>
    {album && <AlbumFavoriteButton album={album}/>}
  </div>;
}
