import { mergeTracks, searchCatalog, type CatalogFilter, type CatalogSources } from './catalog';
import { matchText, type Track } from './model';
import { originals } from './originals';

export async function relatedTracks(track: Track, sources: CatalogSources, signal: AbortSignal) {
  const style = track.genre || track.mood || track.tags?.[0];
  const author = matchText(track.artist) === 'unknown artist' ? '' : track.artist;
  const provider = track.streams[0]?.provider;
  const source: CatalogFilter = provider === 'audius' || provider === 'jamendo' || provider === 'archive' ? provider : 'all';
  const preferred = track.original ? originals : [];
  const queries: (readonly [string, CatalogFilter])[] = preferred.length ? [] : [
    [author || style || track.title, source],
    ...(style && matchText(style) !== matchText(author) ? [[style, 'audius'] as const] : []),
  ];
  const rows: Track[] = [...preferred];
  const budget = AbortSignal.any([signal, AbortSignal.timeout(9000)]);
  await Promise.allSettled(queries.map(async ([query, filter]) => {
    const result = await searchCatalog(query, filter, sources, 0, budget, {
      onPartial: partial => { rows.push(...partial.tracks); },
    });
    rows.push(...result.tracks);
  }));
  signal.throwIfAborted();
  const score = (other: Track) =>
    (author && matchText(other.artist) === matchText(author) ? 6 : 0) +
    (track.genre && matchText(other.genre) === matchText(track.genre) ? 3 : 0) +
    (track.mood && matchText(other.mood) === matchText(track.mood) ? 2 : 0);
  return mergeTracks(rows, sources.blockedCreators)
    .filter(other => other.id !== track.id && !other.live && other.streams.some(stream => !stream.preview))
    .sort((a,b) => score(b) - score(a)).slice(0, 20);
}
