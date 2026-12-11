import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Track, Playlist } from './model';
import { defaultJamendoId } from './catalog';
import { creatorKey, hasBlockedCreator, isBlockedTrack } from './content-policy';
import { indexedState } from './storage';
import { defaultTheme, type Theme } from './themes';
import { albumKey, defaultProfile, type FavoriteAlbum, type ListenerProfile } from './profile';

export const equalizer = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const eqPresets: Record<string, number[]> = {
  Flat: [0,0,0,0,0,0,0,0,0,0], 'Bass Boost': [8,7,5,3,1,0,-1,-1,0,1],
  Cathedral: [-3,-2,0,3,4,3,0,-1,-2,-2], Vaporwave: [3,4,3,1,0,-1,-1,2,3,2],
};
export const ambiences = ['Rain', 'Fireplace', 'Café chatter', 'Vinyl crackle', 'Deep space'] as const;
export type Ambience = (typeof ambiences)[number];
export type EqBand = { frequency: number; gain: number; q: number };
export type AudioSettings = {
  eq: EqBand[]; preset: string; crossfade: number; speed: number; pitch: number; pan: number;
  spatial: boolean; reverb: boolean; reverbMix: number; volume: number; muted: boolean;
  ambient: Partial<Record<Ambience, number>>;
};
export const defaultAudio: AudioSettings = {
  eq: equalizer.map(frequency => ({ frequency, gain: 0, q: 1.4 })), preset: 'Flat', crossfade: 3, speed: 1, pitch: 0,
  pan: 0, spatial: false, reverb: false, reverbMix: .34, volume: .8, muted: false, ambient: {},
};

type Stats = { seconds: number; days: Record<string, number>; genres: Record<string, number>; themes: Record<string, number>; moods: Record<string, number> };
type UserState = {
  themeId: string; custom: Theme[]; auto: boolean; weather: boolean; jamendoId: string; crt: boolean;
  liked: Track[]; recent: Track[]; offline: Track[]; local: Track[]; playlists: Playlist[];
  settings: AudioSettings; stats: Stats;
  blockedCreators: string[]; showOnlineArtwork: boolean;
  loved: Track[]; favoriteAlbums: FavoriteAlbum[]; profile: ListenerProfile; searchHistory: string[];
  uiScale: number; oneHand: boolean;
};
type AppState = UserState & {
  preferTheme(id: string): void;
  addTheme(theme: Theme): void;
  setAuto(value: boolean): void;
  setWeather(value: boolean): void;
  setJamendo(id: string): void;
  setShowOnlineArtwork(value: boolean): void;
  blockCreator(name: string): boolean;
  unblockCreator(name: string): void;
  setCrt(value: boolean): void;
  toggleLike(track: Track): boolean;
  toggleLove(track: Track): void;
  toggleAlbum(album: FavoriteAlbum): void;
  setProfile(profile: ListenerProfile): void;
  rememberSearch(phrase: string): void;
  setUiScale(value: number): void;
  setOneHand(value: boolean): void;
  hear(track: Track): void;
  keep(track: Track): void;
  unkeep(id: string): void;
  addLocal(track: Track): void;
  removeLocal(id: string): void;
  newPlaylist(name: string): string;
  renamePlaylist(id: string, name: string): void;
  deletePlaylist(id: string): void;
  addToPlaylist(id: string, tracks: Track[]): void;
  removeFromPlaylist(id: string, trackId: string): void;
  setAudio(settings: Partial<AudioSettings>): void;
  addListening(seconds: number, track: Track, theme: Theme): void;
};

const newStats: Stats = { seconds: 0, days: {}, genres: {}, themes: {}, moods: {} };
const prepend = (tracks: Track[], track: Track) => [track, ...tracks.filter(item => item.id !== track.id)];
const without = (tracks: Track[], id: string) => tracks.filter(track => track.id !== id);
const numberFor = (record: Record<string, number>, key: string, seconds: number) => ({ ...record, [key]: (Object.hasOwn(record, key) ? record[key] : 0) + seconds });
export const dateKey = (date: Date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');

export const useUser = create<AppState>()(persist((set, get) => ({
  themeId: defaultTheme.id, custom: [], auto: true, weather: false, jamendoId: defaultJamendoId, crt: false,
  liked: [], recent: [], offline: [], local: [], playlists: [], settings: defaultAudio, stats: newStats, blockedCreators: [], showOnlineArtwork: true,
  loved: [], favoriteAlbums: [], profile: defaultProfile, searchHistory: [], uiScale: 100, oneHand: false,
  preferTheme: themeId => set({ themeId, auto: false }),
  addTheme: theme => set(state => ({ custom: [theme, ...state.custom.filter(item => item.id !== theme.id)], themeId: theme.id, auto: false })),
  setAuto: auto => set({ auto }),
  setWeather: weather => set({ weather }),
  setJamendo: jamendoId => set({ jamendoId }),
  setShowOnlineArtwork: showOnlineArtwork => set({ showOnlineArtwork }),
  blockCreator: name => {
    const label = name.trim().slice(0, 160);
    const blocked = get().blockedCreators;
    if (!creatorKey(label) || hasBlockedCreator([label], blocked)) return false;
    set({ blockedCreators: [...blocked, label] });
    return true;
  },
  unblockCreator: name => set(state => ({ blockedCreators: state.blockedCreators.filter(item => item !== name) })),
  setCrt: crt => set({ crt }),
  toggleLike: track => {
    const liked = get().liked;
    const exists = liked.some(item => item.id === track.id);
    set({ liked: exists ? without(liked, track.id) : prepend(liked, track) });
    return !exists;
  },
  toggleLove: track => set(state => ({
    loved: state.loved.some(item => item.id === track.id) ? without(state.loved, track.id) : prepend(state.loved, track),
  })),
  toggleAlbum: album => set(state => {
    const key = albumKey(album);
    const existing = state.favoriteAlbums.filter(item => albumKey(item) !== key);
    return { favoriteAlbums: existing.length === state.favoriteAlbums.length ? [album, ...existing] : existing };
  }),
  setProfile: profile => set({ profile }),
  rememberSearch: value => {
    const phrase = value.trim().slice(0, 120);
    if (phrase) set(state => ({ searchHistory: [phrase, ...state.searchHistory.filter(old => old.toLowerCase() !== phrase.toLowerCase())].slice(0, 24) }));
  },
  setUiScale: value => {
    if (Number.isFinite(value)) set({ uiScale: Math.min(150, Math.max(75, Math.round(value))) });
  },
  setOneHand: oneHand => set({ oneHand }),
  hear: track => set(state => ({ recent: prepend(state.recent, track).slice(0, 200) })),
  keep: track => set(state => ({ offline: prepend(state.offline, track) })),
  unkeep: id => set(state => ({ offline: without(state.offline, id) })),
  addLocal: track => set(state => ({ local: prepend(state.local, track) })),
  removeLocal: id => set(state => ({
    local: without(state.local, id), recent: without(state.recent, id), liked: without(state.liked, id), loved: without(state.loved, id),
    favoriteAlbums: state.favoriteAlbums.map(album => ({ ...album, tracks: album.tracks && without(album.tracks, id) })),
    playlists: state.playlists.map(item => ({ ...item, tracks: without(item.tracks, id) })),
  })),
  newPlaylist: name => {
    const id = crypto.randomUUID();
    set(state => ({ playlists: [...state.playlists, { id, name, tracks: [] }] }));
    return id;
  },
  renamePlaylist: (id, name) => set(state => ({ playlists: state.playlists.map(item => item.id === id ? { ...item, name } : item) })),
  deletePlaylist: id => set(state => ({ playlists: state.playlists.filter(item => item.id !== id) })),
  addToPlaylist: (id, tracks) => set(state => ({
    playlists: state.playlists.map(item => {
      if (item.id !== id) return item;
      const unique = new Map(item.tracks.map(track => [track.id, track]));
      for (const track of tracks) if (!unique.has(track.id)) unique.set(track.id, track);
      return { ...item, tracks: [...unique.values()] };
    }),
  })),
  removeFromPlaylist: (id, trackId) => set(state => ({
    playlists: state.playlists.map(item => item.id === id ? { ...item, tracks: without(item.tracks, trackId) } : item),
  })),
  setAudio: patch => set(state => ({ settings: { ...state.settings, ...patch } })),
  addListening: (seconds, track, theme) => set(({stats}) => ({
    stats: {
      seconds: stats.seconds + seconds,
      days: numberFor(stats.days, dateKey(new Date()), seconds),
      genres: numberFor(stats.genres, track.genre || (track.live ? 'Live radio' : 'Unspecified'), seconds),
      themes: numberFor(stats.themes, theme.name, seconds),
      moods: numberFor(stats.moods, track.mood || 'Unspecified', seconds),
    },
  })),
}), {
  name: 'preferences', storage: indexedState<UserState>(), skipHydration: true, version: 1,
  migrate: stored => ({ ...(stored as UserState), showOnlineArtwork: true }),
  partialize: state => ({
    themeId: state.themeId, custom: state.custom, auto: state.auto, weather: state.weather, jamendoId: state.jamendoId, crt: state.crt,
    liked: state.liked, recent: state.recent, offline: state.offline, local: state.local, playlists: state.playlists,
    settings: state.settings, stats: state.stats,
    blockedCreators: state.blockedCreators, showOnlineArtwork: state.showOnlineArtwork,
    loved: state.loved, favoriteAlbums: state.favoriteAlbums, profile: state.profile, searchHistory: state.searchHistory,
    uiScale: state.uiScale, oneHand: state.oneHand,
  }),
}));
