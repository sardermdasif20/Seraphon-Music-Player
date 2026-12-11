import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { player } from '@/core/player';
import { request, query } from '@/core/catalog';
import { blend, hex, luminance, themes, type Theme } from '@/core/themes';
import type { AudioMetrics, Track } from '@/core/model';

type Cover = { dominant: string; vibrant: string; muted: string };
type Environment = { hour: number; time: string; dark: boolean; lux: number | null; weather: string };
type Decision = { id: string; reason: string; accent?: string };

function swatches(url?: string): Promise<Cover | undefined> {
  if (!url) return Promise.resolve(undefined);
  return new Promise(resolve => {
    const art = new Image();
    art.referrerPolicy = 'no-referrer';
    if (/^https?:\/\//i.test(url)) art.crossOrigin = 'anonymous';
    art.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 40;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return resolve(undefined);
        ctx.drawImage(art, 0, 0, 40, 40);
        const data = ctx.getImageData(0, 0, 40, 40).data;
        const groups = new Map<number, { channels: number[]; count: number }>();
        for (let p = 0; p < data.length; p += 4) {
          if (data[p + 3] < 120) continue;
          const [r, g, b] = [data[p], data[p + 1], data[p + 2]];
          if (Math.max(r, g, b) < 16 || Math.min(r, g, b) > 244) continue;
          const index = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
          const group = groups.get(index) || { channels: [0, 0, 0], count: 0 };
          group.channels[0] += r; group.channels[1] += g; group.channels[2] += b;
          group.count++;
          groups.set(index, group);
        }
        const colors = [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 21).map(group => {
          const values = group.channels.map(color => color / group.count);
          const saturation = (Math.max(...values) - Math.min(...values)) / 255;
          const color = hex(values);
          return { color, saturation, count: group.count, light: luminance(color) };
        });
        if (!colors.length) return resolve(undefined);
        const dominant = colors[0].color;
        const vibrant = [...colors].sort((a,b) => (b.saturation - a.saturation) + .45 * (b.light - a.light))[0].color;
        const muted = [...colors].sort((a,b) => Math.abs(a.saturation - .21) - Math.abs(b.saturation - .21) + .001 * (b.count - a.count))[0].color;
        resolve({ dominant, vibrant, muted });
      } catch { resolve(undefined); }
    };
    art.onerror = () => resolve(undefined);
    art.src = url;
  });
}

function locationCoordinates() {
  if (Capacitor.isNativePlatform()) {
    return (async () => {
      let permissions = await Geolocation.checkPermissions();
      if (permissions.coarseLocation === 'prompt' || permissions.coarseLocation === 'prompt-with-rationale') {
        permissions = await Geolocation.requestPermissions({ permissions: ['coarseLocation'] });
      }
      if (permissions.coarseLocation !== 'granted' && permissions.location !== 'granted') throw new Error('Location permission was declined.');
      return (await Geolocation.getCurrentPosition({ timeout: 11000, maximumAge: 600000, enableHighAccuracy: false })).coords;
    })();
  }
  return new Promise<GeolocationCoordinates>((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Geolocation is unavailable.')); return; }
    navigator.geolocation.getCurrentPosition(position => resolve(position.coords), reject,
      { timeout: 11000, maximumAge: 600000, enableHighAccuracy: false });
  });
}

function describeWeather(code?: number) {
  if (code == null) return '';
  if (code >= 95) return 'Thunderstorm';
  if ([71,73,75,77,85,86].includes(code)) return 'Snow';
  if (code >= 51) return 'Rain';
  if (code >= 45) return 'Fog';
  if (code > 1) return 'Cloud cover';
  return 'Clear skies';
}

function choose(track: Track, meter: AudioMetrics, env: Environment, cover?: Cover): Decision {
  const tags = [track.genre, track.mood, ...(track.tags || [])].filter(Boolean).join(' ').toLowerCase();
  const tempo = track.bpm || (meter.confidence >= .55 ? meter.bpm : 0);
  const dim = env.lux !== null ? env.lux < 25 : env.dark;
  const night = env.hour < 6 || env.hour >= 20;
  const bright = !night && !dim;
  const reasons: string[] = [];
  let id: string;
  if (['Rain', 'Thunderstorm'].includes(env.weather)) {
    id = 'rainy-window'; reasons.push(env.weather + ' nearby');
  } else if (env.weather === 'Snow') {
    id = 'snowy-cabin'; reasons.push('Snow nearby');
  } else if (/dungeon|metal|goth|minor|dark ambient|bardcore|medieval/.test(tags)) {
    id = /bardcore|medieval/.test(tags) || (!night && tempo && tempo < 84) ? 'tavern-hearth' : night ? 'fallen-seraph' : 'ashen-soul';
    reasons.push(track.genre || 'Dark acoustic texture');
  } else if (/synthwave|phonk|hyperpop|vaporwave|outrun/.test(tags)) {
    id = meter.bass > .30 ? 'neo-tokyo-rain' : 'outrun-1984'; reasons.push(track.genre || 'Synth-heavy tags');
  } else if (/lo.?fi|acoustic|jazz|chillhop|ambient|calm/.test(tags)) {
    id = night ? 'midnight-campfire' : /jazz/.test(tags) || meter.centroid > 1050 ? 'walkman-cassette' : 'kyoto-zen-garden';
    reasons.push(track.genre || 'Low-energy tags');
  } else if (/electro|trance|pop|2000s|dance|dubstep/.test(tags) || tempo >= 115) {
    id = bright ? 'eco-futurism' : 'blue-hour-os';
    reasons.push(track.genre || (tempo ? tempo + ' BPM' : 'Bright frequency profile'));
  } else if (meter.centroid >= 1600 && meter.bass > .18) {
    id = 'neuromancer-grid'; reasons.push('Bright spectrum and bass');
  } else {
    id = night ? 'oled-pure-black' : bright ? 'nordic-frost' : 'seraphon-obsidian';
    reasons.push(night ? 'Late hours' : bright ? 'Daylight' : 'Low light');
  }
  if (tempo && !reasons.some(reason => reason.includes('BPM'))) reasons.push(tempo + ' BPM');
  if (env.lux !== null && dim) reasons.push('Low ambient light');
  reasons.push(env.time);
  const accent = cover ? blend(cover.vibrant, blend(cover.dominant, cover.muted, .6), .25) : undefined;
  return { id, reason: reasons.join(' · '), accent };
}

const timeState = () => {
  const date = new Date();
  return { hour: date.getHours(), time: new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date) };
};

export function useAdaptation(manual: Theme, auto: boolean, weather: boolean, track: Track, playing: boolean, root: React.RefObject<HTMLElement | null>, coverArtwork: string | undefined, expanded: boolean) {
  const [time, setTime] = useState({ hour: 12, time: '' });
  const [weatherCondition, setWeatherCondition] = useState('');
  const [weatherStatus, setWeatherStatus] = useState('');
  const [decision, setDecision] = useState<Decision>();
  const runtime = useRef({ track, playing, time, weatherCondition, auto });
  const previous = useRef({ id: '', since: 0, evaluated: '' });
  runtime.current = { track, playing, time, weatherCondition, auto };

  useEffect(() => {
    setTime(timeState());
    const interval = setInterval(() => setTime(timeState()), 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!weather) { setWeatherCondition(''); setWeatherStatus(''); return; }
    const controller = new AbortController();
    let coordinates: Awaited<ReturnType<typeof locationCoordinates>> | undefined;
    async function refresh() {
      try {
        coordinates ??= await locationCoordinates();
        if (controller.signal.aborted) return;
        const data = await request<{ current?: { weather_code: number } }>(query('https://api.open-meteo.com/v1/forecast', {
          latitude: coordinates.latitude.toFixed(2), longitude: coordinates.longitude.toFixed(2), current: 'weather_code', timezone: 'auto',
        }), controller.signal);
        const condition = describeWeather(data.current?.weather_code);
        setWeatherCondition(condition);
        setWeatherStatus(condition || 'Weather unavailable');
      } catch {
        if (!controller.signal.aborted) {
          setWeatherCondition('');
          setWeatherStatus(coordinates ? 'Weather service unavailable' : 'Location unavailable');
        }
      }
    }
    setWeatherStatus('Looking up local weather…');
    void refresh();
    const interval = setInterval(() => { if (coordinates) void refresh(); }, 20 * 60000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [weather]);

  useEffect(() => {
    if (!auto) { previous.current = { id: '', since: 0, evaluated: '' }; setDecision(undefined); return; }
    if (!playing && !previous.current.id) return;
    let cancelled = false;
    let color: Cover | undefined;
    let lux: number | null = null;
    const colorPreference = matchMedia('(prefers-color-scheme: dark)');
    const Sensor = (window as unknown as { AmbientLightSensor?: new (options: { frequency: number }) =>
      { illuminance: number; start(): void; stop(): void; addEventListener(event: string, callback: () => void): void } }).AmbientLightSensor;
    let stopSensor: (() => void) | undefined;
    try {
      if (Sensor) {
        const sensor = new Sensor({ frequency: 1 });
        sensor.addEventListener('reading', () => { lux = sensor.illuminance; });
        sensor.addEventListener('error', () => { lux = null; });
        sensor.start();
        stopSensor = () => sensor.stop();
      }
    } catch { lux = null; }
    function evaluate() {
      const info = runtime.current;
      if (cancelled || !info.playing || !info.auto) return;
      const candidate = choose(info.track, player.frame().metrics, { ...info.time, dark: colorPreference.matches, lux, weather: info.weatherCondition }, color);
      const now = performance.now();
      const last = previous.current;
      if (last.id !== candidate.id && last.evaluated === info.track.id && now - last.since < 12500 && !info.weatherCondition) return;
      previous.current = { id: candidate.id, since: last.id === candidate.id ? last.since : now, evaluated: info.track.id };
      setDecision(old => old?.id === candidate.id && old.reason === candidate.reason && old.accent === candidate.accent ? old : candidate);
    }
    evaluate();
    void swatches(coverArtwork).then(art => { color = art; evaluate(); });
    const interval = setInterval(evaluate, 3000);
    return () => { cancelled = true; clearInterval(interval); stopSensor?.(); };
  }, [auto, playing, track.id, coverArtwork]);

  useEffect(() => {
    const node = root.current;
    if (!node || !auto || !playing || !expanded || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      node?.style.setProperty('--beat-scale', '1');
      node?.style.setProperty('--glow-intensity', '0.24');
      return;
    }
    let id = 0;
    const interval = matchMedia('(max-width: 767px)').matches ? 83 : 42;
    let last = 0;
    let previous = -1;
    const render = (now: number) => {
      if (now - last >= interval) {
        const value = Math.round(player.frame().metrics.pulse * 40) / 40;
        if (value !== previous) {
          previous = value;
          node.style.setProperty('--beat-scale', (1 + .045 * value).toFixed(3));
          node.style.setProperty('--glow-intensity', (.24 + .41 * value).toFixed(3));
        }
        last = now;
      }
      id = requestAnimationFrame(render);
    };
    id = requestAnimationFrame(render);
    return () => cancelAnimationFrame(id);
  }, [auto, playing, root, expanded]);

  const theme = auto && decision ? themes.find(item => item.id === decision.id) || manual : manual;
  return { theme, accent: auto ? decision?.accent : undefined, why: auto ? decision?.reason || 'Adapts when music starts' : 'Manual theme selected', weatherStatus };
}
