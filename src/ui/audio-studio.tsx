import { useState } from 'react';
import { AudioLines, AudioWaveform, Music2, SlidersHorizontal } from 'lucide-react';
import { player } from '@/core/player';
import { ambiences, defaultAudio, eqPresets, useUser, type EqBand } from '@/core/state';
import { Modal, Range, Toggle, usePlayback } from './primitives';

const frequencyLabel = (hertz: number) => hertz >= 1000 ? (hertz / 1000).toFixed(hertz % 1000 ? 1 : 0) + 'k' : hertz.toFixed(0);

export function AudioStudio({ onClose }: { onClose: () => void }) {
  const settings = useUser(state => state.settings);
  const patch = useUser(state => state.setAudio);
  const dsp = usePlayback('dsp');
  const shift = usePlayback('pitch');
  const [band, setBand] = useState(0);
  const [tab, setTab] = useState<'effects' | 'ambience'>('effects');

  function adjust(index: number, change: Partial<EqBand>) {
    patch({ eq: settings.eq.map((item, i) => i === index ? { ...item, ...change } : item), preset: 'Custom' });
  }
  return <Modal title="Audio Studio" description={dsp ? 'Playback, equalization and ambient layers' : 'Direct stream · limited audio effects'} onClose={onClose} className="audio-dialog">
    <div className="segmented" role="group" aria-label="Audio Studio view">
      <button className={tab === 'effects' ? 'selected' : ''} aria-pressed={tab === 'effects'} type="button" onClick={() => setTab('effects')}><SlidersHorizontal size={16}/> Audio effects</button>
      <button className={tab === 'ambience' ? 'selected' : ''} aria-pressed={tab === 'ambience'} type="button" onClick={() => setTab('ambience')}><AudioLines size={16}/> Ambience</button>
    </div>
    {tab === 'effects' ? <div className="studio-sections">
      <section className="studio-card">
        <div className="section-heading"><h3>10-band equalizer</h3><select aria-label="Equalizer preset" value={settings.preset} onChange={event => {
          const preset = event.target.value;
          if (eqPresets[preset]) patch({ preset, eq: defaultAudio.eq.map((item, i) => ({ ...item, gain: eqPresets[preset][i] })) });
        }}>{Object.keys(eqPresets).map(name => <option key={name}>{name}</option>)}{settings.preset === 'Custom' && <option>Custom</option>}</select></div>
        <div className="eq-grid">
          {settings.eq.map((item, index) => <div className={'eq-band ' + (index === band ? 'selected' : '')} key={index}>
            <output>{item.gain > 0 ? '+' : ''}{item.gain} dB</output>
            <Range className="eq-range" label={frequencyLabel(item.frequency) + ' Hz gain'} min={-12} max={12} step={1} value={item.gain} onChange={gain => {
              setBand(index); adjust(index, { gain });
            }}/>
            <button type="button" aria-pressed={index === band} title="Adjust frequency and Q" onClick={() => setBand(index)}>{frequencyLabel(item.frequency)}</button>
          </div>)}
        </div>
        <div className="parametric"><label>Band {band + 1} center frequency <input type="number" aria-label="EQ center frequency" min={20} max={20000} value={settings.eq[band].frequency}
          onChange={event => adjust(band, { frequency: Math.max(20, Math.min(20000, Number(event.target.value))) })}/></label>
          <label>Bandwidth Q <input type="number" aria-label="EQ bandwidth Q" min={.25} max={12} step={.25} value={settings.eq[band].q}
            onChange={event => adjust(band, { q: Math.max(.25, Math.min(12, Number(event.target.value))) })}/></label></div>
      </section>
      <section className="studio-card">
        <div className="section-heading"><h3>Playback and space</h3></div>
        <div className="filter-row modes">
          <button className="chip" type="button" onClick={() => patch({ speed: 1, pitch: 0, reverb: false, spatial: false })}>Normal</button>
          <button className="chip" type="button" onClick={() => patch({ speed: 1.25, pitch: 4, reverb: false })}>Nightcore</button>
          <button className="chip" type="button" onClick={() => patch({ speed: .82, pitch: -3, reverb: true, reverbMix: .48 })}>Slowed + Reverb</button>
        </div>
        <div className="sound-controls">
          <label>Playback speed <b>{settings.speed.toFixed(2)}×</b><Range label="Playback speed" min={.5} max={2} step={.01} value={settings.speed} onChange={speed => patch({ speed })}/></label>
          <label>Pitch shift <b>{settings.pitch > 0 ? '+' : ''}{settings.pitch} st</b><Range label="Pitch shift" min={-12} max={12} step={1} disabled={!shift} value={settings.pitch} onChange={pitch => patch({ pitch })}/></label>
          <label>Crossfade <b>{settings.crossfade ? settings.crossfade + 's' : 'Gapless'}</b><Range label="Crossfade seconds" min={0} max={12} step={1} value={settings.crossfade} onChange={crossfade => patch({ crossfade })}/></label>
          <label>Balance <b>{settings.pan > 0 ? 'Right' : settings.pan < 0 ? 'Left' : 'Centered'}</b><Range label="Stereo balance" min={-1} max={1} value={settings.pan} disabled={settings.spatial || !dsp} onChange={pan => patch({ pan })}/></label>
          <div className="switch-row"><span>8D spatial audio</span><Toggle label="8D spatial audio" checked={settings.spatial} onChange={spatial => patch({ spatial })}/></div>
          <div className="switch-row"><span>Convolution reverb</span><Toggle label="Convolution reverb" checked={settings.reverb} onChange={reverb => patch({ reverb })}/></div>
          {settings.reverb && <label>Reverb mix <b>{Math.round(settings.reverbMix * 100)}%</b><Range label="Reverb mix" value={settings.reverbMix} onChange={reverbMix => patch({ reverbMix })}/></label>}
        </div>
      </section>
    </div> : <section className="studio-card ambience">
      <div className="section-heading"><div><h3>Ambient mixer</h3><p>Layer these sounds under music or play them on their own.</p></div><AudioWaveform size={24}/></div>
      {ambiences.map(name => <label key={name}><Music2 size={16}/><span>{name}</span><Range label={name + ' volume'} value={settings.ambient[name] || 0} onChange={volume => {
        patch({ ambient: { ...settings.ambient, [name]: volume } }); player.activateEffects();
      }}/><small>{Math.round((settings.ambient[name] || 0) * 100)}%</small></label>)}
      <button className="button secondary" type="button" onClick={() => patch({ ambient: {} })}>Mute all layers</button>
    </section>}
  </Modal>;
}
