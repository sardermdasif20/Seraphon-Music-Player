import { memo, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Activity, AudioLines, Car, ListMusic, Maximize2, Mic2, Minus, Moon, MoreHorizontal, Pause, Play,
  Repeat, Repeat1, Shuffle, SkipBack, SkipForward, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { player } from '@/core/player';
import { lyrics } from '@/core/metadata';
import { formatTime, providerName, type LyricResult, type Track } from '@/core/model';
import { useUser } from '@/core/state';
import type { VisualizerStyle } from '@/core/themes';
import { useActiveVisualizer } from '@/core/visualizer-settings';
import { TrackArtwork } from './track-artwork';
import { LikeButton, TrackPreferences } from './track-preferences';
import { setPlayerVolume } from '@/lib/android-media';
import { tapFeedback } from '@/lib/haptics';
import { Modal, Range, usePlayback } from './primitives';
import { Visualizer } from './visualizer';

export type PanelView = 'queue' | 'lyrics';
type Lyrics = { data?: LyricResult; loading: boolean; error?: boolean };
const lyricCache = new Map<string, LyricResult>();

export function useLyrics(track: Track): Lyrics {
  const [result, setResult] = useState<{ id: string; value: Lyrics }>();
  useEffect(() => {
    if (track.instrumental || track.live || track.streams.every(stream => stream.preview)) return;
    if (lyricCache.has(track.id)) {
      setResult({ id: track.id, value: { data: lyricCache.get(track.id), loading: false } });
      return;
    }
    const controller = new AbortController();
    void lyrics(track, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      if (lyricCache.size >= 100) lyricCache.delete(lyricCache.keys().next().value!);
      lyricCache.set(track.id, data);
      setResult({ id: track.id, value: { data, loading: false } });
    }).catch(() => { if (!controller.signal.aborted) setResult({ id: track.id, value: { loading: false, error: true } }); });
    return () => controller.abort();
  }, [track]);
  if (track.instrumental) return { data: { synced: [], instrumental: true }, loading: false };
  if (track.live || track.streams.every(stream => stream.preview)) return { loading: false };
  return result?.id === track.id ? result.value : { loading: true };
}

function LyricPane({ result }: { result: Lyrics }) {
  const playing = usePlayback('playing');
  const track = usePlayback('current');
  const duration = usePlayback('duration');
  const container = useRef<HTMLDivElement>(null);
  const active = useRef<HTMLButtonElement>(null);
  const lines = result.data?.synced || [];
  const [index, setIndex] = useState(-1);
  useEffect(() => {
    if (!lines.length) return;
    let frame = 0, last = -Infinity, cue = -2;
    function sync() {
      const next = lines.findLastIndex(line => line.at <= player.getPosition() + .045);
      if (cue !== next) { cue = next; setIndex(next); }
    }
    function draw(now: number) {
      if (now - last >= 80) { last = now; sync(); }
      frame = requestAnimationFrame(draw);
    }
    const unsubscribe = player.subscribe(sync);
    sync();
    if (playing) frame = requestAnimationFrame(draw);
    return () => { unsubscribe(); cancelAnimationFrame(frame); };
  }, [lines, playing]);
  useEffect(() => {
    const frame = container.current;
    if (!frame || !active.current || index < 0) return;
    const center = active.current.offsetTop - frame.clientHeight * .32;
    frame.scrollTo({ top: Math.max(0, center), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [index]);

  if (result.loading) return <div className="panel-note"><Mic2 size={20}/><p>Looking up lyrics…</p></div>;
  if (result.data?.instrumental || !lines.length && !result.data?.plain) {
    return <div className="panel-note"><Mic2 size={20}/><p>{result.data?.instrumental ? 'Instrumental track' : track.live ? 'Lyrics are unavailable for live radio.' : track.streams.every(stream => stream.preview) ? 'Lyrics sync requires the full track.' : result.error ? 'Lyrics are unavailable right now.' : 'No matching lyrics found.'}</p></div>;
  }
  if (!lines.length) return <div className="lyrics-lines lyrics-plain">{result.data?.plain}</div>;
  return <div className="lyrics-lines" ref={container} aria-label="Synced lyrics">
    {lines.map((line, i) => <button className={(i === index ? 'active-lyric ' : '') + (i < index ? 'past-lyric' : '')} key={line.at + '|' + i}
      ref={i === index ? active : undefined} type="button" disabled={Boolean(duration && line.at > duration)}
      aria-current={i === index ? 'true' : undefined} onClick={() => player.seek(line.at)}>{line.text || '♪'}</button>)}
  </div>;
}

export function QueuePane() {
  const queue = usePlayback('queue');
  const index = usePlayback('index');
  const suggested = usePlayback('suggestedIds');
  const [limit, setLimit] = useState(30);
  const upcoming = queue.slice(index + 1, index + 1 + limit);
  if (!upcoming.length) return <div className="panel-note"><ListMusic size={20}/><p>Nothing queued after this track.</p></div>;
  return <div className="queue-list" aria-label="Upcoming tracks">{upcoming.map((track, i) => <div className="queue-row" key={track.id + i}>
    <button className="queue-track" type="button" onClick={() => player.jump(index + 1 + i)} aria-label={'Play ' + track.title}>
      <TrackArtwork track={track}/><span className="truncated"><strong title={track.title}>{track.title}</strong>
        <small>{track.artist}{suggested.includes(track.id) && ' · Suggested'}</small></span></button>
    <button className="icon-button queue-remove" type="button" onClick={() => player.remove(index + 1 + i)} aria-label={'Remove ' + track.title + ' from queue'} title="Remove from queue"><Minus size={15}/></button>
  </div>)}
    {queue.length - index - 1 > limit && <button className="button secondary" type="button" onClick={() => setLimit(count => count + 30)}>Load more queued tracks</button>}
  </div>;
}

function Panels({ view, setView, lyric, smart = false }: { view: PanelView; setView: (value: PanelView) => void; lyric: Lyrics; smart?: boolean }) {
  return <section className="monitor-panels">
    <div className="panel-tabs" role="group" aria-label="Now playing panels">
      <button className={view === 'queue' ? 'selected' : ''} aria-pressed={view === 'queue'} onClick={() => setView('queue')}><ListMusic size={15}/> {smart ? 'Up Next & Smart Suggestions' : 'Up next'}</button>
      <button className={view === 'lyrics' ? 'selected' : ''} aria-pressed={view === 'lyrics'} onClick={() => setView('lyrics')}><Mic2 size={15}/> Lyrics</button>
    </div>
    {view === 'queue' ? <QueuePane/> : <LyricPane result={lyric}/>}
  </section>;
}

function TrackLabel({ track, onMenu, large = false }: { track: Track; onMenu: (track: Track) => void; large?: boolean }) {
  const provider = usePlayback('source');
  return <div className={large ? 'monitor-details larger' : 'monitor-details'}><div className="truncated">
    <h3 title={track.title}>{track.title}</h3><p>{track.artist}{track.live ? ' · Live radio' : track.album ? ' · ' + track.album : ''}</p>
    {!!provider && provider !== 'seraphon' && <small>{provider === 'deezer' ? 'Deezer preview' : providerName[provider]}</small>}
  </div><button className="icon-button" type="button" title="Track options" aria-label="Now playing track options" onClick={() => onMenu(track)}><MoreHorizontal size={20}/></button></div>;
}

function PlaybackBackdrop({ artwork, gradient = false }: { artwork?: string; gradient?: boolean }) {
  if (!artwork) return null;
  return <div className="playback-backdrop" aria-hidden="true">
    {!gradient && <img key={artwork} src={artwork} alt="" referrerPolicy="no-referrer" decoding="async" draggable={false}
      onError={event => { event.currentTarget.hidden = true; }}/>}
  </div>;
}

export function Monitor({ view, setView, accent, mode, lyric, artwork, onOpen, onVisual, onMenu }: {
  view: PanelView; setView: (view: PanelView) => void; accent: string; mode: VisualizerStyle; lyric: Lyrics; artwork?: string;
  onOpen: () => void; onVisual: () => void; onMenu: (track: Track) => void;
}) {
  const track = usePlayback('current');
  const playing = usePlayback('playing');
  const dsp = usePlayback('dsp');
  const selectedVisualizer = useActiveVisualizer(mode);
  return <aside className="monitor" aria-label="Now playing">
    <PlaybackBackdrop artwork={artwork} gradient/>
    <div className="monitor-heading"><h2>Now playing</h2><button className="icon-button" type="button" title="Expand now playing" aria-label="Expand now playing" onClick={onOpen}><Maximize2 size={16}/></button></div>
    <TrackArtwork track={track} className="monitor-cover" eager />
    <TrackLabel track={track} onMenu={onMenu}/>
    <button className="spectrum" type="button" onClick={onVisual} aria-label="Open fullscreen visualizer">
      <span className="spectrum-label"><span><Activity size={13}/>{!dsp ? 'DIRECT STREAM' : selectedVisualizer === 'Spectrum Bars' ? 'SPECTRUM' : selectedVisualizer.toUpperCase()}</span><Maximize2 size={12}/></span>
      <Visualizer mode={mode} accent={accent} track={track} playing={playing} compact/>
    </button>
    <Panels view={view} setView={setView} lyric={lyric}/>
  </aside>;
}

const stopControl = (event: ReactMouseEvent) => event.stopPropagation();
const isolate = (action: () => void) => (event: ReactMouseEvent) => { stopControl(event); action(); };

function Timeline() {
  const duration = usePlayback('duration');
  const current = usePlayback('current');
  const playing = usePlayback('playing');
  const range = useRef<HTMLInputElement>(null);
  const elapsed = useRef<HTMLTimeElement>(null);
  useEffect(() => {
    const slider = range.current, label = elapsed.current;
    if (!slider || !label || current.live) return;
    let frame = 0;
    let previous = -1;
    function paint() {
      const position = player.getPosition();
      const value = Math.min(duration, Math.floor(position * 10) / 10);
      if (value !== previous) {
        previous = value;
        slider!.value = String(value);
        slider!.style.setProperty('--range-progress', (duration ? value * 100 / duration : 0).toFixed(2) + '%');
        const text = formatTime(position);
        if (label!.textContent !== text) label!.textContent = text;
      }
    }
    function draw() { paint(); frame = requestAnimationFrame(draw); }
    paint();
    const unsubscribe = player.subscribe(paint);
    const reveal = () => {
      cancelAnimationFrame(frame);
      if (playing && !document.hidden) frame = requestAnimationFrame(draw);
    };
    reveal();
    document.addEventListener('visibilitychange', reveal);
    return () => { unsubscribe(); cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', reveal); };
  }, [current, duration, playing]);
  return <div className="timeline" onClick={stopControl}>
    <time ref={elapsed}>{current.live ? 'LIVE' : '0:00'}</time>
    <input ref={range} type="range" className="range seek" aria-label="Seek" min={0} max={duration || 1} step={.1}
      defaultValue={0} disabled={!duration || current.live} onClick={stopControl}
      onChange={event => player.seek(event.currentTarget.valueAsNumber)}/>
    <time>{current.live ? '' : formatTime(duration || current.duration)}</time>
  </div>;
}

function Transport({ sheet = false }: { sheet?: boolean }) {
  const playing = usePlayback('playing');
  const loading = usePlayback('loading');
  const shuffle = usePlayback('shuffle');
  const repeat = usePlayback('repeat');
  const queue = usePlayback('queue');
  const index = usePlayback('index');
  const playLabel = loading ? 'Cancel loading' : playing ? 'Pause' : 'Play';
  return <div className={'transport ' + (sheet ? 'sheet-transport' : '')}>
    <button className={'icon-button utility-transport ' + (shuffle ? 'is-active' : '')} title="Shuffle" aria-label="Shuffle" aria-pressed={shuffle} onClick={isolate(player.shuffle)}><Shuffle size={17}/></button>
    <button className="icon-button previous-button" aria-label="Previous track" title="Previous track" onClick={isolate(player.previous)}><SkipBack size={18} fill="currentColor"/></button>
    <button className={'play-button ' + (loading ? 'loading-play' : '')} aria-label={playLabel} title={playLabel}
      onClick={isolate(() => { tapFeedback(); player.toggle(); })}>
      {loading ? <span className="spinner"/> : playing ? <Pause size={20} fill="currentColor"/> : <Play size={20} fill="currentColor"/>}
    </button>
    <button className="icon-button next-button" aria-label="Next track" title="Next track" disabled={index === queue.length - 1 && repeat !== 'all'} onClick={isolate(player.next)}><SkipForward size={18} fill="currentColor"/></button>
    <button className={'icon-button utility-transport ' + (repeat !== 'off' ? 'is-active' : '')} title={'Repeat ' + repeat} aria-label={'Repeat ' + repeat} onClick={isolate(player.cycleRepeat)}>
      {repeat === 'one' ? <Repeat1 size={17}/> : <Repeat size={17}/>}
    </button>
  </div>;
}

function Volume() {
  const settings = useUser(state => state.settings);
  const update = useUser(state => state.setAudio);
  return <div className="volume" onClick={stopControl}>
    <button className="icon-button" aria-label={settings.muted ? 'Unmute' : 'Mute'} title={settings.muted ? 'Unmute' : 'Mute'} onClick={() => update({ muted: !settings.muted })}>
      {settings.muted || !settings.volume ? <VolumeX size={18}/> : <Volume2 size={18}/>}</button>
    <Range label="Volume" value={settings.muted ? 0 : settings.volume} onChange={setPlayerVolume}/>
  </div>;
}

export const PlayerDock = memo(function PlayerDock({ artwork, onOpen, onQueue, onAudio, onVisual }: {
  artwork?: string; onOpen: () => void; onQueue: () => void; onAudio: () => void; onVisual: () => void;
}) {
  const track = usePlayback('current');
  const loading = usePlayback('loading');
  const buffering = usePlayback('buffering');
  return <footer className="player-dock" aria-label="Audio player">
    <PlaybackBackdrop artwork={artwork} gradient/>
    <div className="player-current">
      <button className="player-identity" type="button" aria-label="Open now playing" onClick={onOpen}>
        <TrackArtwork track={track}/><span className="truncated"><strong>{track.title}</strong><small>{loading ? 'Connecting…' : buffering ? 'Buffering…' : track.artist}</small></span>
      </button><LikeButton track={track} className="player-like"/>
    </div>
    <div className="player-center"><Transport/><Timeline/></div>
    <div className="player-controls">
      <button className="icon-button" title="Audio studio" aria-label="Audio studio" onClick={isolate(onAudio)}><SlidersHorizontal size={18}/></button>
      <button className="icon-button" title="Queue" aria-label="Queue" onClick={isolate(onQueue)}><ListMusic size={19}/></button>
      <Volume/>
      <button className="icon-button expand-dock" title="Visualizer" aria-label="Visualizer" onClick={isolate(onVisual)}><Maximize2 size={17}/></button>
    </div>
  </footer>;
});

export function NowSheet({ onClose, view, setView, lyric, artwork, accent, mode, onSleep, onVisual, onAudio, onMenu }: {
  onClose: () => void; view: PanelView; setView: (value: PanelView) => void; lyric: Lyrics; artwork?: string;
  accent: string; mode: VisualizerStyle; onSleep: () => void; onVisual: () => void; onAudio: () => void; onMenu: (track: Track) => void;
}) {
  const track = usePlayback('current');
  const playing = usePlayback('playing');
  const sleepUntil = usePlayback('sleepUntil');
  const oneHand = useUser(state => state.oneHand);
  const [menu, setMenu] = useState(false);
  const start = useRef<{ x: number; y: number; pointer: number } | undefined>(undefined);
  const begin = (event: ReactPointerEvent<HTMLElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    start.current = { x: event.clientX, y: event.clientY, pointer: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const end = (event: ReactPointerEvent<HTMLElement>) => {
    const from = start.current;
    start.current = undefined;
    if (from?.pointer !== event.pointerId) return;
    const x = event.clientX - from.x, y = event.clientY - from.y;
    if (y > 64 && y > Math.abs(x)) onClose();
  };
  return <Modal title="Now playing" onClose={onClose} minimize className={'now-dialog' + (oneHand ? ' now-one-hand' : '')}
    headerAction={<div className="playback-menu">
      <button type="button" className="icon-button close-button" aria-label="Playback menu" aria-expanded={menu}
        onClick={() => setMenu(value => !value)}><MoreHorizontal size={22}/></button>
      {menu && <div className="playback-menu-options" role="group" aria-label="Playback options">
        <button type="button" onClick={onSleep}><Moon size={17}/>{sleepUntil ? 'Sleep timer active' : 'Sleep timer'}</button>
        <button type="button" aria-pressed={oneHand} onClick={() => {
          useUser.getState().setOneHand(!oneHand); tapFeedback(); setMenu(false);
        }}><Car size={17}/> Car / one-hand mode {oneHand ? 'on' : 'off'}</button>
      </div>}
    </div>}>
    <PlaybackBackdrop artwork={artwork}/>
    <div className="now-sheet">
      <div className="sheet-art-zone">
        <div className="album-gestures" onPointerDown={begin} onPointerUp={end}
          onPointerCancel={() => { start.current = undefined; }}>
          <TrackArtwork track={track} className="sheet-cover" eager/>
        </div>
        <button className="spectrum now-spectrum" type="button" onClick={onVisual} aria-label="Open fullscreen visualizer">
          <span className="spectrum-label"><span><Activity size={13}/> VISUALIZER</span><Maximize2 size={13}/></span>
          <Visualizer mode={mode} accent={accent} track={track} playing={playing} compact/>
        </button>
      </div>
      <div className="sheet-body">
        <div className="sheet-meta"><TrackLabel track={track} onMenu={onMenu} large/><TrackPreferences track={track}/></div>
        <div className="sheet-control-stack"><Timeline/><Transport sheet/></div>
        <div className="sheet-extras"><button className="button secondary" onClick={onVisual}><AudioLines size={17}/> Visualizer</button>
          <button className="button secondary" onClick={onAudio}><SlidersHorizontal size={17}/> Audio studio</button><Volume/></div>
        <Panels view={view} setView={setView} lyric={lyric} smart/>
      </div>
    </div>
  </Modal>;
}

export { VisualMode } from './visualizer-view';
