'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, FolderOpen, Search, Settings2 } from 'lucide-react';
import { mergeTracks, searchCatalog, type SearchResult } from '@/core/catalog';
import { allowedArtist, albumSearch, albumTracks, artistAlbums, artistSearch, artistTopTracks, getLyricsMatches, highQuality, matchesArtist,
  trackHasLyrics, type Album, type Artist } from '@/core/directory';
import { isBlockedTrack } from '@/core/content-policy';
import { matchText, providerName, type Track } from '@/core/model';
import { readSearchCache, searchCacheKey, searchFailureTtl, searchTtl, writeSearchCache } from '@/core/search-cache';
import { readPersistent, savePersistent } from '@/core/persistent-cache';
import { useUser } from '@/core/state';
import { Empty } from './primitives';
import { TrackTable } from './track-table';
import { TrackArtwork } from './track-artwork';
import type { CatalogFilters, SearchScope } from './catalog-filters';
import { AlbumFavoriteButton } from './track-preferences';
import { RadioCountryPicker } from './radio-controls';
const empty: SearchResult = { tracks: [], unavailable: [], jamendoSetup: false };
type LyricsIndex = Awaited<ReturnType<typeof getLyricsMatches>>;
const viewCacheGrace = 24 * 60 * 60000;
type Progress = { key: string; data: SearchResult; searching: boolean; pages?: number };
type CatalogProps = { phrase: string; scope: SearchScope; filters: CatalogFilters; onMenu: (track: Track) => void;
  onSettings: () => void; onSearch: () => void; onArtist: (name: string) => void; onLocal: () => void;
  onCountryChange: (code: string) => void };

function groupAlbums(tracks: Track[], author?: string): Album[] {
  const catalog = new Map<string, Album>();
  for (const track of tracks) {
    if (!track.album || author && !matchesArtist(track, author)) continue;
    const key = searchCacheKey(track.album.toLowerCase(), track.artist.toLowerCase());
    if (!catalog.has(key)) catalog.set(key, { id: key, title: track.album, artist: track.artist, artwork: track.artwork, source: 'Library' });
  }
  return [...catalog.values()].slice(0, 12);
}

function mergeAlbums(albums: Album[], extra: Album[], blocked: readonly string[]) {
  const values = new Map<string, Album>();
  for (const row of [...albums, ...extra]) {
    if (isBlockedTrack({ artist: row.artist }, blocked)) continue;
    const key = searchCacheKey(matchText(row.title), matchText(row.artist));
    if (!values.has(key)) values.set(key, row);
  }
  return [...values.values()];
}

function AlbumGrid({ albums, onSelect }: { albums: Album[]; onSelect: (album: Album) => void }) {
  return <div className="catalog-albums">{albums.map(album => <article className="album-card" key={album.source + album.id}>
    <button type="button" className="catalog-album" onClick={() => onSelect(album)}>
      <TrackArtwork src={album.artwork} title={album.title} artist={album.artist} kind="album"/>
      <span className="truncated"><strong>{album.title}</strong><small>{album.artist}</small></span>
    </button>
    <AlbumFavoriteButton album={album}/>
  </article>)}</div>;
}

export function CatalogView({ phrase, scope, filters, onMenu, onSettings, onSearch, onArtist, onLocal, onCountryChange }: CatalogProps) {
  const jamendoId = useUser(state => state.jamendoId);
  const blocked = useUser(state => state.blockedCreators);
  const local = useUser(state => state.local);
  const { source: tab, country, genre, lyricsOnly, qualityOnly, fullOnly, sort } = filters;
  const [retry, setRetry] = useState(0);
  const [pageBusy, setPageBusy] = useState(false);
  const [progress, setProgress] = useState<Progress>();
  const [directory, setDirectory] = useState<{key: string; artists?: Artist[]; albums?: Album[]}>();
  const [artistId, setArtistId] = useState('');
  const [artistData, setArtistData] = useState<{ key: string; top?: Track[]; albums?: Album[] }>();
  const [album, setAlbum] = useState<Album>();
  const [albumData, setAlbumData] = useState<{ key: string; tracks: Track[] }>();
  const [words, setWords] = useState<{ phrase: string; hits: LyricsIndex }>();
  const lastInput = useRef('');
  const previousRetry = useRef(retry);
  const run = useRef<AbortController | null>(null);
  const query = phrase.trim().slice(0, 120);
  const isRadio = scope === 'radio';
  const isLocal = scope === 'local';
  const isAlbums = scope === 'albums';
  const isArtist = scope === 'artists';
  const filter = isRadio ? 'radio' : isAlbums ? 'all' : tab;
  const key = searchCacheKey('view', scope, filter, query.toLowerCase(), jamendoId, blocked, isRadio ? country : '', isRadio ? genre : '');
  const saved = readSearchCache<SearchResult>(key, true);
  const data = progress?.key === key ? progress.data : saved || empty;
  const loading = !isLocal && !(isAlbums || isArtist ? query === '' : false) && (progress?.key === key ? progress.searching : !saved);
  const pages = progress?.key === key ? progress.pages || 0 : 0;
  const directoryKey = searchCacheKey(scope, query);
  const artists = useMemo(() => directory?.key === directoryKey ? (directory.artists || []).filter(row => allowedArtist(row, blocked)) : [],
    [blocked, directory, directoryKey]);
  const activeArtist = artists.find(row => row.source + row.id === artistId) ||
    artists.find(row => row.aliases.some(name => matchText(name) === matchText(query))) || artists.find(row => matchesArtist({ artist: row.name, title: '', creatorNames: row.aliases }, query));
  const artistKey = activeArtist ? searchCacheKey(activeArtist.source, activeArtist.id) : '';
  const activeArtistName = activeArtist?.name || query;

  useEffect(() => {
    setArtistId(''); setAlbum(undefined);
  }, [scope, query]);

  useEffect(() => {
    run.current?.abort();
    const controller = new AbortController();
    run.current = controller;
    const signal = controller.signal;
    setPageBusy(false);
    const typed = lastInput.current !== query;
    lastInput.current = query;
    const retryUnavailable = previousRetry.current !== retry;
    previousRetry.current = retry;
    if (isLocal || (!query && (isArtist || isAlbums))) return () => controller.abort();
    let cached = readSearchCache<SearchResult>(key, true);
    const diskKey = 'search/' + key;
    let networkPublished = false;
    if (cached) setProgress({ key, data: cached, searching: false });
    else void readPersistent<SearchResult>(diskKey).then(entry => {
      if (!entry || networkPublished || signal.aborted) return;
      cached = entry.value;
      const now = Date.now();
      writeSearchCache(key, cached, entry.freshUntil - now, entry.expiresAt - entry.freshUntil);
      setProgress({ key, data: cached, searching: false });
    });
    const sources = { jamendoId, blockedCreators: blocked };
    const setRows = (rows: SearchResult, searching: boolean) => {
      if (signal.aborted) return;
      setProgress({ key, data: rows, searching });
    };
    const collect = () => {
      if (isArtist) void artistSearch(query, signal, found => {
        if (!signal.aborted) setDirectory({ key: directoryKey, artists: found });
      });
      if (isAlbums) void albumSearch(query, signal).then(found => {
        if (!signal.aborted) setDirectory({ key: directoryKey, albums: found });
      }).catch(() => undefined);
      void searchCatalog(query, filter, sources, 0, signal, {
        includeRadio: scope === 'all', radio: isRadio ? { countryCode: country, tag: genre } : undefined,
        retryUnavailable, refresh: Boolean(cached), onPartial: result => {
          if (cached) return;
          if (result.tracks.length) networkPublished = true;
          setRows(result, true);
        },
      }).then(result => {
        if (signal.aborted) return;
        networkPublished = true;
        if (cached && !result.tracks.length && result.unavailable.length) {
          setRows({ ...cached, unavailable: result.unavailable }, false);
          return;
        }
        setRows(result, false);
        const ttl = result.unavailable.length ? searchFailureTtl : searchTtl;
        const until = Date.now() + ttl;
        writeSearchCache(key, result, ttl, viewCacheGrace);
        if (result.tracks.length || !result.unavailable.length) void savePersistent(diskKey, result, until, until + viewCacheGrace);
      }).catch(() => setRows(cached ?? empty, false));
    };
    const timer = setTimeout(collect, query && typed && !cached ? 200 : 0);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [blocked, country, directoryKey, filter, genre, isAlbums, isArtist, isLocal, isRadio, jamendoId, key, query, retry, scope]);

  useEffect(() => {
    if (!query || isRadio || isAlbums) return;
    const controller = new AbortController();
    const task = setTimeout(() => {
      void getLyricsMatches(query, controller.signal).then(hits => {
        if (!controller.signal.aborted) setWords({ phrase: query, hits });
      }).catch(() => undefined);
    }, 300);
    return () => { controller.abort(); clearTimeout(task); };
  }, [isAlbums, isRadio, query]);

  useEffect(() => {
    if (!activeArtist || !isArtist) return;
    const controller = new AbortController();
    const signal = controller.signal;
    void Promise.allSettled([
      artistTopTracks(activeArtist, signal).then(top => {
        if (!signal.aborted) setArtistData(old => ({ ...(old?.key === artistKey ? old : {}), key: artistKey, top }));
      }),
      artistAlbums(activeArtist, signal).then(albums => {
        if (!signal.aborted) setArtistData(old => ({ ...(old?.key === artistKey ? old : {}), key: artistKey, albums }));
      }),
    ]);
    return () => controller.abort();
  }, [activeArtist, artistKey, isArtist]);

  useEffect(() => {
    if (!album || album.source === 'Library') return;
    const controller = new AbortController();
    const albumKey = searchCacheKey(album.source, album.id);
    void albumTracks(album, controller.signal)
      .then(tracks => { if (!controller.signal.aborted) setAlbumData({ key: albumKey, tracks }); })
      .catch(() => { if (!controller.signal.aborted) setAlbumData({ key: albumKey, tracks: [] }); });
    return () => controller.abort();
  }, [album]);

  async function more() {
    const signal = run.current?.signal;
    setPageBusy(true);
    try {
      const result = await searchCatalog(query, filter, { jamendoId, blockedCreators: blocked }, pages + 1, signal, {
        includeRadio: scope === 'all', radio: isRadio ? { countryCode: country, tag: genre } : undefined,
      });
      if (signal?.aborted) return;
      const tracks = mergeTracks([...data.tracks, ...result.tracks], blocked);
      setProgress({ key, data: { ...result, tracks }, searching: false, pages: tracks.length === data.tracks.length ? 100 : pages + 1 });
    } finally { if (!signal?.aborted) setPageBusy(false); }
  }

  const artistTop = isArtist && tab === 'all' && artistData?.key === artistKey ? artistData.top : undefined;
  const sourceTracks = useMemo(() => {
    const queryKey = matchText(query);
    const foundLocal = isLocal || scope === 'all' && query && filter === 'all' ? local.filter(track =>
      !isBlockedTrack(track, blocked) && (!queryKey || matchText([track.title, track.artist, track.album].join(' ')).includes(queryKey))) : [];
    if (isLocal) return foundLocal;
    const matches = data.tracks.filter(track => !isArtist || matchesArtist(track, activeArtistName));
    return mergeTracks([...matches, ...(artistTop || []), ...foundLocal], blocked);
  }, [activeArtistName, artistTop, blocked, data.tracks, filter, isArtist, isLocal, local, query, scope]);

  const index = words?.phrase === query ? words.hits : [];
  const visible = sourceTracks.filter(track => (!lyricsOnly || isRadio || trackHasLyrics(track, index)) &&
    (!qualityOnly || highQuality(track)) && (!fullOnly || track.streams.some(stream => !stream.preview)));
  if (sort === 'duration') visible.sort((a,b) => (b.duration || 0) - (a.duration || 0));
  if (sort === 'source') visible.sort((a,b) => providerName[a.streams[0].provider].localeCompare(providerName[b.streams[0].provider]));
  const albums = mergeAlbums(isArtist && artistData?.key === artistKey ? artistData.albums || [] :
    directory?.key === directoryKey ? directory.albums || [] : [], groupAlbums(isArtist ? sourceTracks : data.tracks, isArtist ? activeArtistName : undefined), blocked);
  const activeAlbumKey = album ? searchCacheKey(album.source, album.id) : '';
  const activeAlbumTracks = album ? mergeTracks([
    ...sourceTracks.filter(track => matchText(track.album) === matchText(album.title) && matchText(track.artist) === matchText(album.artist)),
    ...(albumData?.key === activeAlbumKey ? albumData.tracks : []),
  ], blocked) : [];

  return <section className="page-enter catalog-page">
    <div className="page-heading"><div><h1>{isRadio ? 'Live radio' : isArtist ? 'Artists' : isAlbums ? 'Albums' : isLocal ? 'Local files' : query ? 'Search' : 'Browse catalog'}</h1>
      {query && <p>Results for “{query}”</p>}</div>
      <button className="button secondary" type="button" onClick={isLocal ? onLocal : onSearch}>{isLocal ? <FolderOpen size={16}/> : <Search size={16}/>}
        {isLocal ? 'Manage files' : 'Search'}</button></div>
    {isRadio && <div className="radio-controls"><RadioCountryPicker country={country} setCountry={onCountryChange}/></div>}
    {data.unavailable.length > 0 && !isLocal && <div className="provider-notice" role="status"><span>Unavailable right now · {data.unavailable.join(', ')}</span>
      <button type="button" className="text-button" onClick={() => setRetry(value => value + 1)}>Retry</button></div>}
    {album ? <>
      <button type="button" className="text-button back-button" onClick={() => setAlbum(undefined)}><ArrowLeft size={15}/> Back to results</button>
      <div className="catalog-artist"><TrackArtwork src={album.artwork} title={album.title} artist={album.artist} kind="album" eager/>
        <div><h2>{album.title}</h2><button className="text-button" type="button" onClick={() => { setAlbum(undefined); onArtist(album.artist); }}>{album.artist}</button>
          {album.sourceUrl && <a className="text-button" href={album.sourceUrl} target="_blank" rel="noreferrer">View album <ArrowUpRight size={14}/></a>}</div>
        <AlbumFavoriteButton album={{ ...album, tracks: activeAlbumTracks }}/></div>
      {activeAlbumTracks.length ? <TrackTable tracks={activeAlbumTracks} onMenu={onMenu} onArtist={onArtist} catalog/> :
        <p className="search-status">{album.source !== 'Library' && albumData?.key !== activeAlbumKey ? 'Loading album tracks…' : 'No playable album tracks found.'}</p>}
    </> : <>
      {isArtist && query && (activeArtist || sourceTracks.length > 0) && <>
        <div className="catalog-artist"><TrackArtwork src={activeArtist?.artwork} title={activeArtistName} kind="artist" eager/>
          <div><h2>{activeArtistName}</h2>{activeArtist && <span className="eyebrow">{activeArtist.source}</span>}</div>
        </div>
        {artists.length > 1 && <div className="filter-row" role="group" aria-label="Matching artists">
          {artists.slice(0, 8).map(row => <button key={row.source + row.id} type="button" className="chip"
            aria-pressed={activeArtist?.id === row.id && activeArtist.source === row.source} onClick={() => setArtistId(row.source + row.id)}>{row.name} · {row.source}</button>)}
        </div>}
      </>}
      {(isAlbums || isArtist) && albums.length > 0 && <section className="catalog-album-section">
        {isArtist && <h2>Albums</h2>}<AlbumGrid albums={albums} onSelect={setAlbum}/></section>}
      {isArtist && visible.length > 0 && <h2 className="catalog-section-title">Top tracks and matches</h2>}
      {!isAlbums && visible.length > 0 && <TrackTable tracks={visible} onMenu={onMenu} onArtist={onArtist} catalog
        pageKey={searchCacheKey(key, sort, lyricsOnly, qualityOnly, fullOnly)}
        onMore={!isLocal && !loading && data.tracks.length >= 10 && pages < 100 ? more : undefined}
        loadingMore={pageBusy}/>}
      {loading && ((isAlbums ? albums.length : visible.length) ? <p className="search-status" role="status">Searching more sources…</p> :
        <div className="skeleton-list" role="status" aria-label="Loading tracks">{Array.from({ length: 6 }, (_, i) => <div key={i}/>)}</div>)}
      {!loading && data.jamendoSetup && !isLocal && <Empty title="Connect Jamendo" text="Enter a Jamendo client ID to search and stream its catalog."
        action={<button type="button" className="button primary" onClick={onSettings}><Settings2 size={16}/> Source settings</button>}/>}
      {!loading && !data.jamendoSetup && (isAlbums ? !albums.length : !visible.length) && <Empty
        title={!query && (isArtist || isAlbums) ? 'Start with a search' : 'No matching results'}
        text={isRadio ? 'Try another country, genre or station name.' : isLocal ? 'Imported audio appears here. Try another search or choose files.' :
          isArtist ? 'Enter an artist name, uploader or handle.' : isAlbums ? 'Search for an album name or artist.' : 'Try another query or adjust the filters.'}/>}

    </>}
  </section>;
}
