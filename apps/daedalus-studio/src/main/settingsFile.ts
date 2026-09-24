// settingsFile — tiny shared loader for main-process modules that need the
// raw settings record (permissions, workspace folders) without importing the
// whole electron app wiring of index.ts.
'use strict';
import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

export function settingsFilePath(): string {
  return path.join(app.getPath('userData'), 'daedalus', 'settings.json');
}

export function loadSettings(): Record<string, unknown> {
  try {
    const p = settingsFilePath();
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf-8'));
  } catch { /* fall through to empty */ }
  return {};
}

export function saveSettings(settings: Record<string, unknown>): void {
  try {
    fs.mkdirSync(path.dirname(settingsFilePath()), { recursive: true });
    fs.writeFileSync(settingsFilePath(), JSON.stringify(settings, null, 2));
  } catch { /* best-effort; callers surface real errors on read */ }
}
