import type Hls from 'hls.js';
import type { AudioGraph } from './audio-graph';
import { candidatesForPlayback, fetchDeezer, getFallbacks, streamUrl, type DeezerData, type DeezerTrack, type CatalogSources } from './catalog';
import { isBlockedTrack } from './content-policy';
import { safeUrl, type Provider, type Stream, type Track } from './model';
import { storedAudio } from './storage';

type Mode = 'cors' | 'direct';
type StartAudio = (deck: Deck) => Promise<void>;
const radioStartupMs = 3500;
type Option = { source: Stream; url: string; mode: Mode; key: string };
const option = (source: Stream, url: string, mode: Mode): Option =>
  ({ source, url, mode, key: [source.provider, url, mode].join('|') });

function mediaFailure(media: HTMLAudioElement) {
  switch (media.error?.code) {
    case 1: return 'Audio loading was aborted (media error 1).';
    case 2: return 'The audio connection failed (media error 2).';
    case 3: return 'The device could not decode the audio (media error 3).';
    case 4: return 'The source or audio format was rejected (media error 4).';
    default: return 'The audio stream stopped responding.';
  }
}

function ready(media: HTMLAudioElement, signal: AbortSignal, attach: () => void, timeout: number, start?: () => Promise<void>,
  failure = () => 'The selected stream could not be decoded.') {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    let pending = true;
    let requested = false;
    const settle = (error?: unknown) => {
      if (!pending) return;
      pending = false;
      clearTimeout(timer);
      media.removeEventListener('loadedmetadata', begin);
      media.removeEventListener('canplay', begin);
      media.removeEventListener('error', bad);
      signal.removeEventListener('abort', aborted);
      if (error) reject(error);
      else resolve();
    };
    const begin = () => {
      if (!pending || requested) return;
      requested = true;
      if (!start) { settle(); return; }
      try { void start().then(() => settle(), settle); } catch (error) { settle(error); }
    };
    const bad = () => settle(new Error(failure()));
    const aborted = () => settle(signal.reason || new DOMException('Cancelled', 'AbortError'));
    const timer = setTimeout(() => settle(new Error('The stream took too long to start.')), timeout);
    if (start) media.addEventListener('loadedmetadata', begin, { once: true });
    media.addEventListener('canplay', begin, { once: true });
    media.addEventListener('error', bad, { once: true });
    signal.addEventListener('abort', aborted, { once: true });
    try {
      attach();
      if (media.readyState >= (start ? 1 : 3)) begin();
    } catch (error) { settle(error); }
  });
}

export class Deck {
  readonly processed = new Audio();
  readonly direct = new Audio();
  readonly gain?: GainNode;
  media: HTMLAudioElement = this.direct;
  current?: Track;
  provider?: Provider;
  key?: string;
  dsp = false;
  available = false;
  private selected?: Option;
  private controller?: AbortController;
  private stallTimer?: ReturnType<typeof setTimeout>;
  private stallAt = 0;

  private clearStall() {
    if (this.stallTimer === undefined) return;
    clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
  }

  private startStallTimer(media: HTMLAudioElement) {
    if (media !== this.media || !this.selected || media.paused || media.ended || this.stallTimer !== undefined) return;
    this.stallAt = media.currentTime;
    this.stallTimer = setTimeout(() => {
      if (media !== this.media || !this.selected || media.paused || media.ended || Math.abs(media.currentTime - this.stallAt) > .075) {
        this.clearStall();
        return;
      }
      try {
        if (!this.current?.live && Number.isFinite(media.duration) && media.currentTime + .05 < media.duration) {
          media.currentTime += .05;
        }
      } catch { /* A temporarily unseekable stream can still resume playback. */ }
      void media.play().catch(() => undefined);
    }, 6000);
  }

  get fresh() { return this.available; }

  private player?: Hls;
  private hlsError?: string;
  private blob?: string;

  constructor(graph: AudioGraph | undefined, handlers: { ended: (deck: Deck) => void; error: (deck: Deck) => void; playing: (deck: Deck) => void }) {
    this.processed.crossOrigin = 'anonymous';
    try { this.gain = graph?.deck(this.processed); }
    catch { this.gain = undefined; }
    for (const media of [this.processed, this.direct]) {
      media.preload = 'auto';
      media.setAttribute('playsinline', '');
      media.addEventListener('pause', () => {
        if (this.media !== media || !media.paused) return;
        this.clearStall();
      });
      media.addEventListener('ended', () => {
        if (this.media !== media || !this.available) return;
        this.clearStall();
        handlers.ended(this);
      });
      media.addEventListener('error', () => {
        if (this.media !== media || !this.available) return;
        this.clearStall();
        handlers.error(this);
      });
      media.addEventListener('playing', () => {
        if (this.media !== media) return;
        this.clearStall();
        if (this.available) handlers.playing(this);
      });
      media.addEventListener('timeupdate', () => {
        if (this.media === media && this.stallTimer !== undefined && Math.abs(media.currentTime - this.stallAt) > .075) this.clearStall();
      });
      media.addEventListener('waiting', () => this.startStallTimer(media));
      media.addEventListener('stalled', () => this.startStallTimer(media));
    }
  }

  private clearMedia() {
    this.clearStall();
    this.available = false;
    this.selected = undefined;
    this.hlsError = undefined;
    this.player?.destroy();
    this.player = undefined;
    for (const media of [this.processed, this.direct]) {
      media.pause();
      if (media.hasAttribute('src')) {
        media.removeAttribute('src');
        media.load();
      }
    }
  }

  clear() {
    this.controller?.abort();
    this.controller = undefined;
    this.clearMedia();
    this.gain?.gain.cancelScheduledValues(0);
    if (this.gain) this.gain.gain.value = 0;
    if (this.blob) URL.revokeObjectURL(this.blob);
    this.blob = undefined;
    this.current = undefined;
    this.key = undefined;
  }

  private async open(candidate: Option, signal: AbortSignal, timeout: number, start?: StartAudio) {
    this.clearMedia();
    this.dsp = candidate.mode === 'cors' && Boolean(this.gain);
    this.media = this.dsp ? this.processed : this.direct;
    const media = this.media;
    this.selected = candidate;
    this.provider = candidate.source.provider;
    this.key = candidate.key;
    const startPlayback = start ? () => start(this) : undefined;
    const deadline = performance.now() + timeout;
    const failure = () => this.hlsError || mediaFailure(media);
    if (!candidate.source.hls || media.canPlayType('application/vnd.apple.mpegurl')) {
      await ready(media, signal, () => {
        media.src = candidate.url;
        media.load();
      }, timeout, startPlayback, failure);
    } else {
      const { default: HlsClient } = await import('hls.js');
      if (signal.aborted) throw signal.reason;
      if (!HlsClient.isSupported()) throw new Error('This device has no HLS decoder.');
      const remaining = deadline - performance.now();
      if (remaining <= 0) throw new Error('The stream took too long to start.');
      const player = new HlsClient({ maxBufferLength: 18, enableWorker: true });
      this.player = player;
      await ready(media, signal, () => {
        player.on(HlsClient.Events.ERROR, (_event, info) => {
          if (!info.fatal) return;
          const status = info.response?.code;
          this.hlsError = status && status >= 400 ? 'The HLS audio request returned HTTP ' + status + '.' : 'The HLS stream failed (' + info.details + ').';
          media.dispatchEvent(new Event('error'));
        });
        player.loadSource(candidate.url);
        player.attachMedia(media);
      }, remaining, startPlayback, failure);
    }
    if (signal.aborted) throw signal.reason;
    this.available = true;
    return this;
  }

  async prepare(track: Track, sources: CatalogSources, preload = false, excluded = new Set<string>(), start?: StartAudio) {
    this.clear();
    const controller = new AbortController();
    this.controller = controller;
    const signal = controller.signal;
    if (isBlockedTrack(track, sources.blockedCreators)) throw new Error('This creator is blocked.');
    const streams = candidatesForPlayback(track);
    if (!streams.length) throw new Error('This recording has no supported source.');
    this.current = track;
    const modes: Mode[] = this.gain ? ['cors', 'direct'] : ['direct'];
    const tried = new Set(excluded);
    const radioDeadlines = new Map<string, number>();
    const playOptions = async (options: Option[]) => {
      for (const candidate of options) {
        signal.throwIfAborted();
        if (tried.has(candidate.key)) continue;
        tried.add(candidate.key);
        let timeout = preload ? 5800 : 8500;
        if (candidate.source.provider === 'radio') {
          const now = performance.now();
          const deadline = radioDeadlines.get(candidate.url) ?? now + radioStartupMs;
          radioDeadlines.set(candidate.url, deadline);
          timeout = deadline - now;
          if (timeout <= 0) continue;
        }
        try { return await this.open(candidate, signal, timeout, start); }
        catch (error) {
          if (signal.aborted || error instanceof DOMException && error.name === 'NotAllowedError') throw error;
        }
      }
      return undefined;
    };
    const playStreams = (options: Stream[]) => playOptions(options.flatMap(source => {
      const url = streamUrl(source);
      const allowedModes = source.provider === 'seraphon' ? [modes[0]] : modes;
      return url ? allowedModes.map(mode => option(source, url, mode)) : [];
    }));

    const saved = track.original ? undefined : await storedAudio(track.id);
    signal.throwIfAborted();
    if (saved) {
      this.blob = URL.createObjectURL(saved);
      const offline = option({ provider: streams[0].provider, id: track.id + ':offline' }, this.blob, modes[0]);
      if (await playOptions([offline])) return this;
    }
    if (await playStreams(streams)) return this;
    if (!preload && streams.every(stream => stream.preview)) {
      const source = streams.find(stream => stream.provider === 'deezer' && stream.id);
      if (source) {
        const data = await fetchDeezer<DeezerTrack & DeezerData>('track/' + source.id, {}, signal).catch(() => undefined);
        const url = safeUrl(data?.preview);
        if (url && await playStreams([{ provider: 'deezer', url, preview: true }])) return this;
      }
    }
    if (!preload) {
      const alternatives = await getFallbacks(track, sources, signal).catch(() => []);
      if (await playStreams(alternatives.filter(stream => !stream.preview))) return this;
    }
    signal.throwIfAborted();
    this.clearMedia();
    if (streams[0].provider === 'local') throw new Error('This audio file could not be played on this device.');
    throw new Error('No available stream could play this track. Try another result.');
  }

  rejectRadioUrl(excluded: Set<string>) {
    const candidate = this.selected;
    if (candidate?.source.provider !== 'radio') return;
    const { source, url } = candidate;
    excluded.add(option(source, url, 'cors').key);
    excluded.add(option(source, url, 'direct').key);
  }

  startPrepared(start: StartAudio) {
    const signal = this.controller?.signal;
    if (!signal) return start(this);
    const timeout = this.provider === 'radio' ? radioStartupMs : 10000;
    return ready(this.media, signal, () => undefined, timeout, () => start(this));
  }

  setLevel(value: number, at?: number) {
    if (this.dsp && this.gain) {
      const now = this.gain.context.currentTime;
      this.gain.gain.cancelScheduledValues(now);
      this.gain.gain.setValueAtTime(value, at ?? now);
    }
  }

  apply(settings: { speed: number; pitch: number }, worklet: boolean, volume: number) {
    this.media.playbackRate = this.current?.live ? 1 : settings.speed;
    this.media.preservesPitch = !(settings.pitch && (!this.dsp || !worklet));
    if (!this.dsp) this.media.volume = volume;
  }
}
