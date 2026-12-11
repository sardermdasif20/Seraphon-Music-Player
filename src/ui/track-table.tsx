import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, MoreHorizontal, Play, Pause, RadioTower } from 'lucide-react';
import { formatTime, matchText, providerName, supportedTrack, type Track } from '@/core/model';
import { countryFlag } from '@/core/radio';
import { useUser } from '@/core/state';
import { isBlockedTrack } from '@/core/content-policy';
import { player } from '@/core/player';
import { warmPlayback } from '@/core/playback-warmup';
import { BeatGlyph, usePlayback } from './primitives';
import { TrackArtwork } from './track-artwork';
import { TrackPreferences } from './track-preferences';
import { tapFeedback } from '@/lib/haptics';

const pageSize = 30;
type TrackActions = { onMenu: (track: Track) => void; onArtist?: (name: string) => void };
type RowProps = TrackActions & { track: Track; index: number; active: boolean; playing: boolean; catalog: boolean; onPlay: (index: number) => void; onWarm: (track: Track) => void };

const TrackRow = memo(function TrackRow({ track, index, active, playing, catalog, onPlay, onWarm, onMenu, onArtist }: RowProps) {
  const preview = track.streams.every(stream => stream.preview);
  const byline = track.live ? [countryFlag(track.countryCode), track.country || track.artist, track.bitRate ? track.bitRate + ' kbps' : undefined, track.codec]
    .filter(Boolean).join(' · ') : track.artist + (track.album && !track.original ? ' · ' + track.album : '');
  const artistAction = onArtist && !track.live && matchText(track.artist) !== 'unknown artist';
  return <div className={'track-row ' + (active ? 'current-track' : '')} role="listitem">
    <span className="track-index">{playing ? <BeatGlyph/> : String(index + 1).padStart(2, '0')}</span>
    <div className="track-cell">
      <button type="button" className="track-identity"
        onPointerEnter={event => { if (!active && event.pointerType === 'mouse') onWarm(track); }}
        onPointerDown={event => { if (!playing && event.isPrimary && event.button === 0) onWarm(track); }}
        onClick={() => { if (playing) { tapFeedback(); player.pause(); } else onPlay(index); }}
        aria-label={(playing ? 'Pause ' : 'Play ') + track.title}>
        <div className="art-with-play"><TrackArtwork track={track}/>
          <span>{playing ? <Pause size={15} fill="currentColor"/> : <Play size={15} fill="currentColor"/>}</span></div>
        <div className="truncated track-title"><strong>{track.title}</strong>
          {!artistAction && <small className="track-station-info" title={byline}>{byline}</small>}</div>
      </button>
      {artistAction && <div className="track-author">
        <button type="button" aria-label={'Find tracks by ' + track.artist} onClick={() => onArtist(track.artist)}>{track.artist}</button>
        {track.album && !track.original && <span className="track-album"> · {track.album}</span>}
      </div>}
    </div>
    {catalog && <span className="source-tag">{preview ? 'Deezer preview' : track.live ? <><RadioTower size={12}/> Live</> : providerName[track.streams[0].provider]}</span>}
    {!catalog && <span className="track-genre">{track.genre || '—'}</span>}
    <TrackPreferences track={track} className="row-preferences"/>
    <time className="track-time">{track.live ? 'Live' : preview ? '0:30' : formatTime(track.duration)}</time>
    <button className="icon-button track-menu-button" type="button" aria-label={'Options for ' + track.title} title="Track options" onClick={() => onMenu(track)}><MoreHorizontal size={19}/></button>
  </div>;
});

export const TrackTable = memo(function TrackTable({ tracks, onMenu, onArtist, catalog = false, pageKey, onMore, loadingMore }: TrackActions & {
  tracks: Track[]; catalog?: boolean; pageKey?: string; onMore?: () => void; loadingMore?: boolean;
}) {
  const current = usePlayback('current');
  const playing = usePlayback('playing');
  const blockedCreators = useUser(state => state.blockedCreators);
  const visible = useMemo(() => tracks.flatMap(entry => {
    const track = supportedTrack(entry);
    return track && !isBlockedTrack(track, blockedCreators) ? [track] : [];
  }), [tracks, blockedCreators]);
  const onPlay = useCallback((index: number) => player.play(visible, index), [visible]);
  useEffect(() => { visible.slice(0, 4).forEach(warmPlayback); }, [visible]);
  const key = pageKey ?? visible[0]?.id;
  const [page, setPage] = useState<{ key?: string; limit: number }>();
  const limit = page && page.key === key ? page.limit : pageSize;
  function more() {
    setPage({ key, limit: limit + pageSize });
    if (visible.length <= limit) onMore?.();
  }
  return <>
    <div className={'track-table ' + (catalog ? 'track-table-catalog' : '')} role="list" aria-label="Tracks">
      {visible.slice(0, limit).map((track, index) => <TrackRow key={track.id} track={track} index={index} catalog={catalog}
        active={current.id === track.id} playing={playing && current.id === track.id}
        onPlay={onPlay} onWarm={warmPlayback} onMenu={onMenu} onArtist={onArtist}/>)}
    </div>
    {(visible.length > limit || onMore || loadingMore) && <div className="load-more">
      <button className="button secondary" type="button" disabled={loadingMore} onClick={more}><ArrowDown size={16}/>{loadingMore ? 'Loading…' : 'Load more'}</button>
    </div>}
  </>;
});
