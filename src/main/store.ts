import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, type ComboFile, type Settings } from '../core/types';

/** Local JSON persistence: one file per car + track, plus settings. */
export class Store {
  readonly dataDir: string;
  private readonly settingsPath: string;

  constructor(userDataDir: string) {
    this.dataDir = join(userDataDir, 'data');
    this.settingsPath = join(userDataDir, 'settings.json');
    mkdirSync(this.dataDir, { recursive: true });
  }

  private read<T>(path: string): T | null {
    if (!existsSync(path)) return null;
    try {
      return JSON.parse(readFileSync(path, 'utf8')) as T;
    } catch (err) {
      // Keep the unreadable file aside rather than overwrite it with fresh data.
      console.error(`Could not read ${path}:`, err);
      renameSync(path, `${path}.corrupt-${Date.now()}`);
      return null;
    }
  }

  /** Write to a temp file then rename, so a crash never leaves a half-written file. */
  private write(path: string, data: unknown): void {
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2));
    renameSync(tmp, path);
  }

  loadCombo(key: string): ComboFile | null {
    return this.read<ComboFile>(join(this.dataDir, `${key}.json`));
  }

  saveCombo(combo: ComboFile): void {
    this.write(join(this.dataDir, `${combo.key}.json`), combo);
  }

  loadSettings(): Settings {
    return { ...DEFAULT_SETTINGS, ...(this.read<Partial<Settings>>(this.settingsPath) ?? {}) };
  }

  saveSettings(settings: Settings): void {
    this.write(this.settingsPath, settings);
  }
}
