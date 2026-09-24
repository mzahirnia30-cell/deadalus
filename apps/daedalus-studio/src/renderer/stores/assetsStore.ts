// assetsStore — list, upload, and remove project assets.
// Backing store is the real file:upload IPC bridge in the main process. The
// store keeps a stable id per file path so the asset grid can re-render without
// reflashing the whole page on every upload tick.

import { create } from 'zustand';

export interface AssetItem {
  id: string;
  name: string;
  path: string;
  size: number;
  type: 'image' | 'document' | 'model' | 'other';
  createdAt: string;
}

interface AssetsState {
  items: AssetItem[];
  loading: boolean;
  error: string | null;
  refresh: () => void;
  upload: (filePath: string) => Promise<void>;
  uploadBuffer: (fileName: string, mimeType: string, buffer: ArrayBuffer) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

const IMAGE_EXT = /.(png|jpe?g|gif|svg|webp|bmp|tiff?|heic)$/i;
const DOC_EXT = /.(pdf|doc?x?|ppt?x?|xls?x?|txt|md|csv)$./i;
const MODEL_EXT = /.(obj|fbx|glb|gltf|stl|dae|3ds)$./i;

function classify(name: string): AssetItem['type'] {
  if (IMAGE_EXT.test(name)) return 'image';
  if (DOC_EXT.test(name)) return 'document';
  if (MODEL_EXT.test(name)) return 'model';
  return 'other';
}

function guessSize(bytes: number): number {
  return typeof bytes === 'number' && bytes > 0 ? bytes : 0;
}

export const useAssetsStore = create<AssetsState>((set, get) => ({
  items: [],
  loading: false,
  error: null,

  refresh: () => {
    const api = (window as any).electronAPI;
    if (!api?.fsList) {
      set({ error: 'Asset backend not available.', loading: false });
      return;
    }
    set({ loading: true, error: null });
    api
      .listProjects()
      .then(async (projects: Array<{ id: string }>) => {
        if (!projects || projects.length === 0) {
          set({ items: [], loading: false });
          return;
        }
        const pid = projects[0].id;
        const files = await api.fsList(pid);
        const mapped: AssetItem[] = (Array.isArray(files) ? files : []).map(
          (f: { name: string; path: string; size?: number; modified?: string }) => ({
            id: f.path,
            name: f.name,
            path: f.path,
            size: guessSize(f.size || 0),
            type: classify(f.name),
            createdAt: f.modified || new Date().toISOString(),
          })
        );
        set({ items: mapped, loading: false });
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        set({ error: msg, loading: false });
      });
  },

      upload: async (filePath: string) => {
    const api = (window as any).electronAPI;
    if (!api?.uploadFile) {
      set((s) => ({ error: 'Asset upload backend not available.', loading: false }));
      return;
    }
    set({ loading: true, error: null });
    try {
      const res = await api.uploadFile({ filePath });
      if (res?.error) {
        throw new Error(res.error);
      }
      if (!res?.files?.length) {
        throw new Error('No file was uploaded');
      }
      await get().refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set((s) => ({ error: msg, loading: false }));
    }
  },

  // Upload an asset already resolved to a buffer (e.g. drag+drop or paste).
  // Mirrors upload() but skips the OS file dialog entirely — the renderer hands
  // a base64/Buffer to the main process, which writes it to the project folder.
  uploadBuffer: async (fileName: string, mimeType: string, buffer: ArrayBuffer) => {
    const api = (window as any).electronAPI;
    if (!api?.uploadBuffer) {
      set((s) => ({ error: 'Asset upload backend not available.', loading: false }));
      return;
    }
    set({ loading: true, error: null });
    try {
      // Electron's context bridge will coerce an ArrayBuffer into a
      // { type: 'Buffer', data: number[] } structure on the main side.
      const res = await api.uploadBuffer({ fileName, mimeType }, buffer);
      if (res?.error) {
        throw new Error(res.error);
      }
      const uploaded = res?.file;
      if (!uploaded) {
        throw new Error('No file was uploaded');
      }
      // Append optimistically, then refresh to confirm the canonical listing.
      const item: AssetItem = {
        id: uploaded.path,
        name: uploaded.name || fileName,
        path: uploaded.path,
        size: guessSize(uploaded.size || 0),
        type: classify(uploaded.name || fileName),
        createdAt: uploaded.createdAt || new Date().toISOString(),
      };
      set((s) => ({ items: [item, ...s.items], loading: false }));
      void get().refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set((s) => ({ error: msg, loading: false }));
    }
  },

  remove: async (id: string) => {
    const api = (window as any).electronAPI;
    if (!api?.sysExec) {
      set((s) => ({ error: 'Asset remove backend not available.', loading: false }));
      return;
    }
    set({ loading: true, error: null });
    try {
      await api.sysExec('del "' + id.replace(/"/g, '\\"') + '"');
      await get().refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set((s) => ({ error: msg, loading: false }));
    }
  },
}));