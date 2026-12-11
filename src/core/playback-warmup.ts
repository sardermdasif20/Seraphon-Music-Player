import { candidatesForPlayback, streamUrl } from './catalog';
import { safeUrl, type Track } from './model';

const connected = new Set<string>();

export function warmPlayback(track: Track) {
  if (track.original || typeof document === 'undefined') return;
  for (const stream of candidatesForPlayback(track).slice(0, 2)) {
    const endpoint = safeUrl(streamUrl(stream));
    if (!endpoint) continue;
    const { origin } = new URL(endpoint);
    if (origin === location.origin || connected.has(origin) || connected.size >= 20) continue;
    connected.add(origin);
    if ([...document.head.querySelectorAll<HTMLLinkElement>('link[rel=preconnect]')].some(link => new URL(link.href).origin === origin)) continue;
    const hint = document.createElement('link');
    hint.rel = 'preconnect';
    hint.href = origin;
    hint.crossOrigin = 'anonymous';
    document.head.append(hint);
  }
}
