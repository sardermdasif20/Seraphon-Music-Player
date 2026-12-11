import type { CatalogFilter } from '@/core/catalog';
import { allCountries, normalizeCountryCode } from '@/data/countries';
import { Modal } from './primitives';
import { RadioControls } from './radio-controls';

const scopes = [
  ['all','All'], ['songs','Songs'], ['artists','By Artist / Author'], ['albums','Albums'], ['radio','Live Radio'], ['local','Local Files'],
] as const;
const providers: [CatalogFilter, string][] = [
  ['all','All sources'], ['audius','Audius'], ['jamendo','Jamendo'], ['archive','Internet Archive'],
];

export type SearchScope = typeof scopes[number][0];
export type CatalogFilters = {
  source: CatalogFilter; country: string; genre: string; lyricsOnly: boolean; qualityOnly: boolean; fullOnly: boolean;
  sort: 'relevance' | 'duration' | 'source';
};
export const defaultFilters: CatalogFilters = {
  source: 'all', country: allCountries.code, genre: '', lyricsOnly: false, qualityOnly: false, fullOnly: false, sort: 'relevance',
};

export function activeFilters(scope: SearchScope, filters: CatalogFilters) {
  const { source, country, genre, lyricsOnly, fullOnly, qualityOnly, sort } = filters;
  if (scope === 'albums') return 1;
  const radio = scope === 'radio';
  return Number(scope !== 'all') + Number(radio && !!normalizeCountryCode(country)) + Number(radio && !!genre) +
    Number(!radio && scope !== 'local' && source !== 'all') + Number(!radio && lyricsOnly) +
    Number(!radio && fullOnly) + Number(qualityOnly) + Number(sort !== 'relevance');
}

export function FilterDrawer({ scope, filters, onScope, onChange, onClose }: {
  scope: SearchScope; filters: CatalogFilters; onScope: (scope: SearchScope) => void;
  onChange: (patch: Partial<CatalogFilters>) => void; onClose: () => void;
}) {
  const { source, country, genre, lyricsOnly, fullOnly, qualityOnly, sort } = filters;
  return <Modal title="Search filters" onClose={onClose} className="search-filter-sheet">
    <section className="filter-section">
      <h3>Search scope</h3>
      <div className="filter-row" role="group" aria-label="Search scope">{scopes.map(([id,label]) =>
        <button type="button" key={id} className={'chip ' + (scope === id ? 'selected' : '')} aria-pressed={scope === id}
          onClick={() => onScope(id)}>{label}</button>)}</div>
    </section>
    {scope === 'radio' ? <section className="filter-section"><h3>Radio country and genre</h3>
      <RadioControls country={country} genre={genre} setCountry={value => onChange({ country: value })} setGenre={value => onChange({ genre: value })}/>
    </section> : scope !== 'local' && scope !== 'albums' && <section className="filter-section">
      <h3>Sources</h3>
      <div className="filter-row" role="group" aria-label="Catalog sources">{providers.map(([id,label]) =>
        <button type="button" key={id} className={'chip ' + (source === id ? 'selected' : '')} aria-pressed={source === id}
          onClick={() => onChange({ source: id })}>{label}</button>)}</div>
    </section>}
    {scope !== 'albums' && <section className="filter-section"><h3>Refine results</h3>
      <div className="filter-row" role="group" aria-label="Refine results">
        {scope !== 'radio' && <button type="button" className={'chip ' + (lyricsOnly ? 'selected' : '')} aria-pressed={lyricsOnly}
          onClick={() => onChange({ lyricsOnly: !lyricsOnly })}>Has Lyrics</button>}
        <button type="button" className={'chip ' + (qualityOnly ? 'selected' : '')} aria-pressed={qualityOnly}
          onClick={() => onChange({ qualityOnly: !qualityOnly })}>High Quality</button>
        {scope !== 'radio' && <button type="button" className={'chip ' + (fullOnly ? 'selected' : '')} aria-pressed={fullOnly}
          onClick={() => onChange({ fullOnly: !fullOnly })}>Full Tracks Only</button>}
      </div>
      <label className="filter-sort">Sort by <select aria-label="Sort results" value={sort} onChange={event => onChange({ sort: event.target.value as CatalogFilters['sort'] })}>
        <option value="relevance">Relevance</option><option value="duration">Duration</option><option value="source">Source</option>
      </select></label>
    </section>}
    <div className="filter-footer"><button type="button" className="text-button" onClick={() => { onChange(defaultFilters); onScope('all'); }}>Reset filters</button>
      <button type="button" className="button primary" onClick={onClose}>Done</button></div>
  </Modal>;
}
