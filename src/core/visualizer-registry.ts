import { styles as classicVisualizerStyles } from './themes';

export const newVisualizerStyles = [
  'Seraphic Halo Rings', 'Frutiger Aqua Ripples', 'Gothic Cathedral Rose Window', 'Cyberpunk Matrix Rain + Beat Pulse',
  'Dual Analog VU Meters', '3D Perspective Terrain Grid', 'Silk Aurora Ribbons', 'Vinyl Groove & Tonearm',
] as const;

export const visualizerStyles = [...classicVisualizerStyles, ...newVisualizerStyles] as const;
export type NewVisualizerStyle = typeof newVisualizerStyles[number];
export type VisualizerMode = typeof visualizerStyles[number];

const allStyles = new Set<string>(visualizerStyles);
const newStyles = new Set<string>(newVisualizerStyles);

export function isVisualizerMode(value: unknown): value is VisualizerMode {
  return typeof value === 'string' && allStyles.has(value);
}

export function isNewVisualizer(mode: VisualizerMode): mode is NewVisualizerStyle {
  return newStyles.has(mode);
}
