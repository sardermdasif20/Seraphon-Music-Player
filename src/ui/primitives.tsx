import { useEffect, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown, Music2, X } from 'lucide-react';
import { player, type PlayerSnapshot } from '@/core/player';

export function usePlayback<K extends keyof PlayerSnapshot>(key: K) {
  return useSyncExternalStore(player.subscribe, () => player.getSnapshot()[key], () => player.getServerSnapshot()[key]);
}

export function Mark() {
  return <svg className="brand-mark" viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <path d="M18 8.9l-3.4 6 3.4 5.2 3.4-5.2-3.4-6ZM18 22.3v5.1M13.2 19.3C6.1 19.3 2.3 14.6 2.3 9.8c2.9 3 6.4 3.5 10 4.8M6.8 20.3a11.6 11.6 0 0 0 8.6 4.9m7.4-5.9c7.1 0 10.9-4.7 10.9-9.5-2.9 3-6.4 3.5-10 4.8m5.5 5.7a11.6 11.6 0 0 1-8.6 4.9" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

export function Modal({ title, description, children, onClose, className = '', headerAction, minimize = false }: {
  title: string; description?: string; children: ReactNode; onClose: () => void; className?: string; headerAction?: ReactNode; minimize?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  useEffect(() => {
    const dialog = ref.current;
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    dialog?.showModal();
    return () => {
      dialog?.close();
      focused?.focus({ preventScroll: true });
    };
  }, []);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    onClose();
  };
  return <dialog ref={ref} className={'dialog ' + className} aria-label={title}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === ref.current) close(); }}>
    <motion.div className="dialog-inner" initial={{ opacity: 0, y: minimize ? 28 : 9 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: .17, ease: 'easeOut' }}>
      <header className="dialog-head">
        {minimize && <button className="icon-button close-button" type="button" title="Minimize player" aria-label="Minimize player" onClick={close}><ChevronDown size={23}/></button>}
        <div className="dialog-title"><h2>{title}</h2>{description && <p>{description}</p>}</div>
        <div className="dialog-actions">{headerAction}{!minimize && <button className="icon-button close-button" type="button" title="Close" aria-label="Close" onClick={close}><X size={20}/></button>}</div>
      </header>
      {children}
    </motion.div>
  </dialog>;
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return <button type="button" className="switch" role="switch" aria-label={label} aria-checked={checked} onClick={() => onChange(!checked)}><span /></button>;
}

export function Range({ value, min = 0, max = 1, step = .01, onChange, label, disabled, className = '' }: {
  value: number; min?: number; max?: number; step?: number; onChange: (value: number) => void; label: string; disabled?: boolean; className?: string;
}) {
  const percent = ((value - min) * 100) / Math.max(.001, max - min);
  return <input type="range" className={'range ' + className} aria-label={label} min={min} max={max} step={step}
    value={Math.min(max, Math.max(min, value))} disabled={disabled}
    onChange={event => onChange(Number(event.target.value))} style={{ '--range-progress': percent + '%' } as CSSProperties} />;
}

export function Empty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return <div className="empty-state"><span className="empty-icon"><Music2 size={27} /></span><h2>{title}</h2><p>{text}</p>{action}</div>;
}

export function BeatGlyph() {
  return <span className="beat-glyph" aria-hidden="true"><i /><i /><i /></span>;
}
