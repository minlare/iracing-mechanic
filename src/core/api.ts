import type { LiveState, Settings } from './types';

/** What the overlay window can ask the main process to do. */
export interface OverlayApi {
  getState(): Promise<LiveState>;
  onState(listener: (state: LiveState) => void): () => void;
  setLapOverride(setupId: string, stintId: string, lapIndex: number, override: 'include' | 'exclude' | null): void;
  updateSetup(setupId: string, patch: { name?: string; notes?: string }): void;
  updateSettings(patch: Partial<Settings>): void;
  /** Per car + track warm-up lap count; null returns to the global default. */
  setComboWarmup(laps: number | null): void;
  openDataFolder(): void;
  quit(): void;
}
