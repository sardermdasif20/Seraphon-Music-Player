import { AudioGraph, idleFrame } from './audio-graph';
import { Deck } from './deck';
import { originals } from './originals';
import { defaultAudio, type AudioSettings } from './state';
import { isSupportedStream, matchText, supportedTrack, type Provider, type Track } from './model';
import type { CatalogSources } from './catalog';
import { isBlockedTrack } from './content-policy';
import { illustratedArtwork, trackArtwork } from '@/lib/artworkResolver';

export type Repeat = 'off' | 'all' | 'one';
export type PlayerSnapshot = {
  current: Track; queue: Track[]; index: number; position: number; duration: number;
  playing: boolean; loading: boolean; buffering: boolean; dsp: boolean; pitch: boolean;
  repeat: Repeat; shuffle: boolean; sleepUntil: number; source?: Provider; error?: string;
  suggestedIds: string[];
};

const initial: PlayerSnapshot = {
  current: originals[0], queue: originals, index: 0, position: 0, duration: originals[0].duration!,
  playing: false, loading: false, buffering: false, dsp: true, pitch: true,
  repeat: 'off', shuffle: false, sleepUntil: 0, suggestedIds: [],
};

type Prepared = { deck: Deck; id: string; promise: Promise<Deck | undefined>; expires?: ReturnType<typeof setTimeout> };
type SelectionOptions = { offset?: number; excluded?: Set<string> };
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const curve = (up: boolean, start = 0, end = 1) => Float32Array.from({ length: 64 }, (_, i) => {
  const rad = (start + (end - start) * i / 63) * Math.PI * .5;
  return up ? Math.sin(rad) : Math.cos(rad);
});

class SeraphonPlayer {
  private snapshot = initial;
  private listeners = new Set<() => void>();
  private graph?: AudioGraph;
  private deckPair?: [Deck, Deck];
  private active?: Deck;
  private starting?: Deck;
  private retiring?: Deck;
  private prepared?: Prepared;
  private revision = 0;
  private ending = false;
  private settings = defaultAudio;
  private sources: CatalogSources = { jamendoId: '' };
  private cover?: { track: Track; url?: string };
  private canShift = false;
  private timer?: ReturnType<typeof setInterval>;
  private fading?: ReturnType<typeof setTimeout>;
  private bufferSince = 0;
  private fadeSeconds = 30;
  private sleepLevel = 1;
  private unshuffled = originals;
  private failed = new Set<string>();
  onHeard?(track: Track): void;
  onTrackSelected?(): void;
  loadSuggestions?(track: Track, sources: CatalogSources, signal: AbortSignal): Promise<Track[]>;
  private suggestionRequest?: AbortController;
  private suggestedFor = new Set<string>();
  onListen?(seconds: number, track: Track): void;
  onSleep?(): void;
  private lastPositionUpdate = 0;
  private listenTick = 0;
  private listenSeconds = 0;

  getSnapshot = () => this.snapshot;
  getServerSnapshot = () => initial;
  getPosition = () => {
    const { current, loading, position } = this.snapshot;
    const time = this.active?.media.currentTime;
    return current.live ? 0 : !loading && typeof time === 'number' && Number.isFinite(time) ? time : position;
  };
  getArtwork = () => {
    const current = this.snapshot.current;
    return (this.cover?.track === current ? this.cover.url : undefined) || illustratedArtwork(trackArtwork(current));
  };
  setArtwork = (track: Track, url?: string) => {
    if (track !== this.snapshot.current || (this.cover?.track === track && this.cover.url === url)) return;
    this.cover = { track, url };
    if (this.deckPair) this.updateMedia(true);
    for (const listener of this.listeners) listener();
  };
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private set(patch: Partial<PlayerSnapshot>) {
    const old = this.snapshot;
    if (Object.entries(patch).every(([key, value]) => Object.is(old[key as keyof PlayerSnapshot], value))) return;
    this.snapshot = { ...old, ...patch };
    for (const listener of this.listeners) listener();
  }

  private unlock() {
    if (!this.deckPair) {
      try { this.graph = new AudioGraph(this.settings); } catch { this.graph = undefined; }
      const handlers = {
        ended: (deck: Deck) => { if (deck === this.active && !deck.media.error) void this.advance(true); },
        error: (deck: Deck) => { if (deck === this.active) this.recover(deck); },
        playing: (deck: Deck) => { if (deck === this.active) { this.bufferSince = 0; this.set({ buffering: false }); } },
      };
      this.deckPair = [new Deck(this.graph, handlers), new Deck(this.graph, handlers)];
      this.timer = setInterval(this.tick, 220);
      this.mediaActions();
      if (this.graph) void this.graph.initPitch().then(supported => {
        this.canShift = supported;
        this.set({ pitch: supported && this.snapshot.dsp });
        this.synchronizeSettings();
      });
      else this.set({ pitch: false, dsp: false });
    }
    void this.graph?.unlock().catch(() => undefined);
    this.synchronizeSettings();
  }

  frame = () => this.graph && this.snapshot.playing && this.snapshot.dsp ? this.graph.read() : idleFrame;

  update(settings: AudioSettings, sources: CatalogSources) {
    const changedRules = this.sources.blockedCreators !== sources.blockedCreators;
    this.settings = settings;
    this.sources = sources;
    if (changedRules) this.applyCreatorBlocks();
    this.graph?.update(settings);
    this.synchronizeSettings();
  }

  private allows = (track: Track) => track.streams.some(isSupportedStream) && !isBlockedTrack(track, this.sources.blockedCreators);

  private applyCreatorBlocks() {
    const { current, queue, index } = this.snapshot;
    this.unshuffled = this.unshuffled.filter(this.allows);
    if (this.retiring?.current && !this.allows(this.retiring.current)) this.endFade();
    const remaining = queue.filter(this.allows);
    if (remaining.length === queue.length) return;
    this.discardPreload();
    if (this.allows(current)) {
      this.set({ queue: remaining, index: queue.slice(0, index).filter(this.allows).length });
      this.preload();
      return;
    }
    this.pause();
    this.revision++;
    this.active?.clear();
    this.active = undefined;
    this.ending = false;
    const next = queue.slice(index + 1).find(this.allows) || remaining[0] || originals[0];
    const allowedQueue = remaining.length ? remaining : originals;
    if (!this.unshuffled.length) this.unshuffled = allowedQueue;
    this.set({ queue: allowedQueue, index: allowedQueue.indexOf(next), current: next, position: 0,
      duration: next.duration || 0, error: undefined, source: undefined });
    this.updateMedia(true);
  }

  private synchronizeSettings() {
    const volume = this.settings.muted ? 0 : clamp(this.settings.volume * this.sleepLevel, 0, 1);
    this.graph?.volume(volume);
    this.active?.apply(this.settings, this.canShift, volume);
    this.retiring?.apply(this.settings, this.canShift, volume);
  }

  activateEffects() { this.unlock(); }

  play(tracks: Track[], index = 0) {
    const track = tracks[index];
    if (!track || !this.allows(track)) return;
    this.unlock();
    this.suggestionRequest?.abort();
    this.suggestionRequest = undefined;
    this.suggestedFor.clear();
    this.set({ suggestedIds: [] });
    this.onTrackSelected?.();
    const allowed = tracks.filter(this.allows).map(track => supportedTrack(track)!);
    const at = tracks.slice(0, index).filter(this.allows).length;
    this.unshuffled = allowed;
    const ordered = this.snapshot.shuffle ? this.shuffled(allowed, at) : allowed;
    void this.select(ordered, at);
  }

  private otherDeck() { return this.deckPair![this.active === this.deckPair![0] ? 1 : 0]; }

  private discardPreload(except?: Deck) {
    if (this.prepared) {
      if (this.prepared.expires) clearTimeout(this.prepared.expires);
      if (this.prepared.deck !== except) this.prepared.deck.clear();
    }
    this.prepared = undefined;
  }

  private endFade() {
    if (this.fading) clearTimeout(this.fading);
    this.fading = undefined;
    this.retiring?.clear();
    this.retiring = undefined;
    this.active?.setLevel(1);
  }

  private async select(queue: Track[], index: number, { offset = 0, excluded }: SelectionOptions = {}) {
    const track = queue[index];
    if (!track || !this.allows(track)) return;
    const ticket = ++this.revision;
    this.flush();
    this.endFade();
    const cached = this.prepared?.id === track.id && !excluded ? this.prepared : undefined;
    const next = cached?.deck || this.otherDeck();
    this.discardPreload(cached?.deck);
    this.starting?.clear();
    this.starting = next;
    this.active?.clear();
    this.active = undefined;
    this.ending = false;
    this.bufferSince = 0;
    this.failed = excluded || new Set();
    this.set({ queue, current: track, index, position: offset, duration: track.live ? 0 : track.duration || 0,
      playing: false, loading: true, buffering: false, error: undefined, source: undefined });
    try {
      const loaded = await cached?.promise;
      if (ticket !== this.revision) return;
      const start = (deck: Deck) => {
        if (ticket !== this.revision) throw new DOMException('Cancelled', 'AbortError');
        if (offset > 0 && Number.isFinite(deck.media.duration)) {
          deck.media.currentTime = clamp(offset, 0, deck.media.duration);
        }
        deck.setLevel(1);
        this.graph?.reset();
        const volume = this.settings.muted ? 0 : clamp(this.settings.volume * this.sleepLevel, 0, 1);
        deck.apply(this.settings, this.canShift, volume);
        return deck.media.play();
      };
      if (loaded?.fresh) {
        try { await next.startPrepared(start); } catch (error) {
          if (!track.live || ticket !== this.revision || error instanceof DOMException && error.name === 'NotAllowedError') throw error;
          next.rejectRadioUrl(this.failed);
          await next.prepare(track, this.sources, false, this.failed, start);
        }
      } else await next.prepare(track, this.sources, false, this.failed, start);
      if (ticket !== this.revision) return;
      this.starting = undefined;
      this.active = next;
      this.synchronizeSettings();
      this.started(next, track);
    } catch (error) {
      if (this.revision !== ticket) return;
      this.starting = undefined;
      const refused = error instanceof DOMException && error.name === 'NotAllowedError';
      next.clear();
      this.set({ playing: false, loading: false, buffering: false,
        error: refused ? 'Press Play to start this track.' : error instanceof Error ? error.message : 'This track could not be played.' });
      this.updateMedia();
    }
  }

  private started(deck: Deck, track: Track) {
    this.lastPositionUpdate = performance.now();
    this.listenTick = this.lastPositionUpdate;
    this.set({
      playing: true, loading: false, buffering: false, error: undefined,
      dsp: deck.dsp, pitch: this.canShift && deck.dsp, source: deck.provider,
      position: deck.media.currentTime || 0, duration: Number.isFinite(deck.media.duration) ? deck.media.duration : 0,
    });
    this.onHeard?.(track);
    this.updateMedia(true);
    this.preload();
    this.suggest();
  }

  private recover(deck: Deck, reason?: string) {
    if (!this.snapshot.playing || this.snapshot.loading) return;
    const { queue, index } = this.snapshot;
    const position = this.getPosition();
    if (deck.key) this.failed.add(deck.key);
    deck.rejectRadioUrl(this.failed);
    if (this.failed.size > 7) {
      this.pause();
      this.set({ error: reason || 'The stream stopped responding.' });
      return;
    }
    void this.select(queue, index, { offset: position, excluded: this.failed });
  }

  private preload() {
    if (!this.active || this.retiring || !this.snapshot.playing) return;
    const index = this.nextIndex(false);
    const track = this.snapshot.queue[index];
    if (!track || !this.allows(track) || index === this.snapshot.index) { this.discardPreload(); return; }
    if (this.prepared?.id === track.id) return;
    this.discardPreload();
    const deck = this.otherDeck();
    const prepared: Prepared = { deck, id: track.id, promise: deck.prepare(track, this.sources, true).catch(() => undefined) };
    this.prepared = prepared;
    if (track.live) prepared.expires = setTimeout(() => {
      if (this.prepared === prepared) this.discardPreload();
    }, 10000);
  }

  private suggest() {
    const { queue, index, current, repeat, playing } = this.snapshot;
    if (!this.loadSuggestions || !playing || repeat !== 'off' || current.live || queue.length - index > 3 ||
      this.suggestedFor.has(current.id)) return;
    this.suggestionRequest?.abort();
    const request = new AbortController();
    this.suggestionRequest = request;
    this.suggestedFor.add(current.id);
    void this.loadSuggestions(current, this.sources, request.signal).then(rows => {
      const active = this.snapshot;
      if (request.signal.aborted || active.current.id !== current.id || active.repeat !== 'off' || active.queue.length - active.index > 3) return;
      const key = (track: Track) => matchText(track.artist) + '|' + matchText(track.title);
      const existing = new Set(active.queue.map(key));
      const next: Track[] = [];
      for (const track of rows) {
        if (!this.allows(track) || existing.has(key(track))) continue;
        next.push(track);
        existing.add(key(track));
        if (next.length === 5) break;
      }
      if (next.length) {
        this.unshuffled = [...this.unshuffled, ...next];
        this.set({ queue: [...active.queue, ...next], suggestedIds: [...active.suggestedIds, ...next.map(track => track.id)] });
        this.preload();
        if (!this.snapshot.playing && this.active?.media.ended && this.snapshot.current.id === current.id) void this.advance(true);
      }
    }).catch(() => undefined);
  }

  private nextIndex(natural: boolean) {
    const { index, queue, repeat } = this.snapshot;
    if (natural && repeat === 'one') return index;
    if (index + 1 < queue.length) return index + 1;
    return repeat === 'all' ? 0 : -1;
  }

  private async advance(natural = false) {
    if (natural && this.ending) return;
    const { queue, index } = this.snapshot;
    const target = this.nextIndex(natural);
    if (target < 0) {
      if (natural) this.pause();
      return;
    }
    if (natural && target === index && this.active) {
      this.seek(0);
      void this.active.media.play().catch(() => this.pause());
      return;
    }
    this.ending = true;
    if (natural && this.prepared?.deck.fresh && this.prepared.id === queue[target]?.id && this.active && this.snapshot.playing) {
      await this.transition(target, 0);
    } else {
      void this.select(queue, target);
    }
  }

  private async transition(index: number, seconds: number) {
    const outgoing = this.active;
    const incoming = this.prepared?.deck;
    const track = this.snapshot.queue[index];
    if (!outgoing || !incoming?.fresh || !track || this.prepared?.id !== track.id || !this.allows(track) || !this.snapshot.playing) { this.ending = false; return; }
    const ticket = this.revision;
    this.ending = true;
    incoming.setLevel(seconds ? 0 : 1);
    incoming.apply(this.settings, this.canShift, this.settings.muted ? 0 : this.settings.volume * this.sleepLevel);
    try { await incoming.media.play(); } catch {
      if (ticket !== this.revision) return;
      this.discardPreload();
      this.ending = false;
      if (outgoing.media.ended) void this.select(this.snapshot.queue, index);
      return;
    }
    const queuedIndex = this.snapshot.queue[index] === track ? index : this.snapshot.queue.indexOf(track);
    if (ticket !== this.revision || !this.snapshot.playing || !this.allows(track) || queuedIndex < 0 || this.prepared?.id !== track.id) {
      if (incoming !== this.active && this.prepared?.deck === incoming && this.prepared.id === track.id) incoming.media.pause();
      if (ticket === this.revision) this.ending = false;
      return;
    }
    this.flush();
    this.discardPreload(incoming);
    this.retiring = outgoing;
    this.active = incoming;
    this.failed = new Set();
    this.graph?.reset();
    if (seconds && incoming.gain && outgoing.gain) {
      const at = incoming.gain.context.currentTime + .01;
      incoming.gain.gain.setValueCurveAtTime(curve(true), at, seconds);
      outgoing.gain.gain.setValueCurveAtTime(curve(false), at, seconds);
      this.fading = setTimeout(() => {
        this.endFade();
        this.preload();
      }, seconds * 1000 + 60);
    } else {
      this.endFade();
    }
    this.set({ current: track, index: queuedIndex });
    this.started(incoming, track);
    this.ending = false;
  }

  private tick = () => {
    const { sleepUntil, playing, loading } = this.snapshot;
    const now = Date.now();
    if (sleepUntil) {
      const left = sleepUntil - now;
      this.sleepLevel = clamp(left / (this.fadeSeconds * 1000), 0, 1);
      this.synchronizeSettings();
      if (left <= 0) {
        this.pause();
        if (Object.values(this.settings.ambient).some(Boolean)) {
          this.update({ ...this.settings, ambient: {} }, this.sources);
          this.onSleep?.();
        }
        this.setSleep(0);
        return;
      }
    }
    const deck = this.active;
    if (!deck || loading || !playing) return;
    const media = deck.media;
    const position = media.currentTime;
    const duration = Number.isFinite(media.duration) ? media.duration : 0;
    const clock = performance.now();
    const buffering = media.readyState < 3 && !media.ended;
    if (clock - this.lastPositionUpdate >= 1000) {
      this.lastPositionUpdate = clock;
      this.set({ position: this.getPosition(), duration, buffering });
    } else this.set({ duration, buffering });
    if (buffering) {
      if (!this.bufferSince) this.bufferSince = clock;
      if (clock - this.bufferSince > 18000) { this.recover(deck, 'The stream did not buffer within 18 seconds.'); return; }
    } else {
      this.bufferSince = 0;
      if (!media.paused && this.listenTick && position > 0) this.listenSeconds += Math.min(1.5, (clock - this.listenTick) / 1000);
      if (this.listenSeconds >= 10) this.flush();
    }
    this.listenTick = clock;
    if (deck.dsp) this.graph?.read();
    if (this.ending || !duration || position <= .4 || this.retiring || !this.settings.crossfade) return;
    const candidate = this.prepared?.deck;
    const remaining = (duration - position) / (media.playbackRate || 1);
    if (candidate?.fresh && !candidate.current?.live && candidate.dsp && deck.dsp && remaining > .18 && remaining < this.settings.crossfade) {
      const next = this.nextIndex(true);
      if (next >= 0 && next !== this.snapshot.index && candidate.current?.id === this.snapshot.queue[next]?.id) {
        void this.transition(next, Math.min(remaining, (candidate.media.duration || 20) * .45));
      }
    }
  };

  private flush() {
    if (this.listenSeconds > 0) this.onListen?.(this.listenSeconds, this.snapshot.current);
    this.listenSeconds = 0;
    this.listenTick = 0;
  }

  pause = () => {
    this.flush();
    if (this.snapshot.loading) {
      ++this.revision;
      this.discardPreload();
      for (const deck of this.deckPair || []) deck.clear();
      this.starting = undefined;
      this.active = undefined;
      this.ending = false;
    }
    this.endFade();
    this.active?.media.pause();
    this.set({ playing: false, loading: false, buffering: false, position: this.getPosition() });
    this.updateMedia();
  };

  resume = () => {
    if (this.snapshot.playing || this.snapshot.loading) return;
    this.unlock();
    if (!this.active?.fresh) {
      void this.select(this.snapshot.queue, this.snapshot.index, { offset: this.getPosition() });
      return;
    }
    const deck = this.active;
    if (deck.media.ended) this.seek(0);
    void deck.media.play().then(() => {
      if (deck === this.active) this.started(deck, this.snapshot.current);
    }).catch(() => {
      if (deck === this.active) this.set({ error: 'Press Play to try again.' });
    });
  };

  toggle = () => { if (this.snapshot.playing || this.snapshot.loading) this.pause(); else this.resume(); };
  seek = (at: number) => {
    if (this.snapshot.current.live || !Number.isFinite(at)) return;
    this.endFade();
    const media = this.active?.media;
    const position = clamp(at, 0, media?.duration || this.snapshot.duration || 0);
    if (media && Number.isFinite(media.duration)) media.currentTime = position;
    this.set({ position });
    this.preload();
    this.updateMedia();
  };
  previous = () => {
    this.unlock();
    if (this.getPosition() > 4) { this.seek(0); return; }
    const { queue, index, repeat } = this.snapshot;
    void this.select(queue, index > 0 ? index - 1 : repeat === 'all' ? queue.length - 1 : 0);
  };
  next = () => { this.unlock(); void this.advance(); };
  jump = (index: number) => {
    const track = this.snapshot.queue[index];
    if (!track || !this.allows(track)) return;
    this.unlock();
    void this.select(this.snapshot.queue, index);
  };

  enqueue(entry: Track) {
    const track = supportedTrack(entry);
    if (!track || !this.allows(track)) return;
    this.unshuffled = [...this.unshuffled, track];
    this.set({ queue: [...this.snapshot.queue, track] });
    this.preload();
  }

  remove(index: number) {
    const { queue, index: activeIndex } = this.snapshot;
    if (index === activeIndex || !queue[index]) return;
    const originalIndex = this.unshuffled.indexOf(queue[index]);
    this.unshuffled = this.unshuffled.filter((_, i) => i !== originalIndex);
    this.discardPreload();
    this.set({ queue: queue.filter((_, i) => i !== index), index: index < activeIndex ? activeIndex - 1 : activeIndex,
      suggestedIds: this.snapshot.suggestedIds.filter(id => id !== queue[index].id) });
    this.preload();
    this.suggest();
  }

  private shuffled(tracks: Track[], index: number) {
    const output = [...tracks];
    for (let i = output.length - 1; i > index + 1; i--) {
      const j = index + 1 + Math.floor(Math.random() * (i - index));
      [output[i], output[j]] = [output[j], output[i]];
    }
    return output;
  }

  shuffle = () => {
    const { queue, current, index, shuffle } = this.snapshot;
    this.discardPreload();
    const sorted = shuffle ? this.unshuffled : this.shuffled(queue, index);
    this.set({ shuffle: !shuffle, queue: sorted, index: shuffle ? Math.max(0, sorted.indexOf(current)) : index });
    this.preload();
  };

  cycleRepeat = () => {
    const repeat = this.snapshot.repeat === 'off' ? 'all' : this.snapshot.repeat === 'all' ? 'one' : 'off';
    this.discardPreload();
    this.set({ repeat });
    this.preload();
    this.suggest();
  };

  setSleep(minutes: number, fadeSeconds = 30) {
    if (minutes > 0) this.unlock();
    this.fadeSeconds = fadeSeconds;
    this.sleepLevel = 1;
    this.set({ sleepUntil: minutes ? Date.now() + minutes * 60000 : 0 });
    this.synchronizeSettings();
  }

  private mediaActions() {
    if (!navigator.mediaSession) return;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', this.resume], ['pause', this.pause], ['stop', this.pause], ['nexttrack', this.next], ['previoustrack', this.previous],
      ['seekto', action => this.seek(action.seekTime || 0)],
      ['seekbackward', action => this.seek(this.getPosition() - (action.seekOffset || 10))],
      ['seekforward', action => this.seek(this.getPosition() + (action.seekOffset || 10))],
    ];
    for (const [action, handler] of handlers) {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* device does not expose this action */ }
    }
    window.addEventListener('pagehide', () => this.flush());
  }

  private updateMedia(updateTrack = false) {
    const session = navigator.mediaSession;
    if (!session) return;
    const { current, playing, duration, position } = this.snapshot;
    if (updateTrack && typeof MediaMetadata === 'function') {
      const cover = this.getArtwork();
      session.metadata = new MediaMetadata({
        title: current.title, artist: current.artist, album: current.album,
        artwork: [{ src: new URL(cover, location.href).href }],
      });
    }
    session.playbackState = playing ? 'playing' : 'paused';
    if (!current.live && duration > 0 && Number.isFinite(duration)) {
      try { session.setPositionState({ duration, position: clamp(position, 0, duration), playbackRate: this.settings.speed }); } catch { /* optional API */ }
    } else {
      try { session.setPositionState(); } catch { /* optional API */ }
    }
  }
}
export const player = new SeraphonPlayer();
