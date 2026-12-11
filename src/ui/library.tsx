import { BarChart3, CloudDownload, FolderOpen, Heart, History, ListMusic, Music2, Pencil, Play, Plus, Trash2, Upload } from 'lucide-react';
import { player } from '@/core/player';
import { isBlockedTrack } from '@/core/content-policy';
import { dateKey, useUser } from '@/core/state';
import type { Track } from '@/core/model';
import { Empty } from './primitives';
import { TrackTable } from './track-table';

export type LibrarySection = 'liked' | 'recent' | 'offline' | 'local' | 'library';
const sections = {
  liked: { title: 'Liked Songs', description: 'Tracks you’ve saved with the heart button.', icon: Heart },
  recent: { title: 'Recently Played', description: 'Pick up where you left off.', icon: History },
  offline: { title: 'Offline Tracks', description: 'Saved audio you can play without a connection.', icon: CloudDownload },
  local: { title: 'Local Files', description: 'Audio from this device, stored in your library.', icon: FolderOpen },
};

export function Library({ section, playlistId, onMenu, onArtist, onNavigate, onNew, onEdit, onDelete, onFiles, onFolder, onBrowse, onPlaylist, onStats, importing }: {
  section: LibrarySection; playlistId?: string; onMenu: (track: Track) => void; onArtist: (name: string) => void; onNavigate: (section: LibrarySection) => void;
  onNew: () => void; onEdit: () => void; onDelete: () => void; onFiles: () => void; onFolder: () => void; onBrowse: () => void; onPlaylist: (id: string) => void; onStats: () => void; importing: string;
}) {
  const { liked, recent, offline, local, playlists, blockedCreators } = useUser();
  const allows = (track: Track) => !isBlockedTrack(track, blockedCreators);
  const playlist = playlists.find(item => item.id === playlistId);
  const data: Record<Exclude<LibrarySection, 'library'>, Track[]> = { liked: liked.filter(allows), recent: recent.filter(allows), offline: offline.filter(allows), local: local.filter(allows) };
  if (section === 'library' && !playlistId) {
    return <section className="page-enter">
      <div className="page-heading"><h1>Your Library</h1><button className="button primary" onClick={onNew}><Plus size={16}/> New playlist</button></div>
      <div className="library-grid">{(Object.keys(sections) as Exclude<LibrarySection, 'library'>[]).map(id => {
        const { title, icon: Icon } = sections[id];
        return <button key={id} className="library-card" onClick={() => onNavigate(id)}><Icon size={24}/><strong>{title}</strong><small>{data[id].length} tracks</small></button>;
      })}
      <button className="library-card" onClick={onStats}><BarChart3 size={24}/><strong>Seraphon Wrapped</strong><small>Listening stats</small></button></div>
      {!!playlists.length && <section className="library-playlists">
        <div className="section-heading"><h2>Playlists</h2></div>
        <div className="library-grid">{playlists.map(item => <button key={item.id} className="library-card" onClick={() => onPlaylist(item.id)}>
          <ListMusic size={24}/><strong>{item.name}</strong><small>{item.tracks.filter(allows).length} tracks</small>
        </button>)}</div>
      </section>}
    </section>;
  }
  const source = section === 'library' ? undefined : sections[section];
  const tracks = playlistId ? playlist?.tracks.filter(allows) || [] : data[section as keyof typeof data] || [];
  const title = playlistId ? playlist?.name || 'Playlist' : source!.title;
  const description = playlistId ? tracks.length + ' tracks' : source!.description;
  const Icon = playlistId ? ListMusic : source!.icon;
  return <section className="page-enter">
    <div className="page-heading library-head"><div><div className="library-icon"><Icon size={24}/></div><h1>{title}</h1><p>{description}</p></div>
      <div className="view-actions">
        {playlist && <><button className="icon-button" aria-label="Rename playlist" title="Rename playlist" onClick={onEdit}><Pencil size={18}/></button>
          <button className="icon-button" aria-label="Delete playlist" title="Delete playlist" onClick={onDelete}><Trash2 size={18}/></button></>}
        {!!tracks.length && <button className="button primary" onClick={() => player.play(tracks)}><Play size={16} fill="currentColor"/> Play all</button>}
      </div>
    </div>
    {section === 'local' && <div className="import-zone">
      <Upload size={23}/><strong>Drop files or a folder here</strong><p>MP3, FLAC, WAV, OGG and other browser-supported audio</p>
      <div className="view-actions"><button className="button primary" onClick={onFiles} disabled={!!importing}><Music2 size={16}/> Choose files</button>
        <button className="button secondary" onClick={onFolder} disabled={!!importing}><FolderOpen size={16}/> Choose folder</button></div>
      {importing && <p role="status">{importing}</p>}
    </div>}
    {tracks.length ? <TrackTable tracks={tracks} onMenu={onMenu} onArtist={onArtist}/> : section !== 'local' && <Empty title={playlistId ? 'Your playlist is empty' : 'No tracks here yet'}
      text={playlistId ? 'Open a track’s options to add it to this playlist.' : section === 'offline' ? 'Use Save offline in the track menu when the provider allows downloads.' : 'Music you save or play will appear here.'}
      action={<button className="button secondary" onClick={onBrowse}>Discover music</button>}/>}
  </section>;
}

function Ranking({ title, values }: { title: string; values: Record<string, number> }) {
  const items = Object.entries(values).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const largest = items[0]?.[1] || 1;
  return <div className="stats-card"><h3>{title}</h3>{items.length ? <ol className="ranking">
    {items.map(([name, seconds]) => <li key={name}><div><b>{name}</b><span>{seconds < 60 ? Math.round(seconds) + 's' : Math.round(seconds / 60) + 'm'}</span></div>
      <span className="rank-track"><i style={{ width: (seconds / largest * 100) + '%' }}/></span></li>)}
  </ol> : <p className="muted">Play music to see your results.</p>}</div>;
}

export function StatsView() {
  const stats = useUser(state => state.stats);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() + index - 6);
    return { name: new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date), seconds: stats.days[dateKey(date)] || 0 };
  });
  const max = Math.max(60, ...days.map(day => day.seconds));
  return <section className="stats-page page-enter">
    <div className="page-heading"><div><h1>Seraphon Wrapped</h1><p>Your listening activity on this device.</p></div></div>
    <div className="stats-card activity-card">
      <div className="activity-head"><div className="library-icon"><BarChart3 size={24}/></div><div><strong>{(stats.seconds / 60).toFixed(1)}</strong><span>Minutes listened</span></div></div>
      <div className="activity-chart" aria-label="Minutes listened over the last seven days">
        {days.map((day, index) => <div key={index} className="day-column" aria-label={day.name + ' ' + (day.seconds / 60).toFixed(1) + ' minutes'}>
          <div className="day-bar"><i style={{height: Math.max(2, day.seconds / max * 100) + '%'}}/></div>
          <span>{day.name}</span>
        </div>)}
      </div>
    </div>
    <div className="stats-grid"><Ranking title="Top genres" values={stats.genres}/><Ranking title="Favorite themes" values={stats.themes}/><Ranking title="Mood breakdown" values={stats.moods}/></div>
  </section>;
}
