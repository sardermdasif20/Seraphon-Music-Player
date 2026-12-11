import { useEffect, useState } from 'react';
import { player } from '@/core/player';
import { useUser } from '@/core/state';
import { AndroidMedia, androidMediaAvailable, applyDeviceVolume, type MediaState } from '@/lib/android-media';

export function useAndroidMedia() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!androidMediaAvailable()) return;
    let alive = true;
    let started = false;
    let last: (MediaState & { id: string; time: number }) | undefined;
    const unsubscribe = player.subscribe(() => {
      const { current, playing, loading, buffering, position, duration, source } = player.getSnapshot();
      if (!started && !playing && !loading && !source) return;
      started = true;
      const phase = loading || buffering ? 'buffering' : playing ? 'playing' : 'paused';
      const speed = current.live ? 1 : useUser.getState().settings.speed;
      const cover = player.getArtwork();
      const now = performance.now();
      const difference = last ? Math.abs(position - last.position - (last.phase === 'playing' ? (now-last.time)*last.speed/1000 : 0)) : Infinity;
      if (last?.id === current.id && last.phase === phase && last.cover === cover && last.duration === duration &&
        last.speed === speed && difference < 1.2 && now - last.time < 15000) return;
      const state: MediaState = { title: current.title, artist: current.artist, album: current.album, cover,
        duration: current.live ? 0 : duration, position, speed, phase };
      last = { ...state, id: current.id, time: now };
      void AndroidMedia.sync(state).catch(() => { last = undefined; });
    });
    const listeners = [
      AndroidMedia.addListener('command', ({action, position}) => {
        if (!alive) return;
        if (action === 'play') player.resume();
        if (action === 'pause') player.pause();
        if (action === 'toggle') player.toggle();
        if (action === 'next') player.next();
        if (action === 'previous') player.previous();
        if (action === 'seek' && typeof position === 'number') player.seek(position);
      }),
      AndroidMedia.addListener('volume', event => { if (alive) applyDeviceVolume(event); }),
    ];
    const volume = () => {
      void AndroidMedia.getVolume().then(event => {
        if (alive) { setAvailable(true); applyDeviceVolume(event); }
      }).catch(() => undefined);
    };
    const hydrated = useUser.persist.onFinishHydration(volume);
    volume();
    return () => {
      alive = false; unsubscribe(); hydrated();
      for (const listener of listeners) void listener.then(handle => handle.remove()).catch(() => undefined);
    };
  }, []);
  return available;
}
