'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Lock, LockOpen, Pause, Play, SlidersHorizontal } from 'lucide-react';
import type { VisualizerStyle } from '@/core/themes';
import { visualizerStyles } from '@/core/visualizer-registry';
import { useActiveVisualizer, useVisualizerSettings } from '@/core/visualizer-settings';
import { player } from '@/core/player';
import { Modal, Toggle, usePlayback } from './primitives';
import { TrackArtwork } from './track-artwork';
import { Visualizer } from './visualizer';
import styles from './visualizer.module.css';

export function VisualMode({ onClose, mode, setMode, accent }: {
  onClose: () => void;
  mode: VisualizerStyle;
  setMode: (mode?: VisualizerStyle) => void;
  accent: string;
}) {
  const track = usePlayback('current');
  const playing = usePlayback('playing');
  const dsp = usePlayback('dsp');
  const active = useActiveVisualizer(mode);
  const locked = useVisualizerSettings(state => state.isVisualizerLocked);
  const lock = useVisualizerSettings(state => state.lockVisualizer);
  const followTheme = useVisualizerSettings(state => state.followTheme);
  const [zen, setZen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const settingsId = useId();
  const carousel = useRef<HTMLDivElement>(null);
  const activeChip = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const strip = carousel.current, chip = activeChip.current;
    if (!strip || !chip) return;
    if (chip.offsetLeft < strip.scrollLeft) strip.scrollLeft = chip.offsetLeft;
    else if (chip.offsetLeft + chip.offsetWidth > strip.scrollLeft + strip.clientWidth)
      strip.scrollLeft = chip.offsetLeft + chip.offsetWidth - strip.clientWidth;
  }, [active, zen]);

  function changeAuto(enabled: boolean) {
    if (enabled) { followTheme(); setMode(undefined); }
    else lock(active);
  }

  const LockIcon = locked ? Lock : LockOpen;

  return <Modal title="Visualizer" onClose={onClose} className={'visual-dialog ' + (zen ? 'zen' : '')}
    headerAction={<button className="button secondary" type="button" aria-pressed={zen} onClick={() => {
      setZen(value => !value); setShowSettings(false);
    }}>{zen ? 'Party mode' : 'Zen mode'}</button>}>
    <div className="visual-stage">
      <Visualizer mode={mode} track={track} accent={accent} playing={playing}/>
      {!dsp && <p className="visual-fallback">Audio analysis is unavailable for this direct stream.</p>}
    </div>
    {!zen && <div className={styles.controls}>
      <div className={styles.toolbar}>
        <div className={'visual-track ' + styles.track}>
          <TrackArtwork track={track}/>
          <div className={styles.trackText}><strong title={track.title}>{track.title}</strong><span title={track.artist}>{track.artist}</span></div>
        </div>
        <div className={styles.actions}>
          <button className={'button secondary ' + styles.lock} type="button" aria-label="Stable / Lock Visualizer"
            aria-pressed={locked} title={locked ? 'Turn Auto-Switch Visualizer on' : 'Lock the current visualizer'}
            onClick={() => changeAuto(locked)}><LockIcon size={16}/><span>Stable Lock</span></button>
          <button className={'icon-button ' + styles.settingsButton} type="button" aria-label="Visualizer Settings" title="Visualizer Settings"
            aria-expanded={showSettings} aria-controls={showSettings ? settingsId : undefined}
            onClick={() => setShowSettings(value => !value)}><SlidersHorizontal size={17}/></button>
          <button className={'button primary ' + styles.play} type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={player.toggle}>
            {playing ? <Pause size={16} fill="currentColor"/> : <Play size={16} fill="currentColor"/>}</button>
        </div>
      </div>
      {showSettings && <section className={styles.settings} id={settingsId} aria-label="Visualizer Settings">
        <span>Auto-Switch Visualizer</span>
        <Toggle checked={!locked} onChange={changeAuto} label="Auto-Switch Visualizer"/>
      </section>}
      <div ref={carousel} className={styles.picker} role="group" aria-label="Visualizer styles">
        {visualizerStyles.map(name => <button key={name} ref={name === active ? activeChip : undefined} title={name}
          type="button" className={'chip ' + styles.chip + (name === active ? ' selected' : '')}
          aria-pressed={name === active} onClick={() => lock(name)}><span>{name}</span></button>)}
      </div>
    </div>}
  </Modal>;
}
