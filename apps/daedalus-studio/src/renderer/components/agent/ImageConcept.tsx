import React, { useRef, useState } from 'react';
import { AIService, isBuiltinProvider, resolveProvider } from '../../services/aiService';
import { saveDeliverable, revealFile } from '../../services/exportService';
import { Card, CardHeader, CardTitle, CardContent } from '../shared/Card';
import { Button } from '../shared/Button';
import { Input } from '../shared/Input';
import { useToast, Toast } from '../shared/Toast';
import type { ChatResult } from '../../types/electron';

export interface LocalImageAnalysis {
  palette: { hex: string; pct: number }[];
  brightnessLabel: 'dark' | 'medium' | 'bright';
  warmthLabel: string;
  aspectLabel: 'wide' | 'portrait' | 'square';
  width: number;
  height: number;
  note: string;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file: ' + file.name));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode this image'));
    img.src = src;
  });
}

function toHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export async function analyzeImageLocally(dataUrl: string): Promise<LocalImageAnalysis> {
  const img = await loadImage(dataUrl);
  const MAX = 72;
  const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas unavailable in this environment');
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const buckets = new Map<string, { r: number; g: number; b: number; n: number }>();
  let lumaSum = 0;
  let colorful = 0;
  let rSum = 0;
  let bSum = 0;
  let samples = 0;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const i = (y * w + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      samples++;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const chroma = mx - mn;
      lumaSum += (r + g + b) / (3 * 255);
      if (chroma >= 36 && mx > 15 && mn < 245) {
        const key = String(Math.round(r / 48) * 48) + ',' + String(Math.round(g / 48) * 48) + ',' + String(Math.round(b / 48) * 48);
        const cur = buckets.get(key);
        if (cur) {
          cur.r += r; cur.g += g; cur.b += b; cur.n++;
        } else {
          buckets.set(key, { r, g, b, n: 1 });
        }
        colorful++;
        rSum += r;
        bSum += b;
      }
    }
  }

  const luma = lumaSum / Math.max(1, samples);
  const brightnessLabel: 'dark' | 'medium' | 'bright' = luma < 0.3 ? 'dark' : luma < 0.6 ? 'medium' : 'bright';
  const warmRatio = colorful > 20 ? rSum / Math.max(1, rSum + bSum) : 0.5;
  const warmthLabel = warmRatio > 0.56 ? 'Warm-leaning (brick, timber, earth tones)' : warmRatio < 0.44 ? 'Cool-leaning (glass, steel, water tones)' : 'Balanced neutrals';
  const aspect = w / h;
  const aspectLabel: 'wide' | 'portrait' | 'square' = aspect > 1.25 ? 'wide' : aspect < 0.8 ? 'portrait' : 'square';

  const ranked = [...buckets.values()].sort((a, b2) => b2.n - a.n).slice(0, 6);
  const palette = ranked.map((bk) => ({
    hex: toHex(Math.round(bk.r / bk.n), Math.round(bk.g / bk.n), Math.round(bk.b / bk.n)),
    pct: Math.round((bk.n / Math.max(1, colorful)) * 100),
  }));

  const notes: string[] = [];
  notes.push(
    'Local analysis is computed in-app from pixel statistics - no AI model needed. It informs material and lighting studies only.'
  );
  if (aspectLabel === 'wide') notes.push('Wide aspect ratio - a horizontal massing and facade study will read strongly.');
  if (aspectLabel === 'portrait') notes.push('Portrait aspect ratio - suggests a tall elevation study or tower composition.');
  if (aspectLabel === 'square') notes.push('Square composition - balanced; consider symmetrical ordering or a central focal mass.');
  if (brightnessLabel === 'dark') notes.push('Low overall luminance - plan for generous daylight openings and light interior surfaces.');
  if (brightnessLabel === 'bright') notes.push('High overall luminance - the reference reads bright; consider solar shading in the design response.');
  if (warmRatio > 0.56) notes.push('Warm palette dominates - brick, timber, or desert-toned materials will harmonize with the reference.');
  if (warmRatio < 0.44) notes.push('Cool palette dominates - glass, steel, and water features will harmonize with the reference.');

  return { palette, brightnessLabel, warmthLabel, aspectLabel, width: img.naturalWidth, height: img.naturalHeight, note: notes.join(' ') };
}
export function ImageConcept() {
  const { toast, toasts, removeToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>('');
  const [prompt, setPrompt] = useState('');
  const [local, setLocal] = useState<LocalImageAnalysis | null>(null);
  const [isLocalizing, setIsLocalizing] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<ChatResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const supported = ['image/png', 'image/jpeg', 'image/webp'];
    if (!supported.includes(file.type)) {
      toast.error('Unsupported format. Use PNG, JPG, or WEBP.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('Image is larger than 10 MB - please use a smaller file.');
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      setImageDataUrl(dataUrl);
      setImageName(file.name);
      setResult(null);
      setLocal(null);
      setError(null);
      setIsLocalizing(true);
      try {
        const localResult = await analyzeImageLocally(dataUrl);
        setLocal(localResult);
      } catch (err) {
        toast.error('Local pixel analysis failed: ' + (err instanceof Error ? err.message : 'unknown error'));
      } finally {
        setIsLocalizing(false);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load image');
    }
  };

  const handleDeepAnalyze = async () => {
    if (!imageDataUrl) return;
    setIsAnalyzing(true);
    setError(null);
    try {
      const settings = await window.electronAPI.getSettings();
      const providerConfig = resolveProvider(settings as never);
      if (isBuiltinProvider(providerConfig)) {
        toast.warning('Using the keyless Kilo free tier — add a vision-capable provider in Settings for reliable image interpretation.');
      }
      if (providerConfig.type === 'local') {
        toast.warning('Local providers often lack vision support - if this fails, use a cloud vision model.');
      }
      const service = new AIService(providerConfig);
      const res = await service.analyzeImage(imageDataUrl, prompt.trim() || undefined);
      setResult(res);
      toast.success('AI interpretation complete');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Analysis failed';
      setError(message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleExport = async () => {
    if (!imageDataUrl) return;
    const L: string[] = [];
    L.push('# DAEDALUS Image Analysis - ' + (imageName || 'untitled'));
    L.push('');
    if (local) {
      L.push('## Local pixel analysis (computed in-app)');
      L.push('- Brightness: ' + local.brightnessLabel);
      L.push('- Color temperature: ' + local.warmthLabel);
      L.push('- Aspect: ' + local.aspectLabel + ' (' + local.width + 'x' + local.height + ' px)');
      L.push('- Palette:');
      for (const sw of local.palette) L.push('  - ' + sw.hex + ' (' + sw.pct + '%)');
      L.push('');
    }
    if (result) {
      L.push('## AI architectural interpretation');
      L.push('_Model: ' + result.model + ' - latency ' + result.latency + 'ms_');
      L.push('');
      L.push(result.content);
    }
    const res = await saveDeliverable({
      defaultFilename: 'daedalus-image-concept.md',
      content: L.join(String.fromCharCode(10)),
      kind: 'markdown',
    });
    if (res.saved && res.path) {
      toast.success('Saved: ' + res.path);
      await revealFile(res.path);
    } else if (res.error) {
      toast.error(res.error);
    }
  };

  const reset = () => {
    setImageDataUrl(null);
    setImageName('');
    setLocal(null);
    setResult(null);
    setError(null);
    setPrompt('');
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Image to Architectural Concept</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div
              className="border-2 border-dashed border-surface-300 rounded-xl p-8 text-center cursor-pointer hover:border-primary-400 hover:bg-primary-50 transition-all"
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleFileSelect}
              />
              {imageDataUrl ? (
                <div className="space-y-3">
                  <img src={imageDataUrl} alt={imageName || 'Uploaded reference'} className="max-h-64 mx-auto rounded-lg shadow-sm" />
                  <p className="text-sm text-surface-500">{imageName} ({local ? local.width + 'x' + local.height + ' px' : 'loading...'})</p>
                </div>
              ) : (
                <div className="space-y-2">
                  <svg className="w-10 h-10 mx-auto text-surface-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  <p className="text-sm text-surface-500">Click to upload a sketch, photo, or reference image (PNG, JPG, WEBP)</p>
                  <p className="text-xs text-surface-400">Local pixel analysis runs instantly - deep AI interpretation needs a vision model</p>
                </div>
              )}
            </div>

            <Input
              label="Additional instructions (optional)"
              placeholder="e.g. Focus on the facade composition and suggest a parametric variant"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />

            <div className="flex items-center gap-3 flex-wrap">
              <Button onClick={handleDeepAnalyze} loading={isAnalyzing} disabled={!imageDataUrl}>
                {isAnalyzing ? 'Interpreting...' : 'Deep AI Interpretation'}
              </Button>
              {imageDataUrl && (
                <Button variant="ghost" size="sm" onClick={reset}>Remove image</Button>
              )}
            </div>

            {error && (
              <div className="p-3 bg-warning/5 border border-warning/30 rounded-lg text-sm text-warning" role="alert">
                {error}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
      {isLocalizing && (
        <Card>
          <CardContent>
            <div className="flex items-center gap-3 py-4 justify-center">
              <div className="loading-spinner" />
              <span className="text-sm text-surface-500">Extracting palette and composition locally...</span>
            </div>
          </CardContent>
        </Card>
      )}

      {local && !isLocalizing && (
        <Card>
          <CardHeader
            actions={
              (result || local) && (
                <Button variant="secondary" size="sm" onClick={handleExport}>Export Markdown</Button>
              )
            }
          >
            <CardTitle>Local Pixel Analysis</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2 mb-4">
              <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-surface-100 text-surface-600">{local.brightnessLabel} light</span>
              <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-surface-100 text-surface-600">{local.aspectLabel}</span>
              <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-surface-100 text-surface-600">{local.warmthLabel}</span>
            </div>
            <div className="flex items-end gap-3 flex-wrap mb-4">
              {local.palette.length > 0 ? (
                local.palette.map((sw) => (
                  <div key={sw.hex} className="flex flex-col items-center gap-1">
                    <div className="w-12 h-12 rounded-lg border border-surface-200 shadow-sm" style={{ backgroundColor: sw.hex }} />
                    <span className="text-[10px] font-mono text-surface-500">{sw.hex}</span>
                    <span className="text-[10px] text-surface-400">{sw.pct}%</span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-surface-400">No dominant colors found - mostly monochrome image?</p>
              )}
            </div>
            <p className="text-xs text-surface-500 leading-relaxed">{local.note}</p>
            {!result && (
              <p className="text-xs text-surface-400 mt-3 border-t border-surface-100 pt-3">
                For real architectural interpretation (program suggestion, geometry hints, material reading) run Deep AI Interpretation with a vision-capable provider.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {result && (
        <Card>
          <CardHeader>
            <CardTitle>AI Architectural Interpretation</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="mb-3 flex items-center gap-4 text-xs text-surface-400">
              <span>Model: {result.model}</span>
              <span>Tokens: {result.tokensUsed}</span>
              <span>Latency: {result.latency}ms</span>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-sm text-surface-700 bg-surface-50 rounded-lg p-4 max-h-[480px] overflow-y-auto scrollbar-thin">
              {result.content}
            </pre>
          </CardContent>
        </Card>
      )}

      {toasts.map((t) => (
        <Toast key={t.id} message={t.message} type={t.type} onClose={() => removeToast(t.id)} />
      ))}
    </div>
  );
}
