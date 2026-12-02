import { autoUpdater } from 'electron-updater';
import type { UpdateStatus } from '../core/types';

const RECHECK_MS = 4 * 60 * 60 * 1000;

/**
 * Checks GitHub Releases for a newer version, downloads it in the background
 * and installs it when the app quits. Never interrupts a session by itself.
 * Returns a function that quits and installs a downloaded update immediately.
 */
export function startUpdater(onStatus: (status: UpdateStatus) => void): () => void {
  let ready = false;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => onStatus({ state: 'checking' }));
  autoUpdater.on('update-not-available', () => onStatus({ state: 'current' }));
  autoUpdater.on('update-available', (info) => onStatus({ state: 'downloading', version: info.version }));
  autoUpdater.on('update-downloaded', (info) => {
    ready = true;
    onStatus({ state: 'ready', version: info.version });
  });
  autoUpdater.on('error', (err) => {
    console.error('Update check failed:', err);
    // A failed re-check must not hide an update that is already downloaded.
    if (!ready) onStatus({ state: 'error', message: err.message });
  });

  const check = (): void => {
    if (!ready) void autoUpdater.checkForUpdates().catch(() => undefined);
  };
  check();
  setInterval(check, RECHECK_MS).unref();

  return () => {
    if (ready) autoUpdater.quitAndInstall(true, true);
  };
}
