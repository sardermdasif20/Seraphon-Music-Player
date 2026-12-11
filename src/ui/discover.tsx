import { ArrowLeft, ArrowRight, AudioLines, ChevronRight, Play } from 'lucide-react';
import { afterglow, mixes, originals, type Mix } from '@/core/originals';
import type { Track } from '@/core/model';
import { player } from '@/core/player';
import { TrackArtwork } from './track-artwork';
import { TrackTable } from './track-table';

type Menu = (track: Track) => void;

export function Discover({ onMix, onMenu, onCatalog, onArtist }: { onMix: (mix: Mix) => void; onMenu: Menu; onCatalog: () => void; onArtist: (name: string) => void }) {
  return <div className="discover page-enter">
    <div className="page-heading discover-heading"><h1>Discover</h1><button type="button" className="text-button" onClick={onCatalog}>Browse catalog <ArrowRight size={15}/></button></div>
    <section className="hero" aria-label="Afterglow featured mix">
      <img src={afterglow.artwork} alt="" className="hero-image" referrerPolicy="no-referrer" fetchPriority="high" draggable={false}/>
      <div className="hero-copy">
        <div className="hero-label"><AudioLines size={15}/> FEATURED MIX</div>
        <h2>Afterglow</h2>
        <p>{afterglow.summary}</p>
        <div className="hero-actions">
          <button className="button hero-play" onClick={() => player.play(afterglow.tracks)}><Play size={16} fill="currentColor"/> Play mix</button>
          <button className="button hero-link" onClick={() => onMix(afterglow)}>View mix <ArrowRight size={16}/></button>
        </div>
      </div>
      <div className="hero-credit" aria-hidden="true"><span/> SERAPHON ORIGINALS</div>
    </section>
    <section className="moods-section" aria-labelledby="mood-heading">
      <div className="section-heading"><h2 id="mood-heading">Made for your mood</h2></div>
      <div className="mood-grid">
        {mixes.map(mix => <button type="button" className="mood-card" key={mix.id} onClick={() => onMix(mix)}>
          <TrackArtwork src={mix.artwork} title={mix.title} eager />
          <div className="mood-card-caption"><div><strong>{mix.title}</strong><small>{mix.summary}</small></div><ChevronRight size={18}/></div>
        </button>)}
      </div>
    </section>
    <section className="originals-section" aria-labelledby="tracks-heading">
      <div className="section-heading"><div><h2 id="tracks-heading">Seraphon Originals</h2><p>Instrumentals included with the player</p></div>
        <button className="text-button" type="button" onClick={() => onMix(afterglow)}>View all <ArrowRight size={15}/></button></div>
      <TrackTable tracks={originals} onMenu={onMenu} onArtist={onArtist}/>
    </section>
  </div>;
}

export function MixDetail({ mix, onBack, onMenu, onSave, onArtist }: { mix: Mix; onBack: () => void; onMenu: Menu; onSave: () => void; onArtist: (name: string) => void }) {
  return <div className="page-enter mix-detail">
    <button className="text-button back-button" type="button" onClick={onBack}><ArrowLeft size={16}/> Discover</button>
    <div className="mix-banner"><TrackArtwork src={mix.artwork} title={mix.title} eager/><div><span className="eyebrow">SERAPHON MIX</span><h1>{mix.title}</h1><p>{mix.summary}</p>
      <span className="muted">{mix.tracks.length} tracks · Seraphon Originals</span></div></div>
    <div className="view-actions"><button className="button primary" onClick={() => player.play(mix.tracks)}><Play size={16} fill="currentColor"/> Play mix</button>
      <button className="button secondary" type="button" onClick={onSave}>Save as playlist</button></div>
    <TrackTable tracks={mix.tracks} onMenu={onMenu} onArtist={onArtist}/>
  </div>;
}
