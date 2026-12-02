import { appendFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { BrowserWindow, Menu, Tray, app, globalShortcut, ipcMain, nativeImage, screen, shell } from 'electron';
import { SessionTracker } from '../core/sessionTracker';
import type { LiveState, Settings, TelemetryTick, UpdateStatus } from '../core/types';
import { startUpdater } from './updater';
import { Store } from './store';
import { IracingSource } from './telemetry/iracingSource';
import { MockSource } from './telemetry/mockSource';
import type { TelemetrySource } from './telemetry/source';

const MOCK = process.env.IRM_MOCK === '1' || process.argv.includes('--mock');
const LOG_TYRES = process.env.IRM_LOG_TYRES === '1' || process.argv.includes('--log-tyres');

const SIZES = { compact: { width: 470, height: 132 }, compare: { width: 820, height: 600 } } as const;
const MIN_SIZES = { compact: { width: 380, height: 110 }, compare: { width: 560, height: 320 } } as const;

/** The size the user last gave this view, or its default. */
const sizeFor = (view: Settings['view']): { width: number; height: number } => settings.sizes?.[view] ?? SIZES[view];
const HOTKEYS = { view: 'Control+Shift+M', lock: 'Control+Shift+L', hide: 'Control+Shift+H' } as const;

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let store: Store;
let settings: Settings;
let tracker: SessionTracker;
let source: TelemetrySource;
let connected = false;
let pushQueued = false;
let update: UpdateStatus = { state: 'idle' };
let installUpdate: (() => void) | null = null;

function state(): LiveState {
  return {
    connected,
    mock: MOCK,
    version: app.getVersion(),
    update,
    combo: tracker.combo,
    current: tracker.current,
    lastLap: tracker.lastLap,
    settings,
  };
}

/** Coalesce bursts of changes into one message to the window. */
function pushState(): void {
  if (pushQueued) return;
  pushQueued = true;
  setImmediate(() => {
    pushQueued = false;
    win?.webContents.send('state', state());
  });
}

function applySettings(patch: Partial<Settings>): void {
  const before = settings;
  settings = { ...settings, ...patch };
  store.saveSettings(settings);
  if (win) {
    if (settings.view !== before.view) {
      // Each view keeps its own size. Lower the minimum first so a smaller view can shrink.
      const { width, height } = sizeFor(settings.view);
      const min = MIN_SIZES[settings.view];
      win.setMinimumSize(min.width, min.height);
      win.setSize(width, height);
    }
    if (settings.locked !== before.locked) win.setIgnoreMouseEvents(settings.locked, { forward: true });
    if (settings.opacity !== before.opacity) win.setOpacity(settings.opacity);
  }
  refreshTray();
  pushState();
}

function createWindow(): void {
  const { width, height } = sizeFor(settings.view);
  // Drop a saved position that is no longer on any connected display.
  const pos = settings.position;
  const visible =
    pos && screen.getAllDisplays().some((d) => pos.x >= d.bounds.x - 50 && pos.x < d.bounds.x + d.bounds.width);

  win = new BrowserWindow({
    width,
    height,
    ...(visible && pos ? { x: pos.x, y: pos.y } : {}),
    frame: false,
    // Not a transparent window: Windows cannot resize those. See-through comes from `opacity`.
    backgroundColor: '#101216',
    resizable: true,
    minWidth: MIN_SIZES[settings.view].width,
    minHeight: MIN_SIZES[settings.view].height,
    skipTaskbar: false,
    alwaysOnTop: true,
    opacity: settings.opacity,
    title: 'iRacing Mechanic',
    icon: appIcon(),
    webPreferences: { preload: join(__dirname, '../preload/index.js') },
  });
  // 'screen-saver' keeps the overlay above a borderless-windowed sim.
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(settings.locked, { forward: true });

  // Remember the size per view once the user stops dragging an edge.
  let resizeTimer: NodeJS.Timeout | null = null;
  win.on('resize', () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!win) return;
      const [w, h] = win.getSize();
      const saved = sizeFor(settings.view);
      if (saved.width === w && saved.height === h) return;
      settings = { ...settings, sizes: { ...settings.sizes, [settings.view]: { width: w, height: h } } };
      store.saveSettings(settings);
    }, 300);
  });

  win.on('moved', () => {
    if (!win) return;
    const [x, y] = win.getPosition();
    settings = { ...settings, position: { x, y } };
    store.saveSettings(settings);
  });
  win.on('closed', () => (win = null));

  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));
}

/** Works from source and from the packaged app: both keep resources/ beside out/. */
const appIcon = (): Electron.NativeImage => nativeImage.createFromPath(join(__dirname, '../../resources/icon.png'));

function refreshTray(): void {
  if (!tray) return;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: settings.view === 'compact' ? 'Show comparison' : 'Show compact strip',
        accelerator: HOTKEYS.view,
        click: toggleView,
      },
      {
        label: 'Lock (click-through)',
        type: 'checkbox',
        checked: settings.locked,
        accelerator: HOTKEYS.lock,
        click: toggleLock,
      },
      { label: 'Show / hide', accelerator: HOTKEYS.hide, click: toggleVisible },
      { type: 'separator' },
      { label: 'Open data folder', click: () => void shell.openPath(store.dataDir) },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]),
  );
}

const toggleView = (): void => applySettings({ view: settings.view === 'compact' ? 'compare' : 'compact' });
const toggleLock = (): void => applySettings({ locked: !settings.locked });
const toggleVisible = (): void => {
  if (!win) return;
  if (win.isVisible()) win.hide();
  else win.showInactive();
};

/** Logs tyre carcass temps once a second, to check whether the sim updates them while on track. */
function tyreLogger(dir: string): (tick: TelemetryTick) => void {
  const path = join(dir, 'tyre-log.csv');
  let last = -Infinity;
  appendFileSync(path, 'sessionTime,onTrack,onPitRoad,LF_L,LF_M,LF_R,RF_L,RF_M,RF_R,LR_L,LR_M,LR_R,RR_L,RR_M,RR_R\n');
  return (tick) => {
    if (!tick.tyreTemps || Math.abs(tick.sessionTime - last) < 1) return;
    last = tick.sessionTime;
    const t = tick.tyreTemps;
    const temps = [...t.LF, ...t.RF, ...t.LR, ...t.RR].map((v) => v.toFixed(1));
    appendFileSync(path, [tick.sessionTime.toFixed(1), tick.isOnTrack, tick.onPitRoad, ...temps].join(',') + '\n');
  };
}

function registerIpc(): void {
  ipcMain.handle('get-state', () => state());

  ipcMain.on('lap-override', (_e, setupId: string, stintId: string, lapIndex: number, override) => {
    const combo = tracker.combo;
    const lap = combo?.setups.find((s) => s.id === setupId)?.stints.find((s) => s.id === stintId)?.laps[lapIndex];
    if (!combo || !lap) return;
    if (override === 'include' || override === 'exclude') lap.override = override;
    else delete lap.override;
    store.saveCombo(combo);
    pushState();
  });

  ipcMain.on('update-setup', (_e, setupId: string, patch: { name?: string; notes?: string }) => {
    const combo = tracker.combo;
    const setup = combo?.setups.find((s) => s.id === setupId);
    if (!combo || !setup) return;
    if (patch.name !== undefined) setup.name = patch.name.trim() || undefined;
    if (patch.notes !== undefined) setup.notes = patch.notes.trim() || undefined;
    store.saveCombo(combo);
    pushState();
  });

  ipcMain.on('update-settings', (_e, patch: Partial<Settings>) => {
    const clean: Partial<Settings> = {};
    if (typeof patch.warmupLaps === 'number') clean.warmupLaps = Math.max(0, Math.min(10, Math.round(patch.warmupLaps)));
    if (typeof patch.slowCutoffPct === 'number') clean.slowCutoffPct = Math.max(0.1, Math.min(50, patch.slowCutoffPct));
    if (typeof patch.opacity === 'number') clean.opacity = Math.max(0.3, Math.min(1, patch.opacity));
    if (patch.view === 'compact' || patch.view === 'compare') clean.view = patch.view;
    if (typeof patch.locked === 'boolean') clean.locked = patch.locked;
    applySettings(clean);
  });

  ipcMain.on('combo-warmup', (_e, laps: number | null) => {
    const combo = tracker.combo;
    if (!combo) return;
    if (typeof laps === 'number') combo.warmupLaps = Math.max(0, Math.min(10, Math.round(laps)));
    else delete combo.warmupLaps;
    // A combo with no setups has nothing on disk yet; the value is saved with its first lap.
    if (combo.setups.length > 0) store.saveCombo(combo);
    pushState();
  });

  ipcMain.on('open-data-folder', () => void shell.openPath(store.dataDir));
  ipcMain.on('install-update', () => installUpdate?.());
  ipcMain.on('quit', () => app.quit());
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  void app.whenReady().then(() => {
    // Mock sessions use their own folder, wiped each run, so they never mix with real data.
    const root = MOCK ? join(app.getPath('userData'), 'mock') : app.getPath('userData');
    if (MOCK) rmSync(join(root, 'data'), { recursive: true, force: true });
    store = new Store(root);
    settings = store.loadSettings();

    tracker = new SessionTracker({
      loadCombo: (key) => store.loadCombo(key),
      saveCombo: (combo) => store.saveCombo(combo),
      onChange: pushState,
    });

    registerIpc();
    createWindow();

    try {
      tray = new Tray(appIcon().resize({ width: 16, height: 16 }));
      tray.setToolTip('iRacing Mechanic');
      refreshTray();
    } catch (err) {
      console.error('Tray unavailable:', err);
    }

    globalShortcut.register(HOTKEYS.view, toggleView);
    globalShortcut.register(HOTKEYS.lock, toggleLock);
    globalShortcut.register(HOTKEYS.hide, toggleVisible);

    // Updates only make sense for an installed build.
    if (app.isPackaged && !MOCK) {
      installUpdate = startUpdater((status) => {
        update = status;
        pushState();
      });
    }

    source = MOCK ? new MockSource() : new IracingSource(LOG_TYRES ? tyreLogger(root) : undefined);
    source.start({
      onConnect: () => {
        connected = true;
        pushState();
      },
      onSession: (s) => tracker.onSession(s),
      onTick: (t) => tracker.onTick(t),
      onDisconnect: () => {
        connected = false;
        tracker.onDisconnect();
      },
    });
  });

  app.on('second-instance', () => win?.showInactive());
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    source?.stop();
  });
}
