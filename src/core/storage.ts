import { createStore, del, get, set } from 'idb-keyval';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PersistStorage } from 'zustand/middleware';
import type { Track } from './model';

const store = () => createStore('seraphon', 'library');
let database: ReturnType<typeof store> | undefined;
const db = () => database ??= store();
const audioKey = (id: string) => 'audio/' + id;

export function indexedState<T>(): PersistStorage<T> {
  return {
    async getItem(name) { try { return await get(name, db()) ?? null; } catch { return null; } },
    async setItem(name, value) { try { await set(name, value, db()); } catch { /* playback can continue in memory */ } },
    async removeItem(name) { try { await del(name, db()); } catch { /* storage unavailable */ } },
  };
}

const audioReads = new Map<string, Promise<Blob | undefined>>();
export function storedAudio(id: string) {
  const cached = audioReads.get(id);
  const read = cached ?? get<Blob>(audioKey(id), db()).catch(() => undefined).then(value => {
    if (!value && audioReads.get(id) === read) audioReads.delete(id);
    return value;
  });
  audioReads.delete(id);
  audioReads.set(id, read);
  if (audioReads.size > 6) audioReads.delete(audioReads.keys().next().value!);
  return read;
}
export async function removeAudio(id: string) {
  audioReads.delete(id);
  await del(audioKey(id), db());
  audioReads.delete(id);
}

export async function cacheAudio(track: Track) {
  if (track.live || track.streams.every(stream => stream.preview)) throw new Error('Offline audio requires a full track with downloads enabled.');
  const urls = track.streams.flatMap(stream => stream.downloadUrl ? [stream.downloadUrl] : []);
  if (!urls.length) throw new Error('This provider has not enabled downloads for this track.');
  for (const url of urls) {
    const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(90000) }).catch(() => null);
    if (!response?.ok) continue;
    const type = response.headers.get('content-type')?.toLowerCase() || '';
    if (type.includes('json') || type.includes('text/')) continue;
    const audio = await response.blob();
    if (audio.size < 256) continue;
    await set(audioKey(track.id), audio, db());
    audioReads.delete(track.id);
    return;
  }
  throw new Error('The enabled download could not be saved.');
}

export function acceptsAudio(file: Pick<File, 'name' | 'type'>) {
  return /\.(mp3|flac|wav|wave|ogg|oga|opus|m4a|aac|aif|aiff)$/i.test(file.name) || /^(audio\/|application\/ogg)/i.test(file.type);
}

function embeddedCover(bytes: Uint8Array, type: string) {
  return new Promise<string | undefined>(resolve => {
    if (!/^image\/(jpeg|png|webp|gif|bmp)$/i.test(type)) return resolve(undefined);
    const image = new Image();
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const factor = Math.min(1, 600 / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * factor));
        canvas.height = Math.max(1, Math.round(image.height * factor));
        const context = canvas.getContext('2d');
        if (!context) return resolve(undefined);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', .84));
      } catch {
        resolve(undefined);
      } finally { URL.revokeObjectURL(url); }
    };
    image.onerror = () => { URL.revokeObjectURL(url); resolve(undefined); };
    image.src = url;
  });
}

export async function importTrack(file: File): Promise<Track> {
  if (!acceptsAudio(file) || !file.size) throw new Error('Choose a supported audio file.');
  const sample = new Blob([file.slice(0, 65536), file.slice(-65536), new TextEncoder().encode(String(file.size))]);
  const digest = await crypto.subtle.digest('SHA-256', await sample.arrayBuffer());
  const id = 'local:' + Array.from(new Uint8Array(digest).slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
  const track: Track = {
    id, title: file.name.replace(/\.[^.]+$/, ''), artist: 'Unknown artist', streams: [{ provider: 'local', id }],
  };
  try {
    const { parseBlob, selectCover } = await import('music-metadata');
    const metadata = await parseBlob(file, { duration: true });
    const { title, artist, artists, album, genre, bpm, picture, isrc } = metadata.common;
    track.title = title || track.title;
    track.artist = artist || artists?.join(', ') || track.artist;
    track.album = album;
    track.genre = genre?.[0];
    track.tags = genre;
    track.bpm = bpm;
    track.isrc = isrc?.[0];
    track.duration = metadata.format.duration;
    track.bitRate = metadata.format.bitrate ? Math.round(metadata.format.bitrate / 1000) : undefined;
    track.codec = metadata.format.codec;
    const cover = selectCover(picture || []);
    if (cover) track.artwork = await embeddedCover(cover.data, cover.format);
  } catch {
    // Files without tags still play from the stored blob.
  }
  await set(audioKey(id), file, db());
  audioReads.delete(id);
  return track;
}

type FolderItem = { id: string; name: string; mime?: string };
const nativeFolder = registerPlugin<{
  pick(): Promise<{ files: FolderItem[] }>;
  stage(options: { id: string }): Promise<{ path: string }>;
  release(options: { id: string }): Promise<void>;
}>('FolderImport');

export async function* nativeFolderFiles() {
  const { files } = await nativeFolder.pick();
  for (const item of files) {
    try {
      const { path } = await nativeFolder.stage({ id: item.id });
      const response = await fetch(Capacitor.convertFileSrc(path));
      if (!response.ok) throw new Error('The selected audio could not be read.');
      yield new File([await response.blob()], item.name, { type: item.mime || '' });
    } catch {
      yield null;
    } finally { await nativeFolder.release({ id: item.id }).catch(() => undefined); }
  }
}

function readEntry(entry: FileSystemFileEntry) {
  return new Promise<File>((resolve, reject) => entry.file(resolve, reject));
}

async function* walk(entry: FileSystemEntry): AsyncGenerator<File> {
  if (entry.isFile) { yield await readEntry(entry as FileSystemFileEntry); return; }
  if (!entry.isDirectory) return;
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) break;
    for (const child of batch) yield* walk(child);
  }
}

export async function* droppedFiles(transfer: DataTransfer): AsyncGenerator<File> {
  const entries = Array.from(transfer.items).flatMap(item => item.webkitGetAsEntry?.() || []);
  const files = Array.from(transfer.files);
  if (entries.length) {
    for (const entry of entries) yield* walk(entry);
  } else {
    yield* files;
  }
}
