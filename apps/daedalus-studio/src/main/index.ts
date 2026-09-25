import { app, BrowserWindow, ipcMain, shell, dialog, safeStorage } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { registerAIHandlers } from './ai';
import { registerExportHandlers } from './export';
import { registerMCPHandlers, stopAllMcpServers, repairMcpServers, mcpMigrationPending, markMcpMigrated } from './mcp';
import { registerSkillsHandlers } from './skills';
import { registerSystemAccessHandlers } from './systemAccess';
import { registerWebAccessHandlers } from './webAccess';
import { registerDbIpc, flushDb, dbHealth } from './db';
import { mergeSettings } from './settingsMerge';
import { sttTranscribe, sttStatus, sttShutdown, sttSetModel, sttModel, STT_MODELS } from './stt';
import { localProbe, localChat } from './localAI';
import { ttsSpeak, ttsStop, ttsStatus, ttsShutdown } from './tts';
import { googleTts, googleTranscribe, googleVoiceStatus } from './googleVoice';

// Voice engine (v1.13): which engine the mic and the voice button use. Kept in
// main memory beside the STT model, so it survives a window reload and never
// rides in the settings file. 'local' is the default: no key, no network.
export type VoiceEngineId = 'local' | 'google';
let voiceEngine: VoiceEngineId = 'local';
const VOICE_ENGINES: Array<{ id: VoiceEngineId; label: string; note: string }> = [
  { id: 'local', label: 'محلی (whisper + صدای ددالوس)', note: 'بدون کلید و بدون شبکه — پیش‌فرض' },
  { id: 'google', label: 'Google Gemini (STT + TTS)', note: 'کلید AI Studio لازم است (AIza…)؛ همه‌چیز با همان کلید' },
];
import { registerUpdateHandlers } from './update';

let mainWindow: BrowserWindow | null = null;

const DATA_DIR = path.join(app.getPath('userData'), 'daedalus');
const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

function ensureDirectories() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(PROJECTS_DIR)) fs.mkdirSync(PROJECTS_DIR, { recursive: true });
}

const DEFAULT_SETTINGS = {
  aiProviders: [],
  defaultModel: '',
  integrations: {
    blender: { connected: false, port: 9876 },
    revit: { connected: false, port: 8083 },
  },
  appearance: {
    theme: 'light',
    fontSize: 14,
  },
};

// ---- API key encryption at rest -------------------------------------------
// Provider API keys are stored in settings.json only as safeStorage ciphertext
// (DPAPI on Windows, Keychain on macOS, libsecret on Linux). Plaintext keys
// never touch disk. settings:get decrypts in memory so the renderer keeps
// working unchanged. Undecryptable keys (e.g. the OS user changed) fail CLOSED
// to an empty key - we never fall back to plaintext and never log key material.
const KEY_ENC_PREFIX = 'enc:v1:';

function transformProviderKeys(
  settings: Record<string, unknown>,
  mode: 'encrypt' | 'decrypt'
): Record<string, unknown> {
  const providers = settings.aiProviders;
  if (!Array.isArray(providers)) return settings;
  const canCrypt = safeStorage.isEncryptionAvailable();
  return {
    ...settings,
    aiProviders: providers.map((p) => {
      if (!p || typeof p !== 'object') return p;
      const rec = p as Record<string, unknown>;
      const key = rec.apiKey;
      if (typeof key !== 'string' || key === '') return rec;
      if (mode === 'encrypt') {
        // Already ciphertext, or the platform lacks safeStorage: keep as-is
        // (only real secrets need this; local providers have no key at all).
        if (!canCrypt || key.startsWith(KEY_ENC_PREFIX)) return rec;
        try {
          return { ...rec, apiKey: KEY_ENC_PREFIX + safeStorage.encryptString(key).toString('base64') };
        } catch {
          return rec; // never corrupt a provider record over encryption trouble
        }
      }
      if (!key.startsWith(KEY_ENC_PREFIX)) return rec;
      try {
        return { ...rec, apiKey: safeStorage.decryptString(Buffer.from(key.slice(KEY_ENC_PREFIX.length), 'base64')) };
      } catch {
        return { ...rec, apiKey: '' }; // fail closed
      }
    }),
  };
}

function loadSettings(): Record<string, unknown> {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
    }
  } catch (error) {
    console.error('Failed to load settings:', error);
  }
  return DEFAULT_SETTINGS;
}

function saveSettings(settings: Record<string, unknown>): void {
  try {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
  } catch (error) {
    console.error('Failed to save settings:', error);
  }
}

// ---- Boot record: prove every launch, survive a silent death --------------
// `boot.json` is written on the first line of startup with phase 'starting' and
// rewritten as 'shown' once a window is painted. If the next launch finds a
// record still in 'starting', the previous run died before any window existed —
// the one failure mode that used to leave no evidence at all. In that case we
// record it, tell the user, and boot with GPU acceleration off (the usual cause
// of a pre-window death on hybrid-GPU laptops). A successful launch clears it.
type BootRecord = {
  at: string;
  version: string;
  attempt: number;
  phase: 'starting' | 'shown';
  safe: boolean;
};

function bootFile(): string {
  return path.join(DATA_DIR, 'boot.json');
}

function readBootRecord(): BootRecord | null {
  try {
    const file = bootFile();
    if (!fs.existsSync(file)) return null;
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<BootRecord>;
    if (!raw || typeof raw !== 'object' || (raw.phase !== 'starting' && raw.phase !== 'shown')) return null;
    return {
      at: typeof raw.at === 'string' ? raw.at : '',
      version: typeof raw.version === 'string' ? raw.version : '',
      attempt: Number(raw.attempt) || 1,
      phase: raw.phase,
      safe: !!raw.safe,
    };
  } catch {
    return null;
  }
}

function writeBootRecord(record: BootRecord): void {
  try {
    ensureDirectories();
    fs.writeFileSync(bootFile(), JSON.stringify(record, null, 2));
  } catch {
    // a boot record is diagnostics, never a reason to fail a launch
  }
}

const previousBoot = readBootRecord();
const previousBootDied = !!previousBoot && previousBoot.phase === 'starting';
const forcedSafe = process.argv.includes('--safe');
const useSafeMode = forcedSafe || previousBootDied;
// The startup-error log must describe the LAST troubled run, not history. The
// stale 2026-09-20 'folder:pick' entry haunted the Settings banner for days
// after the bug died — once a run paints a window with zero errors of its own,
// the file is retired below and the banner heals itself.
let errorsThisRun = false;
let startupLogCleared = false;
const bootAttempt = (previousBoot?.attempt || 0) + 1;

if (useSafeMode) app.disableHardwareAcceleration(); // must run before app is ready

writeBootRecord({
  at: new Date().toISOString(),
  version: app.getVersion(),
  attempt: bootAttempt,
  phase: 'starting',
  safe: useSafeMode,
});

if (previousBootDied) {
  writeStartupError(
    'previous-launch',
    `the last run (v${previousBoot?.version || '?'} at ${previousBoot?.at || '?'}) ended before a window was shown; starting safe (GPU acceleration off, attempt ${bootAttempt})`
  );
}

function markWindowShown(): void {
  writeBootRecord({
    at: new Date().toISOString(),
    version: app.getVersion(),
    attempt: bootAttempt,
    phase: 'shown',
    safe: useSafeMode,
  });
  if (!errorsThisRun && !startupLogCleared) {
    startupLogCleared = true;
    try {
      fs.unlinkSync(path.join(DATA_DIR, 'startup-errors.log'));
    } catch {
      // never existed — or a late error just recreated it; either is correct
    }
  }
}

// ---- Microphone permission -------------------------------------------------
// Electron 36+ denies getUserMedia by default unless a permission request
// handler grants it. This was the root cause of the dead voice feature: the
// mic never got a chance. The switch IS the consent surface (🛡 drawer),
// same model as every other capability in this app.
function setupPermissionHandlers(): void {
  const allow = new Set(['media', 'audioCapture', 'clipboard-sanitized-write', 'fullscreen', 'notifications']);
  const handler = (_wc: unknown, permission: string, cb: (granted: boolean) => void, details?: { mediaTypes?: string[] }) => {
    if (permission === 'media') {
      // Allow only audio media requests; video capture stays denied.
      const types = details?.mediaTypes;
      cb(!types || types.length === 0 || types.every((t) => t === 'audio'));
      return;
    }
    cb(allow.has(permission));
  };
  app.on('session-created', (session) => {
    session.setPermissionRequestHandler(handler as never);
    session.setPermissionCheckHandler(
      (_wc, permission, _origin, details) => {
        if (permission !== 'media') return allow.has(permission);
        // Check-handler details carry a single `mediaType` (Request-handler ones
        // carry `mediaTypes`); allow audio, deny video.
        const t = (details as { mediaType?: string } | undefined)?.mediaType;
        return !t || t === 'audio';
      }
    );
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 600,
    title: 'DAEDALUS Studio',
    // Frameless: DAEDALUS draws its own title bar (see TitleBar.tsx). Resize and
    // snap still work; the OS chrome is what changes, not the window behaviour.
    // One line back to the native frame if that ever looks wrong: frame: true.
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    backgroundColor: '#ffffff',
    icon: path.join(__dirname, '../../public/icon.png'),
    show: false,
  });

  const isDev = !app.isPackaged;
  const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';

  if (isDev) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    markWindowShown();
  });

  // If the renderer paints but never signals ready-to-show (rare, but it is the
  // difference between "invisible window" and "verified launch"), record the
  // launch anyway once the first page load completed.
  mainWindow.webContents.once('did-finish-load', () => markWindowShown());

  // DevTools console → in-app log ring. Electron 31 passes packed args
  // (event, level, message, line, sourceId); newer builds pass one event object,
  // so read both shapes instead of guessing the version.
  mainWindow.webContents.on('console-message' as never, ((...args: unknown[]) => {
    const first = args[0] as { level?: unknown; message?: unknown } | undefined;
    if (first && typeof first === 'object' && 'message' in first) {
      pushLog(String(first.level ?? 'info'), String(first.message ?? ''));
      return;
    }
    const level = Number(args[1]);
    const names = ['debug', 'info', 'warning', 'error'];
    pushLog(names[level] || 'info', String(args[2] ?? ''), typeof args[4] === 'string' ? (args[4] as string) : undefined);
  }) as never);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // SECURITY (v1.10): the renderer may never navigate itself anywhere else.
  // A compromised renderer must not be able to point the window at an
  // attacker page (phishing the user, or loading remote script). The app's
  // own dev-server/file loads are the only allowed navigations.
  mainWindow.webContents.on('will-navigate', (e, url) => {
    const ok = app.isPackaged
      ? url.startsWith('file://')
      : url.startsWith('file://') || url.startsWith('http://localhost:5173');
    if (!ok) {
      e.preventDefault();
      writeStartupError('navigation-blocked', url.slice(0, 300));
    }
  });

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    writeStartupError('render-process-gone', details?.reason || 'unknown');
  });

  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    writeStartupError('did-fail-load', `${code} ${desc} ${url}`);
  });
}

// ---- Developer mode ---------------------------------------------------------
// A real DevTools window (detached, so it does not fight the app layout) plus a
// bounded ring buffer of renderer console lines, so the in-app Logs view shows
// exactly what DevTools shows. Nothing here is faked: if the window is gone the
// handlers report `supported:false` instead of pretending to have opened it.
const LOG_RING_MAX = 400;
const logRing: Array<{ at: string; level: string; text: string; source?: string }> = [];

function pushLog(level: string, text: string, source?: string): void {
  logRing.push({ at: new Date().toISOString(), level, text: String(text).slice(0, 2000), source });
  if (logRing.length > LOG_RING_MAX) logRing.splice(0, logRing.length - LOG_RING_MAX);
}

function setupIPC(): void {
  ipcMain.handle('settings:get', () => transformProviderKeys(loadSettings(), 'decrypt'));

  ipcMain.handle('settings:save', (_, settings) => {
    // Defensive at the trust boundary too: a renderer holding an un-hydrated store
    // must not be able to delete providers, permissions or history from the file.
    // The merge keeps every key the incoming object omits, and refuses a silent
    // "wipe all providers" unless the caller marks it deliberate.
    const { merged, blockedWipe } = mergeSettings(loadSettings(), settings as Record<string, unknown>);
    saveSettings(transformProviderKeys(merged, 'encrypt'));
    if (blockedWipe) console.warn('settings:save — refused a stale empty aiProviders list');
    return { success: true, blockedWipe };
  });

  ipcMain.handle('project:list', () => {
    try {
      const files = fs.readdirSync(PROJECTS_DIR);
      return files
        .filter((f) => f.endsWith('.json'))
        .map((f) => {
          try {
            return JSON.parse(fs.readFileSync(path.join(PROJECTS_DIR, f), 'utf-8'));
          } catch {
            return null;
          }
        })
        .filter(Boolean);
    } catch (error) {
      console.error('Failed to list projects:', error);
      return [];
    }
  });

  ipcMain.handle('project:create', (_, project) => {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    // Write complete records: every array field a component may render must exist.
    const newProject = {
      id,
      name: typeof project?.name === 'string' ? project.name : 'Untitled',
      description: typeof project?.description === 'string' ? project.description : '',
      type: project?.type || 'other',
      tags: Array.isArray(project?.tags) ? project.tags : [],
      files: [],
      agentRuns: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'active',
    };
    fs.writeFileSync(path.join(PROJECTS_DIR, id + '.json'), JSON.stringify(newProject, null, 2));
    return newProject;
  });

  ipcMain.handle('project:get', (_, id) => {
    const filePath = path.join(PROJECTS_DIR, id + '.json');
    if (fs.existsSync(filePath)) {
      try {
        return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      } catch (error) {
        console.error('Corrupt project file:', filePath, error);
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('project:update', (_, id, updates) => {
    const filePath = path.join(PROJECTS_DIR, id + '.json');
    if (fs.existsSync(filePath)) {
      let project: Record<string, unknown> = {};
      try {
        project = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      } catch (error) {
        console.error('Corrupt project file:', filePath, error);
      }
      const updatedProject = {
        ...project,
        ...updates,
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(filePath, JSON.stringify(updatedProject, null, 2));
      return updatedProject;
    }
    return null;
  });

  ipcMain.handle('project:delete', (_, id) => {
    const filePath = path.join(PROJECTS_DIR, id + '.json');
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      return { success: true };
    }
    return { success: false, error: 'Project not found' };
  });

  // NOTE: files:pick / folder:pick are registered by registerSystemAccessHandlers()
  // (systemAccess.ts) — do NOT register them here again; Electron throws
  // "Attempted to register a second handler" and aborts the rest of setupIPC.

  ipcMain.handle('file:upload', async (_, options?: { projectId?: string; filePath?: string }) => {
    const projectId = options?.projectId || (loadSettings().lastProjectId as string) || 'default';
    const uploadsDir = path.join(PROJECTS_DIR, 'uploads', projectId);
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

    const uploadedFiles: Array<{ name: string; path: string; size: number }> = [];

    // Accept either an explicit filePath (new) or open a dialog (legacy)
    const filePaths: string[] = [];
    if (options?.filePath) {
      filePaths.push(options.filePath);
    } else {
      if (!mainWindow) return { canceled: true, error: 'No active window' };
      const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg'] },
          { name: 'Documents', extensions: ['pdf'] },
          { name: '3D Models', extensions: ['obj', 'fbx', 'glb', 'gltf'] },
          { name: 'All Files', extensions:['*'] },
        ],
      });
      if (result.canceled) return { canceled: true };
      filePaths.push(...result.filePaths);
    }

    for (const filePath of filePaths) {
      const fileName = path.basename(filePath);
      const destPath = path.join(uploadsDir, fileName);
      try {
        fs.copyFileSync(filePath, destPath);
        uploadedFiles.push({ name: fileName, path: destPath, size: fs.statSync(destPath).size });
      } catch (error) {
        console.error('Failed to copy file:', filePath, error);
      }
    }

        return { files: uploadedFiles };
  });

  // Upload an asset file from an in-memory buffer (used by Assets.tsx drag+drop
  // and Knowledge.tsx paste). Writes the buffer straight to the project's
  // uploads dir so the renderer never ships a temp file path to the OS dialog.
  ipcMain.handle('file:upload-buffer', async (_, options: {
    projectId?: string;
    fileName: string;
    mimeType?: string;
  }, buffer: { type: 'Buffer'; data: number[] }) => {
    const projectId = options?.projectId || (loadSettings().lastProjectId as string) || 'default';
    const uploadsDir = path.join(PROJECTS_DIR, 'uploads', projectId);
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

    const fileName = options.fileName;
    const destPath = path.join(uploadsDir, fileName);
    try {
      fs.writeFileSync(destPath, Buffer.from(buffer.data));
      return {
        ok: true,
        file: {
          name: fileName,
          path: destPath,
          size: fs.statSync(destPath).size,
          mimeType: options.mimeType || '',
        },
      };
    } catch (error) {
      console.error('Failed to write buffer file:', error);
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  // Real MCP client: spawns the repo's MCP servers over stdio JSON-RPC.
  registerMCPHandlers(ipcMain);
  ipcMain.handle('agent:run', async () => {
    // The agent engine runs in the renderer (deterministic, no LLM required). This
    // handler exists for the Electron path; the renderer does the work directly.
    return { status: 'completed', note: 'Agent ran in the renderer engine' };
  });
  ipcMain.handle('agent:status', async () => ({ status: 'executing' }));

  registerAIHandlers();
  registerExportHandlers();
  registerSkillsHandlers();
  registerSystemAccessHandlers();
  registerWebAccessHandlers();
  registerUpdateHandlers();

  // Voice (v1.9) — local whisper STT + the DAEDALUS voice (edge-tts).
  ipcMain.handle('stt:status', () => sttStatus());
  ipcMain.handle('stt:transcribe', (_e, audio: { base64: string; mime?: string }, language?: string) => {
    if (!audio || typeof audio.base64 !== 'string' || !audio.base64) {
      return Promise.resolve({ ok: false, error: 'empty audio payload', stage: 'transcribe' });
    }
    return sttTranscribe(audio, language);
  });
  ipcMain.handle('tts:speak', (_e, text: string, voice?: string) => {
    if (typeof text !== 'string' || !text.trim()) return Promise.resolve({ ok: false, error: 'empty text' });
    return ttsSpeak(text, voice);
  });
  ipcMain.handle('tts:stop', () => {
    ttsStop();
    return { ok: true };
  });
  ipcMain.handle('tts:status', () => ttsStatus());
  ipcMain.handle('stt:model:get', () => ({ model: sttModel(), models: STT_MODELS }));
  ipcMain.handle('stt:model:set', (_e, id: unknown) => {
    if (typeof id !== 'string') return { ok: false, error: 'model id must be a string' };
    return sttSetModel(id);
  });

  // Google voice (v1.13) — the optional second engine. The key travels with the
  // call (the renderer holds the decrypted settings), and the answer is always
  // what Google actually said: a 403/429 comes back verbatim so the user reads
  // the real reason instead of an invented one.
  ipcMain.handle('voice:google-status', (_e, apiKey?: unknown) =>
    googleVoiceStatus({ apiKey: typeof apiKey === 'string' ? apiKey : '' }));
  ipcMain.handle('voice:google-transcribe', (_e, audio?: unknown, apiKey?: unknown, language?: unknown) => {
    const a = (audio || {}) as { base64?: unknown; mime?: unknown };
    if (typeof a.base64 !== 'string' || !a.base64) {
      return Promise.resolve({ ok: false, error: 'empty audio payload' });
    }
    return googleTranscribe({
      apiKey: typeof apiKey === 'string' ? apiKey : '',
      base64: a.base64,
      mime: typeof a.mime === 'string' ? a.mime : undefined,
      language: typeof language === 'string' ? language : undefined,
    });
  });
  ipcMain.handle('voice:google-tts', (_e, text?: unknown, apiKey?: unknown, voice?: unknown) => {
    if (typeof text !== 'string' || !text.trim()) return Promise.resolve({ ok: false, error: 'empty text' });
    return googleTts({
      apiKey: typeof apiKey === 'string' ? apiKey : '',
      text,
      voice: typeof voice === 'string' ? voice : undefined,
    });
  });
  ipcMain.handle('voice:engine:get', () => ({ engine: voiceEngine, engines: VOICE_ENGINES }));
  ipcMain.handle('voice:engine:set', (_e, id: unknown) => {
    if (id !== 'local' && id !== 'google') return { ok: false, error: 'unknown voice engine: ' + String(id) };
    voiceEngine = id;
    return { ok: true, engine: voiceEngine };
  });

  // Offline co-pilot (v1.11) — probe the local OpenAI-compatible server (LM
  // Studio on 1234). Lives in the main process: no CORS/CSP involvement and the
  // answer is always what the server actually said (or the real socket error).
  ipcMain.handle('local:probe', (_e, baseUrl?: unknown) =>
    localProbe(typeof baseUrl === 'string' && baseUrl ? baseUrl : undefined));

  // The voice relay's inner step (v1.12): the LOCAL model formulates the turn
  // that the main API will see. Runs here (no CORS, bounded timeout); a missing
  // LM Studio answers ok:false and the renderer falls back to a direct send.
  ipcMain.handle('local:chat', (_e, baseUrl?: unknown, messages?: unknown, opts?: unknown) =>
    localChat(
      typeof baseUrl === 'string' && baseUrl ? baseUrl : undefined,
      Array.isArray(messages)
        ? messages.filter((m): m is { role: string; content: string } =>
            !!m && typeof (m as { role?: unknown }).role === 'string' && typeof (m as { content?: unknown }).content === 'string')
        : [],
      opts && typeof opts === 'object' ? (opts as { model?: string; maxTokens?: number }) : {},
    ));

  ipcMain.handle('system:info', () => ({
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron,
    nodeVersion: process.versions.node,
    appVersion: app.getVersion(),
    isDev: !app.isPackaged,
  }));

  ipcMain.handle('system:openExternal', (_, url) => {
    shell.openExternal(typeof url === 'string' && url ? url : opencodeAuthPaths.url);
  });

  // Developer mode — real DevTools + the log ring buffer behind the Logs view.
  // Window controls for the custom title bar. Every action is a plain window
  // operation — no capability is granted here that the OS frame did not already
  // give the user.
  const windowState = () => ({
    maximized: !!mainWindow?.isMaximized(),
    minimized: !!mainWindow?.isMinimized(),
    focused: !!mainWindow?.isFocused(),
    fullScreen: !!mainWindow?.isFullScreen(),
  });

  const pushWindowState = () => mainWindow?.webContents.send('window:state', windowState());

  if (mainWindow) {
    // Registered through one widened signature: the event-name union is wider
    // than any single `on()` overload, and the listener shape is identical for
    // all of them (no arguments, just "the window state changed").
    const on = (mainWindow as unknown as { on: (event: string, cb: () => void) => void }).on.bind(mainWindow);
    for (const ev of ['maximize', 'unmaximize', 'minimize', 'restore', 'focus', 'blur', 'enter-full-screen', 'leave-full-screen']) {
      on(ev, pushWindowState);
    }
  }

  ipcMain.handle('window:state', () => windowState());

  ipcMain.handle('window:control', (_e, action: string) => {
    if (!mainWindow) return { ok: false, state: windowState() };
    switch (action) {
      case 'minimize':
        mainWindow.minimize();
        break;
      case 'toggle-maximize':
        if (mainWindow.isMaximized()) mainWindow.unmaximize();
        else mainWindow.maximize();
        break;
            case 'toggle-fullscreen':
        mainWindow.setFullScreen(!mainWindow.isFullScreen());
        break;
      case 'close':
        mainWindow.close();
        break;
      default:
        return { ok: false, reason: `unknown window action: ${action}`, state: windowState() };
    }
    pushWindowState();
    return { ok: true, state: windowState() };
  });

  // Interface scale (v1.7) — the Appearance font size. `setZoomFactor` is the
  // primitive that scales text and layout together and keeps 100vh equal to the
  // window; a CSS zoom on the root does neither. The factor is clamped here as
  // well as in the renderer, so a bad value can never leave the window unusable
  // (0.8×–1.5× covers the 12–18px range with headroom).
  ipcMain.handle('ui:set-zoom', (e, factor: number) => {
    const f = Math.min(1.5, Math.max(0.8, Number(factor) || 1));
    e.sender.setZoomFactor(f);
    return e.sender.getZoomFactor();
  });

  ipcMain.handle('devtools:toggle', () => {
    if (!mainWindow) return { open: false, supported: false };
    const wc = mainWindow.webContents;
    if (wc.isDevToolsOpened()) {
      wc.closeDevTools();
      return { open: false, supported: true };
    }
    wc.openDevTools({ mode: 'detach' });
    return { open: true, supported: true };
  });

  ipcMain.handle('devtools:status', () => ({
    open: !!mainWindow?.webContents.isDevToolsOpened(),
    supported: !!mainWindow,
  }));

  ipcMain.handle('logs:list', () => logRing.slice().reverse());
  ipcMain.handle('logs:clear', () => {
    logRing.length = 0;
    return { success: true };
  });

  ipcMain.handle('logs:write', (_, level: string, text: string) => {
    pushLog(typeof level === 'string' ? level : 'info', text);
    return { success: true };
  });

  // Startup diagnostics: the exact file the Logs view tells the user to open.
  ipcMain.handle('logs:startup', () => {
    try {
      const file = path.join(DATA_DIR, 'startup-errors.log');
      if (!fs.existsSync(file)) return { exists: false, path: file, text: '' };
      return { exists: true, path: file, text: fs.readFileSync(file, 'utf-8').slice(-8000) };
    } catch (err) {
      return { exists: false, path: '', text: String(err) };
    }
  });
}

// ---- OpenCode account detection -------------------------------------------
// The installed OpenCode app/CLI stores its credentials in auth.json under the
// XDG-style data dir. Read-only detection: if a Zen API key exists we surface
// it (it is immediately encrypted at rest by the normal settings:save path);
// otherwise we report honestly. Only a fixed allowlist of paths is read.
const opencodeAuthPaths = {
  candidates: [
    path.join(app.getPath('home'), '.local', 'share', 'opencode', 'auth.json'),
    path.join(app.getPath('appData'), 'opencode', 'auth.json'),
    path.join(app.getPath('home'), '.config', 'opencode', 'auth.json'),
    path.join(app.getPath('home'), 'AppData', 'Local', 'opencode', 'auth.json'),
  ],
  url: 'https://opencode.ai/zen',
};

function readOpencodeAuth(): { found: boolean; source?: string; apiKey?: string; accounts?: string[]; error?: string } {
  for (const candidate of opencodeAuthPaths.candidates) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const raw = JSON.parse(fs.readFileSync(candidate, 'utf-8'));
      // opencode auth.json shape: { "api.opencode.ai": { "type": "api", "key": "..." }, ... }
      const entry = raw['api.opencode.ai'] || raw['opencode'] || raw['zen'] || raw;
      const key = typeof entry === 'object' && entry ? (entry.key || entry.apiKey || entry.api_key) : null;
      if (typeof key === 'string' && key.length > 8) {
        return {
          found: true,
          source: candidate,
          apiKey: key,
          accounts: Object.keys(raw).filter(k => k !== 'github' && k !== 'githubcopilot'),
        };
      }
    } catch {
      // unreadable/corrupt file → try the next candidate
    }
  }
  return {
    found: false,
    error: 'No OpenCode auth.json found (checked ~/.local/share/opencode and %APPDATA%/opencode). Sign in at opencode.ai/zen, then press Detect again.',
  };
}

ipcMain.handle('opencode:detect', () => readOpencodeAuth());

// ---- Startup must never die silently --------------------------------------
// A packaging mistake (a native module packed into app.asar) used to kill the
// process before any window existed — no dialog, no log, nothing to debug. Any
// uncaught error is now written next to settings.json AND into the log ring, so
// "it does not open" always has a real cause attached to it.
function writeStartupError(kind: string, err: unknown): void {
  errorsThisRun = true;
  const message = err instanceof Error ? (err.stack || err.message) : String(err);
  try {
    ensureDirectories();
    fs.appendFileSync(
      path.join(DATA_DIR, 'startup-errors.log'),
      `[${new Date().toISOString()}] ${kind}: ${message}\n`
    );
  } catch {
    // disk trouble must not recurse into another crash
  }
  pushLog('error', `${kind}: ${message}`);
  console.error('[startup]', kind, message);
  showStartupDialog(kind, message);
}

// A native dialog is the only surface that exists before (or without) a window,
// so a launch that fails must use it. Shown once per run to avoid a dialog storm
// when a failing subsystem retries.
let startupDialogShown = false;
function showStartupDialog(kind: string, message: string): void {
  if (startupDialogShown || !app.isReady()) return;
  startupDialogShown = true;
  try {
    dialog.showErrorBox(
      'DAEDALUS Studio — startup problem',
      `${kind}\n\n${message}\n\nThe full log is next to settings.json:\n${path.join(DATA_DIR, 'startup-errors.log')}`
    );
  } catch {
    // dialog itself failed — the file log above is still written
  }
}

process.on('uncaughtException', (err) => writeStartupError('uncaughtException', err));
process.on('unhandledRejection', (reason) => writeStartupError('unhandledRejection', reason));

app.whenReady().then(() => {
  ensureDirectories();
  setupPermissionHandlers();
  // Each subsystem is isolated: one broken subsystem degrades a feature, it
  // never prevents the window from opening.
  const boot: Array<[string, () => void]> = [
    ['db', () => registerDbIpc()],
    ['ipc', () => setupIPC()],
  ];
  for (const [name, fn] of boot) {
    try {
      fn();
    } catch (err) {
      writeStartupError('boot:' + name, err);
    }
  }

  // Probe the WASM database early so a driver problem is reported in the startup
  // log instead of surfacing later as a mystery "no data" state. Every db error
  // is now contained: the app runs with the ledger degraded, it never dies.
  void dbHealth()
    .then((health) => {
      pushLog(health.ok ? 'info' : 'error', `db ${health.ok ? 'ready' : 'unavailable'} — ${health.path || ''}${health.driverError ? ' :: ' + health.driverError : ''}`);
      if (!health.ok) writeStartupError('db', health.driverError || 'database unavailable');
    })
    .catch((err) => writeStartupError('db', err));

  createWindow();

  // One-time migration (recorded in settings, so it runs once per version): the
  // old build persisted every built-in as `enabled:false`, which made each MCP
  // call fail. Every server that really answers on this machine is switched on
  // during the migration only — after it, the user's own toggles are final and
  // boot never re-enables anything.
  if (mcpMigrationPending()) {
    void repairMcpServers()
      .then((r) => {
        markMcpMigrated();
        pushLog('info', `mcp fleet reconciled once — enabled ${r.enabled.length} server(s)` + (r.skipped.length ? `, left off: ${r.skipped.map((s) => s.id).join(', ')}` : ''));
      })
      .catch((err) => writeStartupError('mcp-repair', err));
  } else {
    pushLog('info', 'mcp fleet left exactly as configured');
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('will-quit', () => {
  // Voice services are children; let go of them cleanly.
  sttShutdown();
  ttsShutdown();
  // MCP servers are children too: a quit must not leave orphan node/python
  // processes holding the repo's files or Revit's port.
  try {
    stopAllMcpServers();
  } catch (err) {
    writeStartupError('mcp-shutdown', err);
  }
  // The database lives in memory between debounced flushes; a quit must not
  // drop the last few writes.
  try {
    const res = flushDb();
    if (!res.ok) writeStartupError('db-flush', res.error || 'flush failed');
  } catch (err) {
    writeStartupError('db-flush', err);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
