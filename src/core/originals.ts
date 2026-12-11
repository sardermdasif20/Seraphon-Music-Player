import type { Track } from './model';

const tracksInfo: [id: string, title: string, genre: string, mood: string, bpm: number, duration: number][] = [
  ['event-horizon', 'Event Horizon', 'Ambient', 'Dreamy', 76, 101],
  ['velvet-circuit', 'Velvet Circuit', 'Synthwave', 'Energized', 108, 107],
  ['halflight', 'Halflight', 'Lo-Fi', 'Calm', 84, 92],
  ['hollow-saints', 'Hollow Saints', 'Dungeon Synth', 'Atmospheric', 66, 102],
  ['blue-static', 'Blue Static', 'Electronic', 'Energized', 124, 93],
  ['vesper-tide', 'Vesper Tide', 'Ambient', 'Dreamy', 72, 100],
];

export const originals: Track[] = tracksInfo.map(([id, title, genre, mood, bpm, duration]) => ({
  id: 'seraphon:' + id, title, artist: 'Seraphon', album: 'Afterglow', duration, artwork: '/art/' + id + '.webp',
  genre, mood, bpm, tags: [genre, mood], original: true, instrumental: true, license: 'Seraphon Originals',
  streams: [{ provider: 'seraphon', url: '/music/' + id + '.mp3', downloadUrl: '/music/' + id + '.mp3' }],
}));

export type Mix = { id: string; title: string; summary: string; artwork: string; tracks: Track[] };

export const afterglow: Mix = {
  id: 'afterglow', title: 'Afterglow', summary: 'Slow-burning synths and weightless textures for the late hours.',
  artwork: '/art/afterglow.webp', tracks: originals,
};

export const mixes: Mix[] = [
  { id: 'midnight-drive', title: 'Midnight Drive', summary: 'Synthwave · Electronic', artwork: '/art/midnight-drive.webp', tracks: [originals[1], originals[4], originals[0]] },
  { id: 'soft-focus', title: 'Soft Focus', summary: 'Lo-fi · Ambient', artwork: '/art/soft-focus.webp', tracks: [originals[2], originals[5], originals[0]] },
  { id: 'hollow-realms', title: 'Hollow Realms', summary: 'Dungeon Synth · Dark Ambient', artwork: '/art/hollow-realms.webp', tracks: [originals[3], originals[5], originals[0]] },
  { id: 'cosmic-drift', title: 'Cosmic Drift', summary: 'Space Ambient · Downtempo', artwork: '/art/cosmic-drift.webp', tracks: [originals[5], originals[0], originals[2]] },
];
