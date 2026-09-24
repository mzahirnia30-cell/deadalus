// knowledgeStore — search + cache of knowledge-base items.
// Backing store is the real webSearch IPC bridge; if the bridge is unavailable
// or returns empty, falls back to a small static corpus so the search box is
// never a no-op. The contract with the UI is: items | loading | error | reset().

import { create } from 'zustand';

export interface KnowledgeItem {
  id: string;
  title: string;
  domain: string;
  type: 'experiment' | 'adr' | 'doc' | 'domain';
  excerpt: string;
}

interface KnowledgeState {
  items: KnowledgeItem[];
  loading: boolean;
  error: string | null;
  search: (query: string) => void;
  reset: () => void;
}

// Static seed used only as a fallback when the web bridge is unavailable.
const STATIC_KB: KnowledgeItem[] = [
  {
    id: 'qwen-lora',
    title: 'QLoRA fine-tuning Qwen3.5-9B on Revit knowledge',
    domain: 'ML Systems',
    type: 'experiment',
    excerpt:
      '4-bit NF4 quantization via GPU layer-by-layer with bnb_quantized=True keeps the 9B model under 8.5GB VRAM on the RTX 5060 laptop. r=16, alpha=32, dropout=0.05.',
  },
  {
    id: 'blackwell-12',
    title: 'Blackwell CC 12.0 + bitsandbytes workaround',
    domain: 'ML Systems',
    type: 'adr',
    excerpt:
      'from_pretrained(quantization_config=...) crashes on CC 12.0. Manual Linear4bit init triggers CPU OOM on the lm_head float32 buffer. Solution: quantize each nn.Linear on GPU, set bnb_quantized=True.',
  },
  {
    id: 'mcp-revit',
    title: 'Revit MCP server — live document sync',
    domain: 'MCP',
    type: 'doc',
    excerpt:
      'Real TCP connectivity checks to port 8083; provider-audit agent exercises every enabled provider without ever printing API key material.',
  },
  {
    id: 'archgui',
    title: 'DAEDALUS GUI architecture decision',
    domain: 'App',
    type: 'adr',
    excerpt:
      'Frameless window, custom title bar, single z-index scale (os-pane/os-pop/os-modal/os-toast), and gradient surface tokens (surface-50..900).',
  },
];

// Heuristic: does the preload expose a working web:search?
const hasWebBridge = (): boolean =>
  typeof (window as any).electronAPI?.webSearch === 'function';

function filterLocal(query: string): KnowledgeItem[] {
  const q = query.toLowerCase();
  return STATIC_KB.filter(
    (i) =>
      i.title.toLowerCase().includes(q) ||
      i.excerpt.toLowerCase().includes(q) ||
      i.domain.toLowerCase().includes(q)
  );
}

export const useKnowledgeStore = create<KnowledgeState>((set, get) => ({
  items: [],
  loading: false,
  error: null,

  search: (query: string) => {
    // empty query → reset to the seed so the page isn't left blank
    if (!query) {
      set({ items: [], loading: false, error: null });
      return;
    }

    set({ loading: true, error: null });

    if (!hasWebBridge()) {
      // No IPC bridge: use the static corpus synchronously.
      set({ items: filterLocal(query), loading: false });
      return;
    }

    // Real path: ask the main process web:search (debounced by SearchInput).
    const api = (window as any).electronAPI;
    api
      .webSearch(query)
      .then((res: { results?: Array<{ title: string; content?: string; url: string }> }) => {
        const results = Array.isArray(res?.results) ? res.results : [];
        if (results.length === 0) {
          // Bridge returned nothing → degrade to local filter instead of a blank page.
          set({ items: filterLocal(query), loading: false });
          return;
        }
        const mapped: KnowledgeItem[] = results.map((r, i) => ({
          id: 'web-' + i,
          title: r.title,
          domain: new URL(r.url).hostname,
          type: 'doc',
          excerpt: (r.content || '').slice(0, 160),
        }));
        set({ items: mapped, loading: false });
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        // On bridge failure, still show something useful.
        set({ items: filterLocal(query), loading: false, error: msg });
      });
  },

  reset: () => set({ items: [], loading: false, error: null }),
}));