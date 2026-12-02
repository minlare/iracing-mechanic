import { contextBridge, ipcRenderer } from 'electron';
import type { OverlayApi } from '../core/api';
import type { LiveState } from '../core/types';

const api: OverlayApi = {
  getState: () => ipcRenderer.invoke('get-state'),
  onState: (listener) => {
    const handler = (_e: unknown, state: LiveState): void => listener(state);
    ipcRenderer.on('state', handler);
    return () => ipcRenderer.removeListener('state', handler);
  },
  setLapOverride: (...args) => ipcRenderer.send('lap-override', ...args),
  updateSetup: (...args) => ipcRenderer.send('update-setup', ...args),
  updateSettings: (patch) => ipcRenderer.send('update-settings', patch),
  setComboWarmup: (laps) => ipcRenderer.send('combo-warmup', laps),
  openDataFolder: () => ipcRenderer.send('open-data-folder'),
  installUpdate: () => ipcRenderer.send('install-update'),
  quit: () => ipcRenderer.send('quit'),
};

contextBridge.exposeInMainWorld('overlay', api);
