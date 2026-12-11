import { useEffect, useRef, useState, type RefObject, type KeyboardEvent } from 'react';
import { ArrowUpLeft, History, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { liveSuggestions } from '@/core/suggestions';
import { topGenres } from '@/core/profile';
import { isBlockedTrack } from '@/core/content-policy';
import { matchText } from '@/core/model';
import { useUser } from '@/core/state';
import type { SearchScope } from './catalog-filters';

type Suggestion = { label: string; query: string; type: 'For you' | 'Recent searches' | 'Suggestions' };

export function SearchBar({ input, value, scope, filterCount, onChange, onSubmit, onFilters }: {
  input: RefObject<HTMLInputElement | null>; value: string; scope: SearchScope; filterCount: number;
  onChange: (value: string) => void; onSubmit: (value: string) => void; onFilters: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const [selection, setSelection] = useState(-1);
  const [live, setLive] = useState<{ query: string; values: string[] }>();
  const popup = useRef<HTMLDivElement>(null);
  const recent = useUser(state => state.recent);
  const liked = useUser(state => state.liked);
  const loved = useUser(state => state.loved);
  const history = useUser(state => state.searchHistory);
  const stats = useUser(state => state.stats);
  const blocked = useUser(state => state.blockedCreators);
  const text = value.trim();

  useEffect(() => {
    if (!focused || text.length < 2 || scope === 'radio' || scope === 'local') return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void liveSuggestions(text, blocked, controller.signal).then(values => {
        if (!controller.signal.aborted) setLive({ query: text, values });
      }).catch(() => undefined);
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [blocked, focused, scope, text]);

  useEffect(() => {
    if (focused && selection >= 0) popup.current?.querySelectorAll('.suggestion-row')[selection]?.scrollIntoView({ block: 'nearest' });
  }, [focused, selection]);

  const visible = (items: typeof recent) => items.filter(track => !isBlockedTrack(track, blocked));
  const previous = visible(recent).find(track => !track.live && matchText(track.artist) !== 'unknown artist');
  const [genre] = topGenres(stats.genres, visible(liked), visible(loved));
  const mood = visible(loved).find(track => track.mood)?.mood || previous?.mood;
  const late = new Date().getHours() >= 21 || new Date().getHours() < 5;
  const taste: Suggestion[] = [
    ...(previous ? [{ label: 'Similar to ' + previous.artist, query: previous.artist, type: 'For you' } as const] : []),
    { label: late ? 'Late night ' + (genre || 'ambient music') : (genre || 'Ambient') + ' for focus',
      query: (genre || 'ambient') + (late ? ' chill music' : ' focus music'), type: 'For you' },
    { label: mood ? mood + ' tracks' : 'Discover upbeat electronic', query: mood ? mood + ' music' : 'upbeat electronic', type: 'For you' },
  ];
  const byHistory: Suggestion[] = history.filter(query => !text || matchText(query).includes(matchText(text))).slice(0, 4)
    .map(query => ({ label: query, query, type: 'Recent searches' }));
  const byLive: Suggestion[] = (live?.query === text ? live.values : []).map(query => ({ label: query, query, type: 'Suggestions' }));
  const seen = new Set<string>();
  const items = (text ? [...byHistory, ...byLive] : [...(scope === 'radio' || scope === 'local' ? [] : taste), ...byHistory]).filter(item => {
    const key = matchText(item.query);
    if (!key || seen.has(key) || isBlockedTrack({ artist: item.query }, blocked)) return false;
    seen.add(key);
    return true;
  });
  const open = focused && items.length > 0;
  const choose = (phrase: string) => {
    onSubmit(phrase);
    setFocused(false);
    setSelection(-1);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && focused) { event.preventDefault(); setFocused(false); setSelection(-1); return; }
    if (!open || !['ArrowDown','ArrowUp','Enter'].includes(event.key)) return;
    if (event.key === 'Enter') {
      if (items[selection]) { event.preventDefault(); choose(items[selection].query); }
      return;
    }
    event.preventDefault();
    setSelection(index => event.key === 'ArrowDown' ? (index + 1) % items.length : (index <= 0 ? items.length - 1 : index - 1));
  }
  const placeholder = scope === 'radio' ? 'Search radio stations' : scope === 'artists' ? 'Search artists and authors'
    : scope === 'albums' ? 'Search albums' : scope === 'local' ? 'Search local files' : 'Search tracks, artists, radio';
  return <div className="search-area">
    <div className="search-control" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) { setFocused(false); setSelection(-1); }
    }}>
      <form className="top-search" role="search" onSubmit={event => { event.preventDefault(); choose(value); }}>
        <Search size={18}/><input ref={input} type="search" value={value} aria-label="Search tracks, artists and radio"
          aria-expanded={open} aria-controls={open ? 'search-suggestions' : undefined}
          onFocus={() => setFocused(true)} onClick={() => setFocused(true)} onKeyDown={keyboard}
          onChange={event => { onChange(event.target.value); setSelection(-1); setFocused(true); }}
          placeholder={placeholder} maxLength={120} autoComplete="off"/>
        {value ? <button className="icon-button" type="button" aria-label="Clear search" onClick={() => {
          onChange(''); setSelection(-1); input.current?.focus();
        }}><X size={16}/></button> : <kbd>/</kbd>}
      </form>
      {open && <div id="search-suggestions" className="suggestions-popover" ref={popup} role="region" aria-label="Search suggestions">
        {items.map((item, index) => {
          const Icon = item.type === 'For you' ? Sparkles : item.type === 'Recent searches' ? History : Search;
          return <div key={item.type + item.query}>
            {item.type !== items[index - 1]?.type && <h3>{item.type}</h3>}
            <div className={'suggestion-row ' + (selection === index ? 'suggestion-current' : '')}>
              <button type="button" className="suggestion-choice" title={item.label} onClick={() => choose(item.query)}>
                <Icon size={15}/><span>{item.label}</span>
              </button>
              <button className="icon-button" type="button" aria-label={'Fill search with ' + item.query} onClick={() => {
                onChange(item.query); setSelection(-1); input.current?.focus();
              }}><ArrowUpLeft size={16}/></button>
            </div>
          </div>;
        })}
      </div>}
    </div>
    <button className="icon-button filter-trigger" type="button" aria-label={'Search filters' + (filterCount ? ' (' + filterCount + ' active)' : '')}
      title="Search filters" aria-haspopup="dialog" onClick={() => { setFocused(false); onFilters(); }}>
      <SlidersHorizontal size={19}/>{filterCount > 0 && <b aria-hidden="true">{filterCount}</b>}
    </button>
  </div>;
}
