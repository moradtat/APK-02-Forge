import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { AppSettings } from '../shared/types';

export const DEFAULT_SETTINGS: AppSettings = {
  appName: 'My App',
  packageId: 'com.example.app',
  versionName: '1.0.0',
  versionCode: '1',
  language: 'en',
  theme: 'dark'
};

let settingsPath = path.join(process.cwd(), 'apk-builder-settings.json');
let loaded = false;
let current: AppSettings = { ...DEFAULT_SETTINGS };

export function initializeSettings(userDataDir: string): void {
  settingsPath = path.join(userDataDir, 'settings.json');
  loaded = false;
}

export async function getSettings(): Promise<AppSettings> {
  if (!loaded) {
    try {
      current = { ...DEFAULT_SETTINGS, ...JSON.parse(await fs.readFile(settingsPath, 'utf8')) };
    } catch {
      current = { ...DEFAULT_SETTINGS };
    }
    loaded = true;
  }
  return { ...current };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  current = {
    ...settings,
    versionCode: String(settings.versionCode),
    language: ['en', 'fr', 'ar'].includes(settings.language) ? settings.language : 'en',
    theme: settings.theme === 'light' ? 'light' : 'dark'
  };
  await fs.mkdir(path.dirname(settingsPath), { recursive: true });
  await fs.writeFile(settingsPath, JSON.stringify(current, null, 2), 'utf8');
  loaded = true;
}
