import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { cachedRadioCountryCounts, fetchRadioCountryCounts, radioGenres } from '@/core/radio';
import { matchText } from '@/core/model';
import { allCountries, countries, countryByCode, normalizeCountryCode, type Country } from '@/data/countries';

type CountryOptions = { country: string; setCountry: (value: string) => void };
type RadioOptions = CountryOptions & { genre: string; setGenre: (value: string) => void };

const popular = ['US', 'GB', 'DE', 'FR'];

function localeCountry() {
  try { return normalizeCountryCode(new Intl.Locale(navigator.language).region); }
  catch { return undefined; }
}

export function RadioCountryPicker({ country, setCountry }: CountryOptions) {
  const id = useId();
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>();
  const [region, setRegion] = useState<string>();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const host = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const keyboard = useRef(false);

  useEffect(() => { setRegion(localeCountry()); }, []);
  useEffect(() => {
    let mounted = true;
    let refreshed = false;
    void cachedRadioCountryCounts().then(data => { if (mounted && data && !refreshed) setCounts(data); });
    void fetchRadioCountryCounts().then(data => {
      refreshed = true;
      if (mounted) setCounts(data);
    }).catch(() => undefined);
    return () => { mounted = false; };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (keyboard.current) input.current?.focus();
    const dismiss = (event: PointerEvent) => { if (!host.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  const selected = countryByCode.get(country) ?? allCountries;
  const needle = matchText(filter);
  const rows = useMemo(() => {
    if (needle) {
      const results = countries.filter(row => row.code.toLowerCase().startsWith(needle) || matchText(row.name).includes(needle));
      const exact = countryByCode.get(needle.toUpperCase());
      return exact ? [exact, ...results.filter(row => row.code !== exact.code)] : results;
    }
    const pinned = new Set(region ? [region, ...popular] : popular);
    return [...[...pinned].map(code => countryByCode.get(code)!), ...countries.filter(row => !pinned.has(row.code))];
  }, [needle, region]);

  function dismiss() {
    setOpen(false);
    toggle.current?.focus();
  }

  function choose(code: string) {
    setCountry(code);
    dismiss();
  }

  function option(row: Country) {
    const count = counts?.get(row.code);
    return <button type="button" key={row.code} className="country-option" aria-pressed={selected.code === row.code}
      title={row.code === allCountries.code ? row.name : row.name + ' (' + row.code + ')'} onClick={() => choose(row.code)}>
      <span aria-hidden="true" className="country-flag">{row.flag}</span>
      <span className="country-name">{row.name}</span>
      <span className="country-count" title={count === undefined ? 'Live station count unavailable' : count.toLocaleString() + ' stations'}>
        {count === undefined ? '—' : count.toLocaleString()}
      </span>
    </button>;
  }

  return <div className="country-picker" ref={host} onKeyDown={event => {
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); dismiss(); }
  }}>
    <button type="button" ref={toggle} className="button secondary" aria-expanded={open} aria-controls={open ? id : undefined}
      title={selected.name} onClick={event => {
        if (!open) { setFilter(''); keyboard.current = event.detail === 0; }
        setOpen(!open);
      }}>
      <span aria-hidden="true" className="country-flag">{selected.flag}</span>
      <span className="country-name">{selected.name}</span><ChevronDown size={14}/>
    </button>
    {open && <div className="country-popover" id={id}>
      <label className="inline-search"><Search size={15}/><input ref={input} aria-label="Find a country"
        placeholder="Find a country" value={filter} autoComplete="off" onKeyDown={event => {
          if (event.key === 'Enter' && needle && rows[0]) { event.preventDefault(); choose(rows[0].code); }
        }} onChange={event => { setFilter(event.target.value); list.current?.scrollTo({ top: 0 }); }}/></label>
      <div ref={list} className="country-list" role="group" aria-label="Radio countries">
        {option(allCountries)}
        {rows.map(option)}
        {!rows.length && <span className="country-empty">No matching countries</span>}
      </div>
    </div>}
  </div>;
}

export function RadioControls({ country, genre, setCountry, setGenre }: RadioOptions) {
  return <div className="radio-controls">
    <RadioCountryPicker country={country} setCountry={setCountry}/>
    <div className="filter-row" role="group" aria-label="Radio genres">
      {radioGenres.map(name => <button key={name} type="button" aria-pressed={genre === name} className={'chip ' + (genre === name ? 'selected' : '')}
        onClick={() => setGenre(genre === name ? '' : name)}>{name}</button>)}
    </div>
  </div>;
}
