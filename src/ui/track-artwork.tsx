'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioLines } from 'lucide-react';
import { hasBlockedCreator, isBlockedTrack } from '@/core/content-policy';
import type { Track } from '@/core/model';
import { useUser } from '@/core/state';
import { artworkKey, cachedArtwork, illustratedArtwork, localArtwork, resolveArtwork, trackArtwork, type ArtworkSubject } from '@/lib/artworkResolver';

type ArtworkInput = Pick<ArtworkSubject, 'src' | 'title' | 'artist' | 'kind'> & { track?: Track };
type Props = ArtworkInput & { className?: string; alt?: string; eager?: boolean };
const noFailures: readonly string[] = [];

export function useArtworkImage({ track, src, title, artist, kind }: ArtworkInput, active = true) {
  const online = useUser(state => state.showOnlineArtwork);
  const blocked = useUser(state => state.blockedCreators);
  const subject = useMemo(() => track ? trackArtwork(track, src) : { src, title, artist, kind },
    [track, src, title, artist, kind]);
  const context = useMemo(() => ({ blocked }), [blocked]);
  const allowed = track ? !isBlockedTrack(track, blocked) : !hasBlockedCreator([artist || (kind === 'artist' ? title || '' : '')], blocked);
  const key = artworkKey(subject, context);
  const [result, setResult] = useState<{ key: string; url?: string }>();
  const [failures, setFailures] = useState<{ key: string; urls: string[] }>();
  const rejected = failures?.key === key ? failures.urls : noFailures;
  const local = localArtwork(subject.src);
  const trustedLocal = local && !rejected.includes(local) ? local : undefined;
  const lookup = allowed && active && online && !trustedLocal && Boolean(subject.src || subject.title);
  const resolved = result?.key === key ? result.url : lookup ? cachedArtwork(key)?.url : undefined;
  const url = allowed && active ? trustedLocal || (lookup && resolved && !rejected.includes(resolved) ? resolved : undefined) : undefined;

  useEffect(() => {
    if (!lookup) return;
    let mounted = true;
    const load = () => {
      void resolveArtwork(subject, context, key, rejected).then(cover => {
        if (mounted) setResult({ key, url: cover });
      });
    };
    load();
    window.addEventListener('online', load);
    return () => { mounted = false; window.removeEventListener('online', load); };
  }, [lookup, subject, context, key, rejected]);

  const retry = useCallback(() => {
    if (!url) return;
    setFailures(previous => {
      const urls = previous?.key === key ? previous.urls : [];
      return urls.includes(url) ? previous : { key, urls: [...urls, url] };
    });
  }, [key, url]);
  return { url, retry, fallback: illustratedArtwork(subject), station: subject.kind === 'station' };
}

export function TrackArtwork({ alt = '', className = '', eager = false, ...input }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(eager);
  const [loaded, setLoaded] = useState<string>();
  useEffect(() => {
    if (visible || !container.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: '135px' });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [visible]);

  const image = useArtworkImage(input, visible || eager);
  const ready = image.url && loaded === image.url;
  return <div ref={container} className={'art track-artwork' + (image.station ? ' station-artwork ' : ' ') + className}>
    {!ready && <div className="art-fallback" style={{ backgroundImage: 'url(' + image.fallback + ')' }} aria-hidden="true">
      <span className="art-eq"><AudioLines/></span>
    </div>}
    {image.url && <img key={image.url} src={image.url} alt={alt} referrerPolicy="no-referrer"
      className={ready ? 'cover-ready' : ''} draggable={false} decoding="async"
      onLoad={event => setLoaded(event.currentTarget.getAttribute('src') || undefined)} onError={image.retry}/>}
  </div>;
}
