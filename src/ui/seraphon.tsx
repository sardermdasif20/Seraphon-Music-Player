'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { MotionConfig } from 'framer-motion';
import { ArrowUpRight, AudioLines, BarChart3, ChevronRight, CloudDownload, Compass, FolderOpen, Heart,
  History, LibraryBig, ListMusic, PanelLeftClose, PanelLeftOpen, Palette, Play, Pause, Plus, Radio, Search,
  Settings2, Sparkles, Upload, UserRound, X } from 'lucide-react';
import { useUser } from '@/core/state';
import { isBlockedTrack } from '@/core/content-policy';
import { categories, defaultTheme, palette, themes, themeTokens, type VisualizerStyle } from '@/core/themes';
import { player } from '@/core/player';
import { acceptsAudio, cacheAudio, droppedFiles, importTrack, nativeFolderFiles, removeAudio } from '@/core/storage';
import type { Track } from '@/core/model';
import type { Mix } from '@/core/originals';
import { AudioStudio } from './audio-studio';
import { Discover, MixDetail } from './discover';
import { CatalogView } from './catalog-view';
import { activeFilters, defaultFilters, FilterDrawer, type CatalogFilters, type SearchScope } from './catalog-filters';
import { SearchBar } from './search-bar';
import { ProfileAvatar, ProfileView } from './profile-view';
import { relatedTracks } from '@/core/related';
import { tapFeedback } from '@/lib/haptics';
import { useAndroidMedia } from './use-android-media';
import { TrackArtwork, useArtworkImage } from './track-artwork';
import { PlaylistName, Settings, SleepTimer, TrackDetailDialog, TrackMenu } from './dialogs';
import { Library, StatsView, type LibrarySection } from './library';
import { openMiniPlayer } from './mini-player';
import { Monitor, NowSheet, PlayerDock, QueuePane, VisualMode, useLyrics, type PanelView } from './now-playing';
import { Mark, Modal, usePlayback } from './primitives';
import { ThemeStudio } from './theme-studio';
import { useAdaptation } from './use-adaptation';

type View = { id: 'discover' | 'search' | 'radio' | 'stats' | 'profile' | LibrarySection } | { id: 'mix'; mix: Mix } | { id: 'playlist'; playlistId: string };
type Dialog = { id: 'themes' | 'audio' | 'settings' | 'filters' | 'now' | 'visual' | 'queue' | 'delete' } | { id: 'sleep'; fromPlayer?: boolean } |
  { id: 'options' | 'details'; track: Track } | { id: 'playlistName'; preset?: string; tracks?: Track[]; rename?: boolean };

const browseItems = [
  { id: 'discover', name: 'Discover', icon: Compass }, { id: 'search', name: 'Browse', icon: Search },
  { id: 'radio', name: 'Live radio', icon: Radio },
] as const;
const libraryItems = [
  { id: 'liked', name: 'Liked Songs', icon: Heart }, { id: 'recent', name: 'Recently Played', icon: History },
  { id: 'offline', name: 'Offline Tracks', icon: CloudDownload }, { id: 'local', name: 'Local Files', icon: FolderOpen },
] as const;

export function Seraphon() {
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const main = useRef<HTMLElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const previousTheme = useRef(defaultTheme);
  const dragLevels = useRef(0);
  const importingRef = useRef(false);
  const [view, setView] = useState<View>({ id: 'discover' });
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const expandedPlayer = dialog?.id === 'now' || dialog?.id === 'visual';
  const [phrase, setPhrase] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('all');
  const [filters, setFilters] = useState(defaultFilters);
  const [collapsed, setCollapsed] = useState(false);
  const [panel, setPanel] = useState<PanelView>('queue');
  const [override, setOverride] = useState<VisualizerStyle>();
  const [notice, setNotice] = useState('');
  const [optionNotice, setOptionNotice] = useState('');
  const [dragging, setDragging] = useState(false);
  const [importMessage, setImportMessage] = useState('');
  const [inlineMini, setInlineMini] = useState(false);
  const current = usePlayback('current');
  const playing = usePlayback('playing');
  const source = usePlayback('source');
  const error = usePlayback('error');
  const lyrics = useLyrics(current);
  const settings = useUser(state => state.settings);
  const uiScale = useUser(state => state.uiScale);
  const profile = useUser(state => state.profile);
  const nativeMedia = useAndroidMedia();
  const jamendoId = useUser(state => state.jamendoId);
  const blockedCreators = useUser(state => state.blockedCreators);
  const preferred = useUser(state => state.themeId);
  const custom = useUser(state => state.custom);
  const auto = useUser(state => state.auto);
  const weather = useUser(state => state.weather);
  const crt = useUser(state => state.crt);
  const playlists = useUser(state => state.playlists);
  const manual = custom.find(item => item.id === preferred) || themes.find(item => item.id === preferred) || defaultTheme;
  const { url: currentCover, fallback: coverIllustration } = useArtworkImage({ track: current });
  const playbackArtwork = source ? currentCover || coverIllustration : undefined;
  const { theme, accent: cover, why, weatherStatus } = useAdaptation(manual, auto, weather, current, playing, root, currentCover, expandedPlayer);
  const accent = palette(theme, cover).accent;
  const visual = override || theme.visualizer;
  const selectedPlaylist = view.id === 'playlist' ? playlists.find(item => item.id === view.playlistId) : undefined;

  const notify = useCallback((message: string) => {
    setNotice(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setNotice(''), 4200);
  }, []);

  useEffect(() => { void useUser.persist.rehydrate(); }, []);
  useEffect(() => {
    if (Capacitor.isNativePlatform() || navigator.userAgent.includes('Electron/') || process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.register('/service-worker.js').catch(() => undefined);
  }, []);
  useEffect(() => { player.update(nativeMedia ? { ...settings, volume: 1 } : settings, { jamendoId, blockedCreators }); },
    [settings, jamendoId, blockedCreators, nativeMedia]);
  useEffect(() => { player.setArtwork(current, currentCover); }, [current, currentCover]);
  useEffect(() => { previousTheme.current = theme; setOverride(undefined); }, [theme]);
  useEffect(() => {
    player.onHeard = track => useUser.getState().hear(track);
    player.onTrackSelected = () => { tapFeedback(); setPanel('queue'); setDialog({ id: 'now' }); };
    player.loadSuggestions = relatedTracks;
    player.onSleep = () => useUser.getState().setAudio({ ambient: {} });
    player.onListen = (seconds, track) => useUser.getState().addListening(seconds, track, previousTheme.current);
    return () => {
      player.onHeard = undefined; player.onTrackSelected = undefined; player.loadSuggestions = undefined;
      player.onListen = undefined; player.onSleep = undefined;
    };
  }, []);
  useEffect(() => { if (error) notify(error); }, [error, notify]);
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.background);
  }, [theme.background]);
  useEffect(() => { main.current?.scrollTo({ top: 0 }); }, [view]);
  const navigate = useCallback((next: View) => {
    setPhrase('');
    setSearchScope(next.id === 'radio' ? 'radio' : 'all');
    setView(next);
  }, []);
  const openArtist = useCallback((name: string) => {
    setPhrase(name.slice(0, 120));
    setSearchScope('artists');
    setView({ id: 'search' });
  }, []);
  const focusSearch = useCallback(() => {
    if (!search.current) return;
    search.current.focus(); search.current.select();
  }, []);
  const openCatalog = () => navigate({ id: 'search' });
  const openMenu = useCallback((track: Track) => { setOptionNotice(''); setDialog({ id: 'options', track }); }, []);
  const openPlayer = useCallback(() => setDialog({ id: 'now' }), []);
  const openAudio = useCallback(() => setDialog({ id: 'audio' }), []);
  const openVisualizer = useCallback(() => setDialog({ id: 'visual' }), []);
  const close = () => { setDialog(null); setOptionNotice(''); };
  const openPanel = useCallback((next: PanelView) => {
    setPanel(next);
    const monitor = document.getElementById('seraphon-monitor');
    if (!monitor?.getClientRects().length) setDialog({ id: 'now' });
    else monitor.scrollTo({ top: 360, behavior: 'smooth' });
  }, []);
  const openQueue = useCallback(() => {
    const monitor = document.getElementById('seraphon-monitor');
    if (monitor?.getClientRects().length) openPanel('queue');
    else setDialog({ id: 'queue' });
  }, [openPanel]);
  const toggleAuto = useCallback(() => {
    const state = useUser.getState();
    state.setAuto(!state.auto);
  }, []);

  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      const target = event.target;
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.isComposing ||
        target instanceof HTMLElement && (target.isContentEditable || Boolean(target.closest('input, textarea, select, button, a, [role="slider"]')) &&
          [' ', 'ArrowLeft', 'ArrowRight'].includes(event.key) || Boolean(target.closest('input, textarea, select')))) return;
      const key = event.key.toLowerCase();
      if ((key === 't' && dialog?.id === 'themes') || (key === 'v' && dialog?.id === 'visual')) {
        event.preventDefault(); setDialog(null); return;
      }
      if (dialog) return;
      switch (key) {
        case '/': event.preventDefault(); focusSearch(); break;
        case ' ': event.preventDefault(); player.toggle(); break;
        case 'arrowleft': event.preventDefault(); player.seek(player.getPosition() - 5); break;
        case 'arrowright': event.preventDefault(); player.seek(player.getPosition() + 5); break;
        case 't': event.preventDefault(); setDialog({ id: 'themes' }); break;
        case 'a': event.preventDefault(); toggleAuto(); break;
        case 'l': event.preventDefault(); openPanel('lyrics'); break;
        case 'v': event.preventDefault(); setDialog({ id: 'visual' }); break;
      }
    };
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, [dialog, focusSearch, openPanel, toggleAuto]);

  function searchChanged(value: string) {
    setPhrase(value);
    if (view.id !== 'radio' && view.id !== 'search') setView({ id: 'search' });
  }
  function submitSearch(value: string) {
    searchChanged(value.trim());
    useUser.getState().rememberSearch(value);
    main.current?.scrollTo({ top: 0 });
  }
  function changeScope(scope: SearchScope) {
    setSearchScope(scope);
    setView({ id: scope === 'radio' ? 'radio' : 'search' });
  }
  function changeFilters(patch: Partial<CatalogFilters>) {
    setFilters(previous => ({ ...previous, ...patch }));
    if (view.id !== 'radio' && view.id !== 'search') changeScope(searchScope);
  }

  async function importFiles(source: Iterable<File | null> | AsyncIterable<File | null>) {
    if (importingRef.current) { notify('An import is already running.'); return; }
    importingRef.current = true;
    let accepted = 0, failures = 0;
    navigate({ id: 'local' });
    setImportMessage('Reading audio files…');
    try {
      for await (const file of source) {
        if (!file) { failures++; continue; }
        if (!acceptsAudio(file)) continue;
        try {
          useUser.getState().addLocal(await importTrack(file));
          accepted++;
          setImportMessage(accepted + (accepted === 1 ? ' file imported…' : ' files imported…'));
        } catch { failures++; }
      }
      if (accepted) notify('Imported ' + accepted + (accepted === 1 ? ' audio file' : ' audio files') + (failures ? ' · ' + failures + ' could not be read' : ''));
      else notify(failures ? 'The audio files could not be imported.' : 'No supported audio files found.');
    } catch (cause) { notify(cause instanceof Error ? cause.message : 'The selected audio could not be imported.'); }
    finally { setImportMessage(''); importingRef.current = false; }
  }

  function dragIn(event: DragEvent) {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault(); dragLevels.current++; setDragging(true);
  }
  function dragOut() { if (--dragLevels.current <= 0) { dragLevels.current = 0; setDragging(false); } }
  function drop(event: DragEvent) {
    if (!dragLevels.current && !Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault(); dragLevels.current = 0; setDragging(false);
    void importFiles(droppedFiles(event.dataTransfer));
  }
  function pickFolder() {
    if (Capacitor.isNativePlatform()) void importFiles(nativeFolderFiles());
    else folder.current?.click();
  }
  const showMini = async () => {
    try {
      if (await openMiniPlayer(accent)) { close(); return; }
    } catch { /* the controls can still be shown inside the app */ }
    setInlineMini(true); close();
  };

  async function keepTrack(track: Track) {
    setOptionNotice('');
    try {
      void navigator.storage?.persist?.().catch(() => undefined);
      await cacheAudio(track);
      useUser.getState().keep(track);
      setOptionNotice('Saved for offline playback');
    } catch (cause) {
      setOptionNotice(cause instanceof Error ? cause.message : 'The track could not be saved.');
    }
  }
  function removeOption(track: Track) {
    if (view.id === 'playlist' && selectedPlaylist?.tracks.some(item => item.id === track.id)) return {
      title: 'Remove from playlist', action: () => { useUser.getState().removeFromPlaylist(selectedPlaylist.id, track.id); close(); notify('Removed from playlist'); },
    };
    if (view.id === 'offline' || view.id === 'local') return {
      title: view.id === 'offline' ? 'Remove offline copy' : 'Remove local file', action: () => {
        void removeAudio(track.id).then(() => {
          const state = useUser.getState();
          if (view.id === 'offline') state.unkeep(track.id); else state.removeLocal(track.id);
          close(); notify('Removed from library');
        }).catch(() => setOptionNotice('The stored audio could not be removed.'));
      },
    };
    return undefined;
  }

  const navButton = (item: { id: View['id']; name: string; icon: typeof Compass }) => <button key={item.id} type="button"
    className={'nav-item ' + (view.id === item.id ? 'current-nav' : '')} title={item.name}
    aria-current={view.id === item.id ? 'page' : undefined} onClick={() => item.id === 'search' ? openCatalog() : navigate({ id: item.id as Exclude<View['id'], 'mix' | 'playlist'> })}>
    <item.icon size={19}/><span>{item.name}</span></button>;

  return <MotionConfig reducedMotion="user"><div className="ui-scale-frame" style={{ '--ui-scale': uiScale / 100 } as CSSProperties}><div ref={root} className={'app-shell ' + (collapsed ? 'sidebar-small ' : '') + (crt && (theme.category === categories[4] || theme.category === categories[5]) ? 'crt' : '')}
    style={themeTokens(theme, cover)} data-theme={theme.id} data-scene={theme.scene} data-material={theme.material} data-player-expanded={expandedPlayer}
onDragEnter={dragIn} onDragLeave={dragOut} onDragOver={event => { if (dragLevels.current) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } }} onDrop={drop}>
    <div className="root-scene" aria-hidden="true"/>
    <aside className="sidebar" aria-label="Library navigation">
      <div className="sidebar-brand"><button className="brand" type="button" aria-label="Seraphon home" onClick={() => navigate({ id: 'discover' })}>
        <span className="brand-icon"><Mark/></span><span>Seraphon</span></button>
        <button className="icon-button collapse-sidebar" type="button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(value => !value)}>
          {collapsed ? <PanelLeftOpen size={16}/> : <PanelLeftClose size={16}/>}</button></div>
      <div className="side-scroll">
        <nav className="nav-section" aria-label="Browse">
          <div className="nav-section-title">BROWSE</div>
          {browseItems.map(navButton)}
          <button className="nav-item" type="button" title="Theme Studio" onClick={() => setDialog({ id: 'themes' })}><Palette size={19}/><span>Theme Studio</span></button>
        </nav>
        <nav className="nav-section library-nav" aria-label="Your library">
          <div className="nav-section-title">YOUR LIBRARY<button className="icon-button" type="button" title="Create playlist" aria-label="Create playlist" onClick={() => setDialog({ id: 'playlistName' })}><Plus size={17}/></button></div>
          {libraryItems.map(navButton)}
          {playlists.map(item => <button type="button" className={'nav-item ' + (selectedPlaylist?.id === item.id ? 'current-nav' : '')} key={item.id} title={item.name}
            aria-current={selectedPlaylist?.id === item.id ? 'page' : undefined} onClick={() => navigate({ id: 'playlist', playlistId: item.id })}><ListMusic size={19}/><span>{item.name}</span></button>)}
        </nav>
        <nav className="nav-section nav-tools" aria-label="Player tools">{navButton({ id: 'stats', icon: BarChart3, name: 'Seraphon Wrapped' })}</nav>
      </div>
      <div className="theme-footer"><button className="active-theme-button material-surface" type="button" title="Open Theme Studio" onClick={() => setDialog({ id: 'themes' })}>
        <span className="theme-footer-icon"><Sparkles size={16}/></span><span className="truncated"><small>ACTIVE THEME</small><strong>{theme.name}</strong></span><ChevronRight className="theme-chevron" size={15}/></button>
        <div className="auto-reason" title={why}><span/>{why}</div></div>
    </aside>
    <header className="topbar">
      <button className="brand mobile-brand" type="button" aria-label="Seraphon home" onClick={() => navigate({ id: 'discover' })}><span className="brand-icon"><Mark/></span><span>Seraphon</span></button>
      <SearchBar input={search} value={phrase} scope={searchScope} filterCount={activeFilters(searchScope, filters)}
        onChange={searchChanged} onSubmit={submitSearch} onFilters={() => setDialog({ id: 'filters' })}/>
      <div className="top-tools">
        <button className={'auto-toggle ' + (auto ? 'auto-on' : '')} type="button" aria-label={'Auto-Adapt ' + (auto ? 'on' : 'off')} aria-pressed={auto} title={why} onClick={toggleAuto}>
          <Sparkles size={16}/><span>Auto-Adapt</span><b>{auto ? 'ON' : 'OFF'}</b></button>
        <button className="icon-button profile-button" type="button" title="Profile" aria-label="Open profile"
          onClick={() => navigate({ id: 'profile' })}><ProfileAvatar profile={profile}/></button>
        <button className="icon-button settings-button" type="button" title="Settings" aria-label="Settings" onClick={() => setDialog({ id: 'settings' })}><Settings2 size={20}/></button>
      </div>
    </header>
    <main className="main-scroll" id="main-content" ref={main}>
      <div className="main-content">
        {playing && auto && <p className="mobile-auto-reason"><Sparkles size={13}/> <span>{theme.name} · {why}</span></p>}
        {view.id === 'discover' && <Discover onMix={mix => navigate({ id: 'mix', mix })} onMenu={openMenu} onCatalog={openCatalog} onArtist={openArtist}/>}
        {view.id === 'mix' && <MixDetail mix={view.mix} onBack={() => navigate({ id: 'discover' })} onMenu={openMenu} onArtist={openArtist}
          onSave={() => setDialog({ id: 'playlistName', preset: view.mix.title, tracks: view.mix.tracks })}/>}
        {(view.id === 'search' || view.id === 'radio') && <CatalogView phrase={phrase} scope={searchScope} filters={filters}
          onMenu={openMenu} onSearch={focusSearch} onArtist={openArtist} onLocal={() => navigate({ id: 'local' })}
          onSettings={() => setDialog({ id: 'settings' })} onCountryChange={country => changeFilters({ country })}/>}
        {view.id === 'stats' && <StatsView/>}
        {view.id === 'profile' && <ProfileView onMenu={openMenu} onArtist={openArtist} onStats={() => navigate({ id: 'stats' })}/>} 
        {(['liked','recent','offline','local','library','playlist'] as const).some(id => id === view.id) &&
          <Library section={view.id === 'playlist' ? 'library' : view.id as LibrarySection} playlistId={view.id === 'playlist' ? view.playlistId : undefined}
            onMenu={openMenu} onArtist={openArtist} onNavigate={id => navigate({ id })} onNew={() => setDialog({ id: 'playlistName' })}
            onEdit={() => setDialog({ id: 'playlistName', preset: selectedPlaylist?.name, rename: true })} onDelete={() => setDialog({ id: 'delete' })}
            onFiles={() => files.current?.click()} onFolder={pickFolder} onBrowse={() => navigate({ id: 'discover' })}
            onPlaylist={playlistId => navigate({ id: 'playlist', playlistId })} onStats={() => navigate({ id: 'stats' })} importing={importMessage}/>}
      </div>
    </main>
    <div id="seraphon-monitor" className="monitor-scroll">
      <Monitor view={panel} setView={setPanel} accent={accent} mode={visual} lyric={lyrics} artwork={playbackArtwork} onOpen={() => setDialog({ id: 'now' })}
        onVisual={() => setDialog({ id: 'visual' })} onMenu={openMenu}/>
    </div>
    <PlayerDock artwork={playbackArtwork} onOpen={openPlayer} onQueue={openQueue} onAudio={openAudio} onVisual={openVisualizer}/>
    <nav className="mobile-nav" aria-label="Mobile navigation">
      {browseItems.map(navButton)}
      <button className={'nav-item ' + (['library','liked','recent','offline','local','playlist'].includes(view.id) ? 'current-nav' : '')}
        onClick={() => navigate({ id: 'library' })}><LibraryBig size={19}/><span>Library</span></button>
      <button className="nav-item" onClick={() => setDialog({ id: 'themes' })}><Palette size={19}/><span>Themes</span></button>
      {navButton({ id: 'profile', icon: UserRound, name: 'Profile' })}
    </nav>
    <input ref={files} hidden type="file" multiple accept="audio/*,.mp3,.flac,.wav,.ogg,.opus,.m4a,.aac" aria-label="Choose audio files"
      onChange={event => { const selected = Array.from(event.target.files || []); event.target.value = ''; if (selected.length) void importFiles(selected); }}/>
    <input ref={folder} hidden type="file" multiple {...{ webkitdirectory: '' }} aria-label="Choose audio folder"
      onChange={event => { const selected = Array.from(event.target.files || []); event.target.value = ''; if (selected.length) void importFiles(selected); }}/>
    {dragging && <div className="drag-overlay"><div><Upload size={37}/><strong>Drop to import audio</strong></div></div>}
    {notice && <div className="toast" role="status">{notice}<button className="icon-button" type="button" aria-label="Dismiss notification" onClick={() => setNotice('')}><X size={16}/></button></div>}
    {inlineMini && <div className="inline-mini"><TrackArtwork track={current}/><div className="truncated"><strong>{current.title}</strong><small>{current.artist}</small></div>
      <button className="icon-button" aria-label={playing ? 'Pause mini-player' : 'Play mini-player'} onClick={player.toggle}>{playing ? <Pause size={18}/> : <Play size={18}/>}</button>
      <button className="icon-button" aria-label="Close mini-player" onClick={() => setInlineMini(false)}><X size={17}/></button></div>}
    {dialog?.id === 'themes' && <ThemeStudio active={theme} onClose={close}/>}
    {dialog?.id === 'audio' && <AudioStudio onClose={close}/>}
    {dialog?.id === 'settings' && <Settings onClose={close} why={why} weatherStatus={weatherStatus} onSaved={() => notify('Jamendo setting saved')}
      openSleep={() => setDialog({ id: 'sleep' })} mini={() => void showMini()}/>}
    {dialog?.id === 'filters' && <FilterDrawer scope={searchScope} filters={filters} onScope={changeScope} onChange={changeFilters} onClose={close}/>}
    {dialog?.id === 'sleep' && <SleepTimer onClose={dialog.fromPlayer ? () => setDialog({ id: 'now' }) : close} notify={notify}/>} 
    {dialog?.id === 'visual' && <VisualMode onClose={close} mode={visual} setMode={setOverride} accent={accent}/>}
    {dialog?.id === 'queue' && <Modal title="Up next" onClose={close} className="small-dialog"><QueuePane/></Modal>}
    {dialog?.id === 'now' && <NowSheet onClose={close} view={panel} setView={setPanel} lyric={lyrics} artwork={playbackArtwork}
      accent={accent} mode={visual} onSleep={() => setDialog({ id: 'sleep', fromPlayer: true })}
      onVisual={() => setDialog({ id: 'visual' })} onAudio={() => setDialog({ id: 'audio' })} onMenu={openMenu}/>} 
    {dialog?.id === 'details' && !isBlockedTrack(dialog.track, blockedCreators) && <TrackDetailDialog track={dialog.track} onClose={close}/>}
    {dialog?.id === 'options' && !isBlockedTrack(dialog.track, blockedCreators) && <TrackMenu track={dialog.track} onClose={close} notification={optionNotice}
      onDetails={() => setDialog({ id: 'details', track: dialog.track })}
      onBlock={name => {
        if (useUser.getState().blockCreator(name)) notify(name + ' blocked');
        close();
      }}
      onQueue={() => { player.enqueue(dialog.track); close(); notify('Added to queue'); }}
      onAdd={id => {
        if (id) { useUser.getState().addToPlaylist(id, [dialog.track]); close(); notify('Added to playlist'); }
        else setDialog({ id: 'playlistName', tracks: [dialog.track] });
      }}
      onCache={dialog.track.streams.some(stream => stream.downloadUrl) && !useUser.getState().offline.some(track => track.id === dialog.track.id) ? () => keepTrack(dialog.track) : undefined}
      onRemove={removeOption(dialog.track)}/>}
    {dialog?.id === 'playlistName' && <PlaylistName initial={dialog.preset} rename={dialog.rename} onClose={close} onSave={name => {
      const state = useUser.getState();
      if (dialog.rename && selectedPlaylist) { state.renamePlaylist(selectedPlaylist.id, name); notify('Playlist renamed'); }
      else {
        const id = state.newPlaylist(name);
        if (dialog.tracks?.length) state.addToPlaylist(id, dialog.tracks);
        navigate({ id: 'playlist', playlistId: id });
      }
      close();
    }}/>}
    {dialog?.id === 'delete' && selectedPlaylist && <Modal title="Delete playlist?" description={selectedPlaylist.name} onClose={close} className="small-dialog">
      <div className="view-actions"><button className="button primary" type="button" onClick={() => {
        useUser.getState().deletePlaylist(selectedPlaylist.id); navigate({ id: 'library' }); close(); notify('Playlist deleted');
      }}>Delete playlist</button><button className="button secondary" type="button" onClick={close}>Cancel</button></div>
    </Modal>}
  </div></div></MotionConfig>;
}
