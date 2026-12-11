import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { isVisualizerMode, type VisualizerMode } from './visualizer-registry';

type VisualizerPreferences = {
  isVisualizerLocked: boolean;
  lockedVisualizer: VisualizerMode | null;
  lockVisualizer: (mode: VisualizerMode) => void;
  followTheme: () => void;
};

export const useVisualizerSettings = create<VisualizerPreferences>()(persist(set => ({
  isVisualizerLocked: false,
  lockedVisualizer: null,
  lockVisualizer: mode => set({ isVisualizerLocked: true, lockedVisualizer: mode }),
  followTheme: () => set({ isVisualizerLocked: false, lockedVisualizer: null }),
}), {
  name: 'seraphon-visualizer',
  storage: createJSONStorage(() => localStorage),
  partialize: ({ isVisualizerLocked, lockedVisualizer }) => ({ isVisualizerLocked, lockedVisualizer }),
  merge(saved, initial) {
    const preferences = saved as Partial<VisualizerPreferences> | undefined;
    const mode = preferences?.lockedVisualizer;
    if (preferences?.isVisualizerLocked !== true || !isVisualizerMode(mode)) return initial;
    return { ...initial, isVisualizerLocked: true, lockedVisualizer: mode };
  },
}));

export function useActiveVisualizer(themeMode: VisualizerMode) {
  return useVisualizerSettings(state => state.isVisualizerLocked ? state.lockedVisualizer ?? themeMode : themeMode);
}
