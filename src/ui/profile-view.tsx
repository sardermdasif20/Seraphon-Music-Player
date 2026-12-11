import { useEffect, useState } from 'react';
import { ArrowLeft, BarChart3, Camera, Pencil, UserRound } from 'lucide-react';
import { useUser } from '@/core/state';
import { albumKey, topGenres, type FavoriteAlbum, type ListenerProfile } from '@/core/profile';
import { albumTracks } from '@/core/directory';
import { mergeTracks } from '@/core/catalog';
import { isBlockedTrack } from '@/core/content-policy';
import type { Track } from '@/core/model';
import { Empty, Modal } from './primitives';
import { TrackTable } from './track-table';
import { TrackArtwork } from './track-artwork';
import { AlbumFavoriteButton } from './track-preferences';

const tabs = ['Loved Songs', 'Liked Songs', 'Favorite Albums', 'Listening Stats'] as const;

export function ProfileAvatar({ profile }: { profile: ListenerProfile }) {
  return <span className="profile-avatar" aria-hidden="true">{profile.avatar
    ? <img src={profile.avatar} alt="" draggable={false} referrerPolicy="no-referrer"/> : <UserRound/>}</span>;
}

async function profilePhoto(file: File) {
  if (!file.type.startsWith('image/') || file.size > 12 * 1024 * 1024) throw new Error('Choose an image smaller than 12 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const surface = document.createElement('canvas');
    surface.width = surface.height = 192;
    const ctx = surface.getContext('2d');
    if (!ctx) throw new Error('This image could not be read.');
    const size = Math.min(bitmap.width, bitmap.height);
    ctx.fillStyle = '#322943';
    ctx.fillRect(0, 0, 192, 192);
    ctx.drawImage(bitmap, (bitmap.width-size)/2, (bitmap.height-size)/2, size, size, 0, 0, 192, 192);
    return surface.toDataURL('image/jpeg', .86);
  } finally { bitmap.close(); }
}

function ProfileEditor({ profile, onClose }: { profile: ListenerProfile; onClose: () => void }) {
  const [draft,setDraft] = useState(profile);
  const [error,setError] = useState('');
  const [reading,setReading] = useState(false);
  return <Modal title="Edit profile" onClose={onClose} className="small-dialog">
    <form className="stack-form profile-form" onSubmit={event => {
      event.preventDefault();
      if (!draft.name.trim()) { setError('Enter a display name.'); return; }
      useUser.getState().setProfile({ ...draft, name: draft.name.trim(), bio: draft.bio.trim(), badge: draft.badge.trim() });
      onClose();
    }}>
      <div className="profile-photo-edit"><ProfileAvatar profile={draft}/>
        <label className="button secondary avatar-upload"><Camera size={16}/> Choose avatar
          <input type="file" accept="image/*" aria-label="Choose avatar" disabled={reading} onChange={event => {
            const file = event.target.files?.[0];
            if (!file) return;
            setReading(true); setError('');
            void profilePhoto(file).then(avatar => setDraft(value => ({ ...value, avatar })))
              .catch(() => setError('Choose a readable image smaller than 12 MB.')).finally(() => setReading(false));
          }}/>
        </label>
        {draft.avatar && <button type="button" className="text-button" onClick={() => setDraft(value => ({ ...value, avatar: undefined }))}>Remove avatar</button>}
      </div>
      <label>Display name<input value={draft.name} maxLength={45} required onChange={event => setDraft(value => ({ ...value, name: event.target.value }))}/></label>
      <label>Bio<textarea value={draft.bio} maxLength={250} onChange={event => setDraft(value => ({ ...value, bio: event.target.value }))}/></label>
      <label>Badge<input value={draft.badge} maxLength={28} onChange={event => setDraft(value => ({ ...value, badge: event.target.value }))}/></label>
      {error && <p role="status">{error}</p>}
      <div className="view-actions"><button className="button primary" type="submit" disabled={reading}>Save profile</button></div>
    </form>
  </Modal>;
}

export function ProfileView({ onMenu, onArtist, onStats }: {
  onMenu: (track: Track) => void; onArtist: (artist: string) => void; onStats: () => void;
}) {
  const { profile, liked, loved, favoriteAlbums, recent, stats, blockedCreators: blocked } = useUser();
  const [tab,setTab] = useState<typeof tabs[number]>(tabs[0]);
  const [editing,setEditing] = useState(false);
  const [selected,setSelected] = useState<FavoriteAlbum>();
  const [resolved,setResolved] = useState<{ album: FavoriteAlbum; tracks: Track[] }>();
  useEffect(() => {
    if (!selected || selected.source === 'Library') return;
    const controller = new AbortController();
    void albumTracks(selected, controller.signal).then(tracks => {
      if (!controller.signal.aborted) setResolved({ album: selected, tracks });
    }).catch(() => { if (!controller.signal.aborted) setResolved({ album: selected, tracks: [] }); });
    return () => controller.abort();
  }, [selected]);
  const allowed = (rows: Track[]) => rows.filter(track => !isBlockedTrack(track, blocked));
  const likes = allowed(liked), loves = allowed(loved);
  const media = tab === 'Liked Songs' ? likes : loves;
  const genres = topGenres(stats.genres, likes, loves);
  const favorites = favoriteAlbums.filter(album => !isBlockedTrack({ artist: album.artist }, blocked));
  const album = selected && !isBlockedTrack({ artist: selected.artist }, blocked) ? selected : undefined;
  const savedTracks = album ? mergeTracks([
    ...(album.tracks || []),
    ...[...liked,...loved,...recent].filter(track => track.album && albumKey({ title: track.album, artist: track.artist }) === albumKey(album)),
    ...(resolved && resolved.album === album ? resolved.tracks : []),
  ], blocked) : [];
  return <section className="page-enter listener-profile">
    <div className="profile-hero material-surface">
      <ProfileAvatar profile={profile}/>
      <div className="profile-identity"><h1 title={profile.name}>{profile.name}</h1>
        {profile.badge && <span className="profile-badge">{profile.badge}</span>}{profile.bio && <p>{profile.bio}</p>}</div>
      <button type="button" className="button secondary" onClick={() => setEditing(true)}><Pencil size={15}/> Edit profile</button>
    </div>
    <div className="filter-row profile-tabs" role="group" aria-label="Profile sections">{tabs.map(name =>
      <button key={name} type="button" className={'chip ' + (name === tab ? 'selected' : '')} aria-pressed={name === tab}
        onClick={() => { setTab(name); setSelected(undefined); }}>{name}</button>)}</div>
    {(tab === 'Loved Songs' || tab === 'Liked Songs') && (media.length ? <TrackTable tracks={media} onMenu={onMenu} onArtist={onArtist}/> :
      <Empty title={tab === 'Loved Songs' ? 'No loved songs' : 'No liked songs'} text="Save a track from its row or the player to see it here."/>)}
    {tab === 'Favorite Albums' && (album ? <>
      <button className="text-button back-button" type="button" onClick={() => setSelected(undefined)}><ArrowLeft size={15}/> Favorite Albums</button>
      <div className="catalog-artist"><TrackArtwork src={album.artwork} title={album.title} artist={album.artist} kind="album" eager/>
        <div className="truncated"><h2>{album.title}</h2><p>{album.artist}</p></div><AlbumFavoriteButton album={album}/></div>
      {savedTracks.length ? <TrackTable tracks={savedTracks} onMenu={onMenu} onArtist={onArtist}/> :
        <p className="search-status">{album.source !== 'Library' && resolved?.album !== album ? 'Loading album tracks…' : 'Album tracks are unavailable.'}</p>}
    </> : favorites.length ? <div className="catalog-albums">
      {favorites.map(album => <article className="album-card" key={albumKey(album)}>
        <button className="catalog-album" type="button" onClick={() => setSelected(album)}>
          <TrackArtwork src={album.artwork} title={album.title} artist={album.artist} kind="album"/>
          <span className="truncated"><strong>{album.title}</strong><small>{album.artist}</small></span>
        </button><AlbumFavoriteButton album={album}/>
      </article>)}</div> : <Empty title="No favorite albums" text="Use the bookmark on an album or a track with album information."/>)}
    {tab === 'Listening Stats' && <div className="profile-stats">
      <div className="stats-card"><h2>Listening time</h2><strong>{Math.round(stats.seconds / 60).toLocaleString()} min</strong>
        <p>{likes.length} liked · {loves.length} loved</p>
        <button type="button" className="text-button" onClick={onStats}><BarChart3 size={16}/> Seraphon Wrapped</button></div>
      <div className="stats-card"><h2>Top genres</h2>{genres.length ? <ol>{genres.slice(0,8).map(genre => <li key={genre}>{genre}</li>)}</ol> :
        <p>Top genres appear when you listen to or save tracks with a genre.</p>}</div>
    </div>}
    {editing && <ProfileEditor profile={profile} onClose={() => setEditing(false)}/>}
  </section>;
}
