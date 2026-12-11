import { useEffect, useState } from 'react';
import { ArrowUpRight, Check, Clock, CloudDownload, ExternalLink, Heart, Info, ListEnd, ListPlus, Moon, PictureInPicture2, Plus, Radio, ShieldOff, Trash2 } from 'lucide-react';
import { player } from '@/core/player';
import { blockedCreatorsByDefault, creatorKey } from '@/core/content-policy';
import { formatTime, providerName, type Track } from '@/core/model';
import { trackDetails, type TrackDetails } from '@/core/metadata';
import { useUser } from '@/core/state';
import { TrackArtwork } from './track-artwork';
import { Modal, Range, Toggle, usePlayback } from './primitives';
import { tapFeedback } from '@/lib/haptics';

export function Settings({ onClose, why, weatherStatus, openSleep, mini, onSaved }: {
  onClose: () => void; why: string; weatherStatus: string; openSleep: () => void; mini: () => void; onSaved: () => void;
}) {
  const { auto, setAuto, weather, setWeather, jamendoId, setJamendo, crt, setCrt } = useUser();
  const scale = useUser(state => state.uiScale);
  const setScale = useUser(state => state.setUiScale);
  const selectScale = (value: number) => { setScale(value); tapFeedback(); };
  const [client, setClient] = useState(jamendoId);
  const [creator, setCreator] = useState('');
  const [filterFeedback, setFilterFeedback] = useState('');
  const { blockedCreators, blockCreator, unblockCreator, showOnlineArtwork, setShowOnlineArtwork } = useUser();
  return <Modal className="settings-dialog" title="Settings" onClose={onClose}>
    <section className="settings-section display-scale">
      <h3>Display &amp; DPI Scaling</h3>
      <div className="filter-row" role="group" aria-label="Display scale presets">{([['Compact',85],['Default',100],['Comfortable',115],['Large',130]] as const)
        .map(([name,value]) => <button className={'chip ' + (scale === value ? 'selected' : '')} type="button" key={value}
          aria-pressed={scale === value} onClick={() => selectScale(value)}>{name} {value}%</button>)}</div>
      <div className="scale-range"><Range label="UI scale" min={75} max={150} step={1} value={scale} onChange={setScale}/><output>{scale}%</output></div>
      <button className="text-button" type="button" onClick={() => selectScale(100)}>Reset to Default DPI (100%)</button>
    </section>
    <section className="settings-section">
      <h3>Content filters</h3>
      <div className="setting-row"><div><b>Online artwork</b><small>Show cover images from online catalogs and look up missing covers.</small></div>
        <Toggle label="Show online artwork" checked={showOnlineArtwork} onChange={setShowOnlineArtwork}/></div>
      <form className="jamendo-form creator-form" onSubmit={event => {
        event.preventDefault();
        const name = creator.trim();
        if (!creatorKey(name)) return;
        const added = blockCreator(name);
        setFilterFeedback(name + (added ? ' blocked.' : ' is already blocked.'));
        if (added) setCreator('');
      }}>
        <label>Creator name or @handle<input value={creator} maxLength={160} onChange={event => {
          setCreator(event.target.value); setFilterFeedback('');
        }} placeholder="Enter a creator name" autoComplete="off"/></label>
        <button type="submit" className="button secondary" disabled={!creatorKey(creator)}><ShieldOff size={15}/> Block creator</button>
      </form>
      <ul className="creator-blocks" aria-label="Blocked creators">
        {blockedCreatorsByDefault.map(name => <li key={name}><span>{name}</span><small>Built-in block</small></li>)}
        {blockedCreators.map(name => <li key={name}><span>{name}</span>
          <button className="text-button" type="button" aria-label={'Unblock ' + name} onClick={() => {
            unblockCreator(name); setFilterFeedback(name + ' unblocked.');
          }}>Unblock</button></li>)}
      </ul>
      {filterFeedback && <p className="source-feedback" role="status">{filterFeedback}</p>}
    </section>
    <section className="settings-section">
      <h3>Adaptive appearance</h3>
      <div className="setting-row"><div><b>Auto-Adapt</b><small>{why}</small></div><Toggle label="Auto-Adapt" checked={auto} onChange={setAuto}/></div>
      <div className="setting-row"><div><b>Local weather</b><small>{weatherStatus || 'Share approximate coordinates with Open-Meteo to adapt the theme to the weather.'}</small></div>
        <Toggle label="Use local weather" checked={weather} onChange={setWeather}/></div>
      <div className="setting-row"><div><b>CRT curvature</b><small>Curved edges and scanlines for electronic and hardware themes.</small></div><Toggle label="CRT curvature" checked={crt} onChange={setCrt}/></div>
    </section>
    <section className="settings-section">
      <h3>Music sources</h3>
      <form className="jamendo-form" onSubmit={event => { event.preventDefault(); setJamendo(client.trim()); onSaved(); }}>
        <label>Jamendo client ID<input value={client} maxLength={100} onChange={event => setClient(event.target.value)} autoComplete="off" placeholder="Enter your public client ID"/></label>
        <button type="submit" className="button secondary"><Check size={15}/> Save</button>
      </form>
      <a className="text-button" href="https://developer.jamendo.com/" target="_blank" rel="noreferrer">Get a Jamendo client ID <ExternalLink size={14}/></a>
    </section>
    <section className="settings-section">
      <h3>Player</h3>
      <div className="setting-actions"><button className="button secondary" onClick={openSleep}><Moon size={17}/> Sleep timer</button>
        <button className="button secondary" onClick={mini}><PictureInPicture2 size={17}/> Mini-player</button></div>
    </section>
    <section className="settings-section">
      <h3>Keyboard shortcuts</h3>
      <div className="keyboard-list">
        {[['Space','Play / pause'],['← →','Seek 5 seconds'],['/','Search'],['T','Theme Studio'],['A','Auto-Adapt'],['L','Lyrics'],['V','Visualizer']].map(([key,label]) =>
          <span key={key}><kbd>{key}</kbd>{label}</span>)}
      </div>
    </section>
  </Modal>;
}

export function SleepTimer({ onClose, notify }: { onClose: () => void; notify: (message: string) => void }) {
  const sleepUntil = usePlayback('sleepUntil');
  const [minutes, setMinutes] = useState(30);
  const [fade, setFade] = useState(30);
  const [clock, setClock] = useState(0);
  useEffect(() => {
    setClock(Date.now());
    const interval = setInterval(() => setClock(Date.now()), 500);
    return () => clearInterval(interval);
  }, []);
  return <Modal title="Sleep timer" className="small-dialog" description="Fade audio before the player pauses." onClose={onClose}>
    {sleepUntil && clock ? <p className="sleep-count"><Clock size={21}/> {formatTime(Math.ceil((sleepUntil - clock) / 1000))} remaining</p> : null}
    <div className="filter-row">{[5,15,30,45,60].map(time => <button type="button" aria-pressed={minutes === time} className={'chip ' + (minutes === time ? 'selected' : '')} onClick={() => setMinutes(time)} key={time}>{time} min</button>)}</div>
    <div className="compact-form"><label>Minutes<input value={minutes} type="number" min={1} max={240} onChange={event => setMinutes(Number(event.target.value))}/></label>
      <label>Fade duration<select value={fade} onChange={event => setFade(Number(event.target.value))}><option value={10}>10 seconds</option><option value={30}>30 seconds</option><option value={60}>60 seconds</option></select></label></div>
    <div className="view-actions"><button className="button primary" disabled={minutes < 1 || minutes > 240} onClick={() => { player.setSleep(minutes, fade); notify('Sleep timer set for ' + minutes + ' min'); onClose(); }}>Set timer</button>
      {!!sleepUntil && <button className="button secondary" type="button" onClick={() => { player.setSleep(0); notify('Sleep timer cleared'); onClose(); }}>Clear timer</button>}</div>
  </Modal>;
}

export function PlaylistName({ initial = '', rename = false, onSave, onClose }: { initial?: string; rename?: boolean; onSave: (value: string) => void; onClose: () => void }) {
  const [name, setName] = useState(initial);
  return <Modal title={rename ? 'Rename playlist' : 'Create playlist'} onClose={onClose} className="small-dialog">
    <form className="stack-form" onSubmit={event => { event.preventDefault(); if (name.trim()) onSave(name.trim()); }}>
      <label>Playlist name<input placeholder="My playlist" value={name} maxLength={64} aria-label="Playlist name" onChange={event => setName(event.target.value)} /></label>
      <div className="view-actions"><button type="submit" className="button primary" disabled={!name.trim()}>{rename ? <Check size={16}/> : <Plus size={16}/>} {rename ? 'Save name' : 'Create playlist'}</button>
        <button type="button" className="button secondary" onClick={onClose}>Cancel</button></div>
    </form>
  </Modal>;
}

export function TrackMenu({ track, onClose, onDetails, onAdd, onCache, onRemove, onQueue, onBlock, notification }: {
  track: Track; onClose: () => void; onDetails: () => void; onAdd: (id?: string) => void; onCache?: () => Promise<void>;
  onRemove?: { title: string; action: () => void }; onQueue: () => void; onBlock: (name: string) => void; notification: string;
}) {
  const [busy, setBusy] = useState(false);
  const liked = useUser(state => state.liked.some(item => item.id === track.id));
  const playlists = useUser(state => state.playlists);
  const author = track.uploader || track.artist;
  const blockable = !track.original && Boolean(creatorKey(author)) && creatorKey(author) !== 'unknownartist';
  return <Modal title="Track options" description={track.title + ' · ' + track.artist} onClose={onClose} className="small-dialog">
    <div className="menu-options">
      <button onClick={() => useUser.getState().toggleLike(track)}><Heart size={17} fill={liked ? 'currentColor' : 'none'}/>{liked ? 'Remove from Liked Songs' : 'Like song'}</button>
      <button onClick={onQueue}><ListEnd size={17}/> Add to queue</button>
      {onCache && <button disabled={busy} onClick={() => {
        setBusy(true); void onCache().finally(() => setBusy(false));
      }}><CloudDownload size={17}/> {busy ? 'Saving audio…' : 'Save offline'}</button>}
      <button onClick={onDetails}><Info size={17}/> Track details</button>
      {blockable && <button onClick={() => onBlock(author)}><ShieldOff size={17}/> Block {author}</button>}
      {onRemove && <button onClick={onRemove.action}><Trash2 size={17}/> {onRemove.title}</button>}
      <div className="menu-playlists"><b><ListPlus size={17}/> Add to playlist</b>
        {playlists.map(item => <button key={item.id} onClick={() => onAdd(item.id)}>{item.name}</button>)}
        <button onClick={() => onAdd()}><Plus size={15}/> Create a playlist</button>
      </div>
      {notification && <p className="muted" role="status">{notification}</p>}
    </div>
  </Modal>;
}

export function TrackDetailDialog({ track, onClose }: { track: Track; onClose: () => void }) {
  const [details, setDetails] = useState<TrackDetails>();
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const scope = new AbortController();
    void trackDetails(track, scope.signal).then(result => { if (!scope.signal.aborted) setDetails(result); })
      .catch(() => undefined).finally(() => { if (!scope.signal.aborted) setLoading(false); });
    return () => scope.abort();
  }, [track]);
  return <Modal title="Track details" onClose={onClose} className="details-dialog">
    <div className="details-track"><TrackArtwork track={track} src={details?.cover} eager/><div><h3>{track.title}</h3><p>{track.artist}</p><small>{track.album || (track.live ? 'Live radio' : providerName[track.streams[0].provider])}</small></div></div>
    <dl className="detail-facts">
      {track.duration && <div><dt>Duration</dt><dd>{formatTime(track.duration)}</dd></div>}
      {(details?.bpm || track.bpm) && <div><dt>Tempo</dt><dd>{details?.bpm || track.bpm} BPM</dd></div>}
      {details?.releaseDate && <div><dt>First release</dt><dd>{details.releaseDate}</dd></div>}
      {track.country && <div><dt>Country</dt><dd>{track.country}</dd></div>}
      {details?.artistCountry && <div><dt>Artist origin</dt><dd>{details.artistCountry}</dd></div>}
      {!!details?.fans && <div><dt>Deezer fans</dt><dd>{details.fans.toLocaleString()}</dd></div>}
      {track.license && <div><dt>License</dt><dd>{/^https:\/\//.test(track.license) ? <a href={track.license} target="_blank" rel="noreferrer">Creative Commons <ArrowUpRight size={13}/></a> : track.license}</dd></div>}
    </dl>
    {!!(details?.tags || track.tags)?.length && <div className="filter-row">{(details?.tags || track.tags)!.map(tag => <span className="chip" key={tag}>{tag}</span>)}</div>}
    {details?.biography && <div className="bio"><h4>About the artist</h4><p>{details.biography}</p></div>}
    {loading && <p className="muted" role="status">Looking up artist and recording information…</p>}
    <div className="view-actions">{(details?.links || (track.sourceUrl ? [{ label: track.live ? 'Station website' : 'Provider', url: track.sourceUrl }] : [])).map(link =>
      <a className="text-button" key={link.url} href={link.url} target="_blank" rel="noreferrer">{track.live && <Radio size={14}/>} {link.label}<ArrowUpRight size={14}/></a>)}</div>
  </Modal>;
}
