// Export handlers — deliverables saved to user-chosen locations
import { ipcMain, dialog, BrowserWindow, shell } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

/** Filenames arrive from model-generated slugs, so they never touch the path. */
function safeFileName(name: string, ext: string): string {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/^[.-]+/, '')
    .slice(0, 80);
  const base = cleaned || 'daedalus-render';
  return /\.[a-z0-9]{2,5}$/i.test(base) ? base : base + '.' + ext;
}

const DATA_IMAGE_RE = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i;

const FORMAT_FILTERS: Record<string, Electron.FileFilter[]> = {
  markdown: [{ name: 'Markdown Report', extensions: ['md'] }],
  json: [{ name: 'JSON Data', extensions: ['json'] }],
  text: [{ name: 'Text File', extensions: ['txt'] }],
};

export function registerExportHandlers(): void {
  ipcMain.handle('export:save', async (_, payload: { defaultFilename?: string; content: string; kind?: 'markdown' | 'json' | 'text' }) => {
    const kind = payload.kind ?? 'markdown';
    const extension = kind === 'markdown' ? 'md' : kind;
    const win = BrowserWindow.getAllWindows()[0];
    const result = await dialog.showSaveDialog(win, {
      defaultPath: payload.defaultFilename || ('daedalus-report.' + extension),
      filters: FORMAT_FILTERS[kind] || FORMAT_FILTERS.text,
    });
    if (result.canceled || !result.filePath) {
      return { saved: false };
    }
    try {
      fs.writeFileSync(result.filePath, payload.content, 'utf-8');
      return { saved: true, path: result.filePath };
    } catch (err) {
      return { saved: false, error: 'Failed to write file: ' + (err instanceof Error ? err.message : String(err)) };
    }
  });

  ipcMain.handle('export:reveal', async (_, filePath: string) => {
    shell.showItemInFolder(filePath);
    return { success: true };
  });

  // Generated images. With `dir` set (Appearance → output folder) the PNG is
  // written straight into it — that is what makes the renders folder real
  // instead of a save dialog the user has to babysit. Without one, the user picks.
  ipcMain.handle('image:save', async (_, payload: { dataUrl: string; defaultFilename?: string; dir?: string }) => {
    const match = DATA_IMAGE_RE.exec(String(payload?.dataUrl || '').trim());
    if (!match) return { saved: false, error: 'Not a base64 image payload (expected data:image/…;base64,…).' };
    const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase().split('/')[1];
    const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (!buffer.length) return { saved: false, error: 'The image payload was empty.' };

    const name = safeFileName(payload.defaultFilename || '', ext);
    const dir = String(payload.dir || '').trim();
    let filePath: string;
    if (dir) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch (err) {
        return { saved: false, error: 'Cannot create the output folder: ' + (err instanceof Error ? err.message : String(err)) };
      }
      filePath = path.join(dir, name);
    } else {
      const win = BrowserWindow.getAllWindows()[0];
      const result = await dialog.showSaveDialog(win, {
        defaultPath: name,
        filters: [{ name: 'Image', extensions: ['png', 'jpg', 'webp'] }],
      });
      if (result.canceled || !result.filePath) return { saved: false, canceled: true };
      filePath = result.filePath;
    }

    try {
      fs.writeFileSync(filePath, buffer);
      return { saved: true, path: filePath, bytes: buffer.length };
    } catch (err) {
      return { saved: false, error: 'Failed to write image: ' + (err instanceof Error ? err.message : String(err)) };
    }
  });
}
