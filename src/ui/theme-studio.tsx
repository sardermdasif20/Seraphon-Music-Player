import { memo, useMemo, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Check, Download, LibraryBig, Palette, Search, Shuffle, Upload } from 'lucide-react';
import { categories, fonts, materials, scenes, styles, themeTokens, parseTheme, themes, type Theme } from '@/core/themes';
import { useUser } from '@/core/state';
import { Empty, Modal, Range } from './primitives';

const nativeExport = registerPlugin<{ save(options: { name: string; json: string }): Promise<{ saved: boolean }> }>('ThemeExport');

function Preview({ theme }: { theme: Theme }) {
  return <div className="theme-preview material-surface" style={themeTokens(theme)} data-scene={theme.scene} data-material={theme.material} data-visual={styles.indexOf(theme.visualizer)}>
    <div className="preview-scene" aria-hidden="true"/>
    <span>Aa</span>
    <div className="preview-bands" aria-hidden="true">{[33,62,41,81,55,100,69,34,48,22].map((h, index) => <i key={index} style={{ height: h + '%' }}/>)}</div>
    <div className="theme-swatches" aria-hidden="true"><i style={{ background: theme.background }}/><i style={{ background: theme.surface }}/><i style={{ background: theme.accent }}/></div>
  </div>;
}

const pageSize = 30;

const ThemeCard = memo(function ThemeCard({ theme, active, select }: { theme: Theme; active: boolean; select: (id: string) => void }) {
  return <button className={'theme-card ' + (active ? 'active-theme' : '')} type="button" onClick={() => select(theme.id)} aria-pressed={active}>
    <Preview theme={theme}/>
    <span className="theme-card-label"><span><strong>{theme.name}</strong><small>{theme.category}</small></span>{active && <Check size={19}/>}</span>
  </button>;
});

export function ThemeStudio({ active, onClose }: { active: Theme; onClose: () => void }) {
  const [feedback, notify] = useState('');
  const custom = useUser(state => state.custom);
  const selectTheme = useUser(state => state.preferTheme);
  const addTheme = useUser(state => state.addTheme);
  const [tab, setTab] = useState<'gallery' | 'create'>('gallery');
  const [category, setCategory] = useState('All categories');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Theme>({ ...active, name: active.category === 'Custom' ? active.name : 'My Seraphon theme' });
  const upload = useRef<HTMLInputElement>(null);
  const [limit, setLimit] = useState(pageSize);
  const all = useMemo(() => [...custom, ...themes], [custom]);
  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return all.filter(theme => (category === 'All categories' || theme.category === category) &&
      (theme.name + ' ' + theme.category).toLowerCase().includes(needle));
  }, [all, category, search]);
  const change = <K extends keyof Theme>(field: K, value: Theme[K]) => setDraft(item => ({ ...item, [field]: value }));
  const randomize = () => {
    const eligible = (visible.length ? visible : all).filter(theme => theme.id !== active.id);
    if (!eligible.length) { notify('Choose a broader filter to shuffle themes.'); return; }
    selectTheme(eligible[Math.floor(Math.random() * eligible.length)].id);
  };
  function save() {
    try {
      const theme = parseTheme(draft);
      addTheme(theme);
      setCategory('Custom');
      setSearch('');
      setTab('gallery');
      notify(theme.name + ' applied');
    } catch (error) { notify((error as Error).message); }
  }
  async function exportJson() {
    try {
      const item = parseTheme(draft);
      const json = JSON.stringify(item, null, 2) + '\n';
      const stem = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'seraphon-theme';
      const name = stem + '.seraphon.json';
      if (Capacitor.isNativePlatform()) {
        const result = await nativeExport.save({ name, json });
        if (result.saved) notify('Theme JSON saved');
        return;
      }
      const blob = new Blob([json], { type: 'application/json' });
      const href = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = href;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(href), 2000);
      notify('Theme JSON exported');
    } catch (error) { notify((error as Error).message); }
  }
  async function importJson(file?: File) {
    if (!file) return;
    try {
      if (file.size > 24000) throw new Error('Theme JSON must be smaller than 24 KB.');
      const theme = parseTheme(JSON.parse(await file.text()));
      setDraft(theme);
      setTab('create');
      notify('Theme loaded into the creator');
    } catch (error) { notify(error instanceof SyntaxError ? 'This file contains invalid JSON.' : (error as Error).message); }
    finally { if (upload.current) upload.current.value = ''; }
  }

  return <Modal className="theme-dialog" title="Theme Studio" description={themes.length + ' presets across eight aesthetics'} onClose={onClose}
    headerAction={<button className="button secondary shuffle-themes" onClick={randomize}><Shuffle size={16}/> Shuffle</button>}>
    <div className="studio-toolbar"><div className="segmented" role="group" aria-label="Theme Studio view">
      <button className={tab === 'gallery' ? 'selected' : ''} type="button" aria-pressed={tab === 'gallery'} onClick={() => setTab('gallery')}><LibraryBig size={16}/> Gallery</button>
      <button className={tab === 'create' ? 'selected' : ''} type="button" aria-pressed={tab === 'create'} onClick={() => setTab('create')}><Palette size={16}/> Creator</button>
    </div>
    <button className="text-button" type="button" onClick={() => upload.current?.click()}><Upload size={15}/> Import JSON</button>
    <input type="file" ref={upload} accept="application/json,.json" hidden aria-label="Import theme JSON" onChange={event => void importJson(event.target.files?.[0])}/></div>
    {feedback && <p className="studio-feedback" role="status">{feedback}</p>}
    {tab === 'gallery' ? <>
      <div className="theme-filters">
        <label className="inline-search"><Search size={17}/><input value={search} onChange={event => { setSearch(event.target.value); setLimit(pageSize); }} aria-label="Find a theme" placeholder="Find a theme"/></label>
        <select value={category} onChange={event => { setCategory(event.target.value); setLimit(pageSize); }} aria-label="Theme category">
          {['All categories', ...categories, 'Custom'].map(name => <option key={name}>{name}</option>)}
        </select>
        <span className="muted theme-count">{visible.length} themes</span>
      </div>
      {visible.length ? <>
        <div className="theme-grid">{visible.slice(0, limit).map(theme => <ThemeCard key={theme.id} theme={theme}
          active={theme.id === active.id} select={selectTheme}/>)}</div>
        {visible.length > limit && <div className="load-more"><button className="button secondary" type="button"
          onClick={() => setLimit(count => count + pageSize)}>Load more themes</button></div>}
      </> : <Empty title="No matching themes" text="Change the search or choose another category."/>}
    </> : <div className="theme-creator">
      <div className="creator-controls">
        <label>Theme name<input value={draft.name} maxLength={64} onChange={event => change('name', event.target.value)}/></label>
        <div className="color-inputs">
          {([['background','Background'],['surface','Surface'],['accent','Accent'],['tint','Tint']] as const).map(([field,label]) =>
            <label key={field}>{label}<input type="color" value={draft[field]} onChange={event => change(field,event.target.value)}/><small>{draft[field]}</small></label>)}
        </div>
        <div className="creator-selects">
          <label>Display font<select value={draft.display} onChange={event => change('display', event.target.value as Theme['display'])}>{fonts.map(name => <option key={name}>{name}</option>)}</select></label>
          <label>Body font<select value={draft.body} onChange={event => change('body', event.target.value as Theme['body'])}>{fonts.map(name => <option key={name}>{name}</option>)}</select></label>
          <label>Surface material<select value={draft.material} onChange={event => change('material', event.target.value as Theme['material'])}>{materials.map(name => <option key={name}>{name}</option>)}</select></label>
          <label>Background layer<select value={draft.scene} onChange={event => change('scene', event.target.value as Theme['scene'])}>{scenes.map(name => <option key={name}>{name}</option>)}</select></label>
          <label>Visualizer<select value={draft.visualizer} onChange={event => change('visualizer', event.target.value as Theme['visualizer'])}>{styles.map(name => <option key={name}>{name}</option>)}</select></label>
          <label>Border<select value={draft.border} onChange={event => change('border', event.target.value as Theme['border'])}>{['solid','dashed','double'].map(name => <option key={name}>{name}</option>)}</select></label>
        </div>
        <label>Corner radius <span className="muted">{draft.radius}px</span><Range label="Corner radius" min={0} max={32} step={1} value={draft.radius} onChange={value => change('radius', value)}/></label>
        <label>Shadow depth <span className="muted">{draft.depth}px</span><Range label="Shadow depth" min={0} max={32} step={1} value={draft.depth} onChange={value => change('depth', value)}/></label>
      </div>
      <div className="creator-preview">
        <h3>Live preview</h3>
        <Preview theme={draft}/>
        <div className="creator-sample material-surface" style={themeTokens(draft)} data-material={draft.material}><b>{draft.name || 'Untitled'}</b><p>{draft.display} · {draft.visualizer}</p></div>
        <button className="button primary" type="button" onClick={save}><Check size={16}/> Save and apply</button>
        <button className="button secondary" type="button" onClick={() => void exportJson()}><Download size={16}/> Export JSON</button>
      </div>
    </div>}
  </Modal>;
}
