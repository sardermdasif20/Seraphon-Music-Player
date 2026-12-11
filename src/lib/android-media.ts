import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { useUser } from '@/core/state';

type MediaCommand = { action: 'play' | 'pause' | 'toggle' | 'next' | 'previous' | 'seek'; position?: number };
type DeviceVolume = { volume: number; raise?: boolean };
export type MediaState = {
  title: string; artist: string; album?: string; cover: string; duration: number; position: number;
  speed: number; phase: 'playing' | 'paused' | 'buffering';
};

interface AndroidMediaPlugin {
  sync(state: MediaState): Promise<void>;
  getVolume(): Promise<DeviceVolume>;
  setVolume(options: { volume: number }): Promise<DeviceVolume>;
  addListener(event: 'command', listener: (command: MediaCommand) => void): Promise<PluginListenerHandle>;
  addListener(event: 'volume', listener: (event: DeviceVolume) => void): Promise<PluginListenerHandle>;
}

export const AndroidMedia = registerPlugin<AndroidMediaPlugin>('AndroidMedia');
export function androidMediaAvailable() {
  return Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('AndroidMedia');
}

export function applyDeviceVolume(event: DeviceVolume) {
  if (!Number.isFinite(event.volume)) return;
  const { settings, setAudio } = useUser.getState();
  const gain = Math.max(0, Math.min(1, event.volume));
  if (gain !== settings.volume || event.raise && settings.muted) setAudio({ volume: gain, ...(event.raise && { muted: false }) });
}

let volumeRevision = 0;
export function setPlayerVolume(volume: number) {
  useUser.getState().setAudio({ volume, muted: false });
  if (!androidMediaAvailable()) return;
  const ticket = ++volumeRevision;
  void AndroidMedia.setVolume({ volume }).then(result => {
    if (ticket === volumeRevision) applyDeviceVolume(result);
  }).catch(() => undefined);
}
