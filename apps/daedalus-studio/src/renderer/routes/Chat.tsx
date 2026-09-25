import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useChatStore, type ChatTurn } from '../stores/chatStore';
import { useSettingsStore } from '../stores/settingsStore';
import { Button } from '../components/shared/Button';
import { EmptyState } from '../components/shared/EmptyState';
import {
  addMemory, deleteMemory, updateMemory, loadMemories, type MemoryItem,
} from '../services/memories';
import { relayVoiceTurn } from '../services/voiceRelay';
import {
  recordToWhisper, speak, speakUntilDone, stopPlayback, loadVoiceEngine, type RecordingState,
} from '../services/voice';
import { BUILTIN_FREE_PROVIDER, getActiveProviderConfig } from '../services/aiService';
import { loadPermissions, savePermission, type PermissionState, type PermissionKey } from '../services/permissions';
import { applyThemePack, applySkin, getSkin, getTheme, normalizeSkin, type SkinId } from '../services/themes';
import { ICON_SETS, normalizeIconSet, type IconSetId } from '../components/shared/osGlyphs';
import { PowerSwitch } from '../components/chat/PowerSwitch';
import { PermissionDrawer } from '../components/chat/PermissionDrawer';
import { ThemePicker } from '../components/chat/ThemePicker';
import { ContextInspector, type SourceItem, type ArtifactItem } from '../components/chat/ContextInspector';
import { consumeChatDraft } from '../services/meshHandoff';
import { MessageActions } from '../components/chat/MessageActions';
import { CodeBlock } from '../components/chat/CodeBlock';
import { TASK_MODES, modeLabel, taskProgress, STATUS_CLASS, STATUS_GLYPH } from '../services/taskRunner';
import { CHAT_FONT_PX, chatFontStep, normalizeChatFont, type ChatFontSize } from '../services/uiScale';
import type { ProviderConfig } from '../types/electron';
import type { GeneratedImageTurn } from '../services/agentLoop';

type FontSize = ChatFontSize;

export function Chat() {
  const conversations = useChatStore((s) => s.conversations);
  const activeId = useChatStore((s) => s.activeId);
  const runs = useChatStore((s) => s.runs);
  const taskMode = useChatStore((s) => s.taskMode);
  const setTaskMode = useChatStore((s) => s.setTaskMode);
  const pending = useChatStore((s) => s.pendingByConv[activeId] || []);
  const agentQuestion = useChatStore((s) => s.agentQuestion);
  const answerAgentQuestion = useChatStore((s) => s.answerAgentQuestion);
  const dismissAgentQuestion = useChatStore((s) => s.dismissAgentQuestion);
  const { hydrate, newConversation, selectConversation, renameConversation, deleteConversation, clearActive, send, sendTask, stopRun, queueMessage, drainPending } = useChatStore.getState();

  const run = runs[activeId];
  const conv = conversations.find((c) => c.id === activeId);

  const settings = useSettingsStore((s) => s.settings);
  const loadSettings = useSettingsStore((s) => s.loadSettings);
  const saveSettings = useSettingsStore((s) => s.saveSettings);

  const [input, setInput] = useState('');
  const [railOpen, setRailOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [permDrawer, setPermDrawer] = useState(false);
  const [themePicker, setThemePicker] = useState(false);
  const [perms, setPerms] = useState<PermissionState | null>(null);
  const [fontScale, setFontScale] = useState<FontSize>('md');
  const [memPanel, setMemPanel] = useState(false);
  const [memPanelEditingId, setMemPanelEditingId] = useState<string | null>(null);
  const [memItems, setMemItems] = useState<MemoryItem[]>([]);
  const [newMem, setNewMem] = useState('');
  const [recording, setRecording] = useState<RecordingState | false>(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [talkMode, setTalkMode] = useState(false); // 🎧 voice conversation (hands-free)
  const [folders, setFolders] = useState<string[]>([]);
  const [attachedFiles, setAttachedFiles] = useState<string[]>([]);
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [tasksOpen, setTasksOpen] = useState(true);
  // Images the user attached to the next message (paste, drop, or 📷).
  const [pendingImages, setPendingImages] = useState<Array<{ name: string; dataUrl: string }>>([]);
  const [dropping, setDropping] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const sttRef = useRef<{ stop: () => void } | null>(null);
  // Conversation loop bookkeeping — refs so async voice callbacks see fresh flags.
  const talkRef = useRef(false);
  const talkFailsRef = useRef(0);
  const prevRunRef = useRef(false);

  useEffect(() => { void hydrate(); }, [hydrate]);
  useEffect(() => { void loadSettings(); }, [loadSettings]);

  // MCP Mesh hands off the chain it just proved works: the composer arrives
  // filled, the caret is in it, and the user still decides to send.
  useEffect(() => {
    const draft = consumeChatDraft();
    if (!draft) return;
    setInput(draft);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  // Permissions + workspace + appearance bootstrap.
  useEffect(() => {
    void (async () => {
      setPerms(await loadPermissions());
      // Which voice engine the mic and the voice button use (v1.13). Loaded once,
      // cached in the service; the Settings card writes the same main-process state.
      void loadVoiceEngine();
      try {
        const raw = await window.electronAPI.getSettings();
        const ws = (raw.workspace || {}) as { folders?: unknown; attachedFiles?: unknown };
        const app = (raw.appearance || {}) as { chatFontSize?: unknown; themeId?: unknown };
        if (Array.isArray(ws.folders)) setFolders(ws.folders.filter((f): f is string => typeof f === 'string'));
        if (Array.isArray(ws.attachedFiles)) setAttachedFiles(ws.attachedFiles.filter((f): f is string => typeof f === 'string'));
        setFontScale(normalizeChatFont(app.chatFontSize));
        if (typeof app.themeId === 'string') applyThemePack(app.themeId);
      } catch { /* browser preview */ }
    })();
  }, []);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }, []);

  const changePermission = useCallback(async (key: PermissionKey, value: boolean) => {
    try {
      setPerms(await savePermission(key, value));
      flash(key === 'computer'
        ? (value ? '⚡ Computer access ON — the agent can run commands now. Everything is logged in the Run tab.' : 'Computer access OFF.')
        : (value ? 'Permission enabled.' : 'Permission disabled — the agent will be refused with the switch name.'));
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Could not save permission.');
    }
  }, [flash]);

  // ---- Theme / font helpers ----
  const activeTheme = getTheme(settings.appearance && (settings.appearance as unknown as { themeId?: string }).themeId);
  const activeSkin = getSkin((settings.appearance as unknown as { skin?: string })?.skin);
  const activeIconSet = normalizeIconSet((settings.appearance as unknown as { iconSet?: string })?.iconSet);
  const appearanceBase = settings.appearance || { theme: 'light' as const, fontSize: 14, sidebarCollapsed: false };
  const pickTheme = (id: string) => {
    applyThemePack(id);
    setThemePicker(false);
    void saveSettings({ appearance: { ...appearanceBase, themeId: id } } as never);
    flash('تم اعمال شد · ' + getTheme(id).name);
  };
  const pickSkin = (id: SkinId) => {
    applySkin(id);
    void saveSettings({ appearance: { ...appearanceBase, skin: id } } as never);
    flash('سطح تغییر کرد · ' + getSkin(id).name);
  };
  const pickIconSet = (id: IconSetId) => {
    void saveSettings({ appearance: { ...appearanceBase, iconSet: id } } as never);
    flash('قلم آیکون · ' + (ICON_SETS.find((s) => s.id === id)?.name || id));
  };
  // The scale is applied once, on the chat root, and every text size in here is
  // em-based — an earlier version set absolute px on messages and left the panel
  // and card at fixed 10-11px, so the control looked broken.
  const FONT_LABEL: Record<FontSize, string> = { sm: 'کوچک', md: 'متوسط', lg: 'بزرگ', xl: 'بزرگتر' };
  // A- / A+ step one size and stop at the ends. The old control cycled
  // (sm to md to lg and back to sm), so the button labelled A+ shrank the text
  // instead of increasing it — the bug that made "increase the font" feel dead.
  const bumpChatFont = (dir: -1 | 1) => {
    const next = chatFontStep(fontScale, dir);
    if (next === fontScale) return;
    setFontScale(next);
    void saveSettings({ appearance: { ...(settings.appearance || { theme: 'light', fontSize: 14, sidebarCollapsed: false }), chatFontSize: next } } as never);
    flash('اندازهٔ متن · ' + FONT_LABEL[next]);
  };

  // ---- Workspace: grant/revoke folders + files (persisted) ----
  const persistWorkspace = async (nextFolders: string[], nextFiles: string[]) => {
    setFolders(nextFolders);
    setAttachedFiles(nextFiles);
    try {
      const raw = await window.electronAPI.getSettings();
      const ws = (raw.workspace || {}) as Record<string, unknown>;
      await window.electronAPI.saveSettings({ ...raw, workspace: { ...ws, folders: nextFolders, attachedFiles: nextFiles } });
    } catch { /* browser preview */ }
  };
  const grantFolder = async () => {
    try {
      const res = await window.electronAPI.pickFolder();
      if (res.canceled || !res.folder) return;
      if (!folders.includes(res.folder)) await persistWorkspace([...folders, res.folder], attachedFiles);
      setInspectorOpen(true);
      flash('پوشه اضافه شد · ' + res.folder);
    } catch { flash('Folder picker needs the desktop app.'); }
  };
  const attachFiles = async () => {
    try {
      // `files:pick` resolves to { canceled, files } in the main process; the
      // loose cast keeps this working whatever the shared type declaration says
      // (another surface in the repo declares it as a bare string[]).
      const raw = (await window.electronAPI.pickFiles()) as unknown;
      const list: string[] = Array.isArray(raw)
        ? raw.filter((f): f is string => typeof f === 'string')
        : (((raw as { files?: unknown } | null)?.files as unknown[]) || []).filter((f): f is string => typeof f === 'string');
      if (!list.length) return;
      const merged = [...attachedFiles];
      for (const f of list) if (!merged.includes(f)) merged.push(f);
      await persistWorkspace(folders, merged);
      setInspectorOpen(true);
      flash(list.length + ' file(s) attached.');
    } catch { flash('File picker needs the desktop app.'); }
  };

  // ---- Sources/artifacts harvesting from finished turns ----
  useEffect(() => {
    if (!conv) return;
    const nextSources: SourceItem[] = [];
    const nextArtifacts: ArtifactItem[] = [];
    for (const m of conv.messages) {
      for (const s of m.steps || []) {
        if (s.kind !== 'tool') continue;
        const urls = extractUrls(s.detail || '');
        for (const u of urls.slice(0, 4)) {
          if (!nextSources.some((x) => x.url === u)) nextSources.push({ url: u, title: titleFromDetail(s.detail || '') || u, at: s.at });
        }
        if ((s.name === 'design_preview' || s.name === 'design_execute') && s.ok) {
          nextArtifacts.push({ kind: 'design', label: s.summary || s.name, at: s.at });
        }
        if (s.name === 'export_report' && s.ok && s.detail) {
          nextArtifacts.push({ kind: 'report', label: s.summary || 'report', path: s.detail, at: s.at });
        }
      }
      if (m.design) nextArtifacts.push({ kind: 'design', label: 'طرح ' + m.design.seed, at: m.at });
    }
    if (nextSources.length !== sources.length || nextArtifacts.length !== artifacts.length) {
      setSources(nextSources);
      setArtifacts(nextArtifacts);
    }
  }, [conv, sources.length, artifacts.length]);

  const refreshMemories = useCallback(async () => {
    setMemItems(await loadMemories());
  }, []);
  useEffect(() => { void refreshMemories(); }, [refreshMemories]);

  // Keep rendering the active conversation even while other chats stream.
  const messages = conv?.messages || [];

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, run?.liveText, run?.steps.length]);

  // ---- Ctrl/Cmd+K quick-action palette ----
  const paletteActions = useMemo(() => ([
    { id: 'new', label: 'New chat', fa: 'چت جدید', run: () => newConversation() },
    { id: 'folder', label: 'Attach project folder', fa: 'اضافه کردن پوشه پروژه', run: () => void grantFolder() },
    { id: 'files', label: 'Attach files', fa: 'پیوست فایل‌ها', run: () => void attachFiles() },
    { id: 'perms', label: 'Toggle permissions drawer', fa: 'مجوزهای ایجنت', run: () => setPermDrawer((v) => !v) },
    { id: 'theme', label: 'Change theme', fa: 'تغییر تم', run: () => setThemePicker(true) },
    { id: 'inspector', label: 'Toggle context inspector', fa: 'پنل کانتکست', run: () => setInspectorOpen((v) => !v) },
    { id: 'export', label: 'Export conversation (Markdown)', fa: 'خروجی مکالمه', run: () => void exportConversation() },
    { id: 'clear', label: 'Clear current conversation', fa: 'پاک کردن مکالمه', run: () => clearActive() },
  ]), [folders, attachedFiles, conversations]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false);
        if (run) void stopRun();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [run, stopRun]);

  const activeProvider = settings.aiProviders?.find((p) => p.enabled && (p.models || []).some((m) => m.enabled));
  const activeModel = activeProvider?.models?.find((m) => m.enabled);
  // No configured provider is not "no AI": the keyless Kilo free tier answers.
  const usingBuiltin = !activeProvider;



  const startVoice = async () => {
    if (recording) {
      sttRef.current?.stop();
      sttRef.current = null;
      setRecording(false);
      return;
    }
    setVoiceNotice(null);
    // Single path: record → LOCAL whisper (faster-whisper turbo, CUDA). The old
    // Web Speech and provider paths were dead in packaged Electron.
    const lang = /[\u0600-\u06FF]/.test(input) ? 'fa' : undefined; // undefined = auto-detect
    try {
      const handle = await recordToWhisper(
        // Conversation stops on its own: 1.6s of silence after speech, 45s cap.
        { language: lang, autoStop: talkRef.current ? { silenceMs: 1600, maxMs: 45_000 } : undefined },
        {
          onPartial: (t) => { if (t === 'در حال رونویسی…') setRecording('transcribing'); },
          onFinal: (t) => {
            if (talkRef.current) {
              // Conversation: the transcript IS the message — send it now.
              talkFailsRef.current = 0;
              void doSend(t);
            } else {
              setInput((cur) => (cur + ' ' + t).trimStart());
            }
          },
          onError: (m) => {
            setVoiceNotice('Voice: ' + m);
            if (talkRef.current) {
              // Soft failure: retry the loop — but three strikes and the
              // conversation stops with the real reason (never a silent spin).
              talkFailsRef.current += 1;
              if (talkFailsRef.current >= 3) { toggleTalk(false); return; }
              setTimeout(() => { if (talkRef.current && !sttRef.current) void startVoice(); }, 1500);
            }
          },
          onEnd: () => { setRecording(false); sttRef.current = null; },
        }
      );
      sttRef.current = handle;
      setRecording('recording');
    } catch (err) {
      setVoiceNotice('Mic unavailable: ' + (err instanceof Error ? err.message : 'unknown'));
      setRecording(false);
    }
  };

  const doSpeak = (text: string) => {
    if (speaking) {
      stopPlayback();
      setSpeaking(false);
      return;
    }
    const lang = /[\u0600-\u06FF]/.test(text) ? 'fa' : 'en';
    const r = speak(text, lang);
    setSpeaking(r.ok);
    if (r.ok) {
      // The stream ends without an explicit event reaching this component;
      // clear the speaking state after a generous ceiling so the button resets.
      setTimeout(() => setSpeaking(false), 90_000);
    }
  };

  // ---- Images: paste, drop, or pick. Read in the renderer (no permission needed),
  // sent as real content parts, and usable as references for image_generate. ----
  const readImageFiles = useCallback(async (files: File[]) => {
    const accepted = files.filter((f) => /^image\/(png|jpeg|webp|gif)$/i.test(f.type) && f.size <= 12 * 1024 * 1024);
    if (!accepted.length) {
      if (files.length) flash('Only PNG / JPEG / WebP images up to 12 MB are supported.');
      return;
    }
    const loaded = await Promise.all(accepted.map((f) => new Promise<{ name: string; dataUrl: string } | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? { name: f.name || 'pasted-image', dataUrl: reader.result } : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(f);
    })));
    const ok = loaded.filter((x): x is { name: string; dataUrl: string } => !!x);
    if (!ok.length) { flash('Could not read those images.'); return; }
    setPendingImages((cur) => [...cur, ...ok].slice(0, 6));
  }, [flash]);

  const onPasteImages = (e: React.ClipboardEvent) => {
    const files = Array.from(e.clipboardData?.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); void readImageFiles(files); }
  };

  const onDropImages = (e: React.DragEvent) => {
    e.preventDefault();
    setDropping(false);
    const files = Array.from(e.dataTransfer?.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length) void readImageFiles(files);
  };

  const doSend = async (overrideText?: string) => {
    // overrideText: the voice-conversation transcript (composed with any draft
    // already in the composer). Keyboard/mouse callers pass nothing.
    const rawText = typeof overrideText === 'string'
      ? (input.trim() ? input.trim() + ' ' + overrideText.trim() : overrideText.trim())
      : input;
    const images = pendingImages.map((i) => i.dataUrl);
    if (!rawText.trim() && !images.length) return;
    // Voice relay (v1.12): a spoken transcript first goes to the LOCAL model
    // (formulator); the main API receives the envelope and thus addresses the
    // local peer. Any downgrade is announced — the text is never silently
    // swapped and speech is never dropped (fallback = raw transcript).
    let text = rawText;
    if (typeof overrideText === 'string') {
      try {
        const raw = await window.electronAPI.getSettings();
        const relay = await relayVoiceTurn(rawText, { voiceRelay: (raw as { voiceRelay?: { enabled?: boolean } }).voiceRelay });
        text = relay.sent || rawText;
        if (relay.relayed) flash(`🔁 Relay · فرموله با ${relay.localModel || 'مدل لوکال'}`);
        else if (relay.error) flash(`رونویسی مستقیم رفت — ${relay.error}`);
      } catch { text = rawText; }
    }
    setInput('');
    setPendingImages([]);
    // A spoken transcript is a CONVERSATION, never a task brief: the voice
    // loop must round-trip in seconds (speak → chat → hear → re-arm). It
    // therefore bypasses the task chips even when one is armed for typed
    // briefs — routing speech into the multi-minute task pipeline is exactly
    // what made voice feel dead.
    const fromVoice = typeof overrideText === 'string' && talkRef.current;
    // Busy → QUEUE (v1.10): the message waits and auto-sends when the run
    // finishes. Never dropped, never blocked.
    if (useChatStore.getState().runs[useChatStore.getState().activeId]) {
      queueMessage(text, images.length ? images : undefined, fromVoice ? false : !!taskMode);
      flash('در صف قرار گرفت — بعد از پایان اجرای فعلی خودکار ارسال میشود.');
      inputRef.current?.focus();
      return;
    }
    // Task mode routes the same composer into the task runner: the brief is
    // decomposed, planned and/or built — the user does not send it twice.
    try { await ((taskMode && !fromVoice) ? sendTask(text) : send(text, undefined, images)); } catch { /* error surfaces from store */ }
    inputRef.current?.focus();
  };

  const toggleTalk = (next?: boolean) => {
    const on = typeof next === 'boolean' ? next : !talkMode;
    talkRef.current = on;
    setTalkMode(on);
    if (on) {
      talkFailsRef.current = 0;
      flash('🎧 مکالمهٔ صوتی روشن — حرف بزن؛ خودش می‌فرستد، جواب را می‌شنوی و میک دوباره باز می‌شود.');
      void startVoice();
    } else {
      sttRef.current?.stop();
      sttRef.current = null;
      setRecording(false);
      stopPlayback();
    }
  };

  // Hands-free loop: when a run finishes with conversation mode on, speak the
  // reply to REAL completion (speakUntilDone waits for actual silence), then
  // re-arm the mic. Every exit path flips talkRef first, so nothing re-arms
  // after the user turns it off.
  // Drain the message queue whenever a run for the ACTIVE conversation ends.
  useEffect(() => {
    if (run) return;
    if ((useChatStore.getState().pendingByConv[activeId] || []).length) drainPending(activeId);
    // drainPending re-checks runs[convId] itself; the run transition guards re-entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, activeId]);

  useEffect(() => {
    const wasRunning = prevRunRef.current;
    const isRunning = !!run;
    prevRunRef.current = isRunning;
    if (!wasRunning || isRunning || !talkRef.current) return;
    const msgs = conv?.messages || [];
    const lastMsg = msgs[msgs.length - 1];
    if (!lastMsg || lastMsg.role !== 'assistant' || !lastMsg.content) return;
    const fa = /[؀-ۿ]/.test(lastMsg.content);
    void speakUntilDone(lastMsg.content, fa ? 'fa' : 'en').then(() => {
      if (talkRef.current && !sttRef.current) void startVoice();
    });
    // startVoice intentionally omitted from deps: recreated every render; the
    // wasRunning guard makes re-runs of this effect harmless.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, conv?.messages]);

  const regenerate = async () => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser || run) return;
    try { await send(lastUser.content); } catch { /* surfaced by store */ }
  };

  const exportConversation = async () => {
    if (!conv) return;
    const md = conv.messages.map((m) => '## ' + (m.role === 'user' ? '👤 You · ' + fmtTime(m.at) : '🤖 DAEDALUS · ' + fmtTime(m.at)) + '\n\n' + m.content).join('\n\n---\n\n');
    try {
      const res = await window.electronAPI.exportSave({ defaultFilename: 'daedalus-conversation.md', content: '# ' + conv.title + '\n\n' + md, kind: 'markdown' });
      flash(res.saved ? 'Saved: ' + (res.path || '') : 'Export canceled.');
    } catch { flash('Export needs the desktop app.'); }
  };

  // Autogrow composer.
  const onInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = Math.min(180, el.scrollHeight) + 'px';
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void doSend();
    }
  };

  const suggestions = [
    'یک ویلا دوطبقه 250 متر با 3 اتاق خواب طراحی کن',
    'Search the web for MVRDV DNB headquarters and extract the project data',
    'پوشه پروژه‌ام را ببین و فایل‌های it را بررسی کن',
    'مدرسه دو طبقه 800 مترمربع با 8 کلاس بساز و در Revit اجرا کن',
  ];

  // Task mode: the run's own task list and the run's own next steps.
  const convTasks = conv?.tasks || [];
  const progress = taskProgress(convTasks);
  const lastTurn = messages[messages.length - 1];
  const turnSuggestions = !run && lastTurn?.role === 'assistant' ? (lastTurn.suggestions || []) : [];

  const msgFont = { fontSize: CHAT_FONT_PX[fontScale] };

  // The task drawer opens when a run starts and closes when it ends, so the chat
  // is never obstructed between runs; the header chip toggles it at any time and
  // a manual choice inside a run is not overridden (the run object changes on
  // every step, so only the falsy → truthy edge opens it).
  const hadRunRef = useRef(false);
  useEffect(() => {
    if (run && !hadRunRef.current) setTasksOpen(true);
    else if (!run && hadRunRef.current) setTasksOpen(false);
    hadRunRef.current = !!run;
  }, [run]);

  return (
    <div className="chat-workspace flex h-full min-h-0 relative" style={{ fontSize: CHAT_FONT_PX[fontScale] }}>
      {/* Decorative themed backdrop */}
      <div className="chat-backdrop" aria-hidden="true"><div className="chat-glow" /></div>

      {/* ---- Conversation rail ---- */}
      <aside className={'chat-rail transition-[width] duration-200 ease-out border-r border-surface-200 flex flex-col os-pane ' + (railOpen ? 'w-64' : 'w-0 overflow-hidden')}>
        <div className="p-3 space-y-2 border-b border-surface-200">
          <Button variant="primary" size="sm" className="w-full" onClick={() => { newConversation(); }}>
            + New chat
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" className="flex-1" onClick={() => setMemPanel((v) => !v)}>
              🧠 {memItems.length ? `(${memItems.length})` : 'Memory'}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setPermDrawer((v) => !v)} title="Agent powers">
              🛡
            </Button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1 scrollbar-thin">
          {conversations.map((c) => (
            <div key={c.id}
              className={'group rounded-lg px-2.5 py-2 cursor-pointer text-[1em] border transition-colors duration-150 chat-conv-item ' + (c.id === activeId ? 'bg-primary-50 border-primary-200 text-primary-800' : 'border-transparent text-surface-700 hover:bg-surface-100')}
              onClick={() => selectConversation(c.id)}>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate">{c.title}</span>
                <span className="hidden group-hover:flex items-center gap-1 shrink-0">
                  <button title="Rename" onClick={(e) => { e.stopPropagation();
                    const t = window.prompt('Rename chat', c.title);
                    if (t) renameConversation(c.id, t);
                  }} className="text-surface-400 hover:text-primary-600">✎</button>
                  <button title="Delete" onClick={(e) => { e.stopPropagation(); deleteConversation(c.id); }}
                    className="text-surface-400 hover:text-error">🗑</button>
                </span>
                {runs[c.id] && <span className="dot-ok status-dot" title="streaming" />}
              </div>
              {runs[c.id] && <div className="text-[0.71em] text-primary-600 mt-0.5">streaming…</div>}
            </div>
          ))}
        </div>
        <div className="p-3 border-t border-surface-200 text-[0.79em] text-surface-400">
          {conversations.length} conversation{conversations.length === 1 ? '' : 's'} · Ctrl+K palette
        </div>
      </aside>

      {/* ---- Memory panel ---- */}
      {memPanel && (
        <aside className="w-72 border-r border-surface-200 bg-surface-50 os-pane flex flex-col drawer-in">
          <div className="px-3 py-2.5 border-b border-surface-200 flex items-center justify-between">
            <span className="text-[1em] font-semibold text-surface-800">🧠 Memories</span>
            <button className="text-surface-400 hover:text-surface-700" onClick={() => setMemPanel(false)}>✕</button>
          </div>
          <div className="p-3 space-y-2 border-b border-surface-200">
            <textarea value={newMem} onChange={(e) => setNewMem(e.target.value)} rows={2}
              placeholder="Add a memory, e.g. «پروژه‌ها را با نمای آجری دوست دارم»"
              className="w-full rounded-lg bg-surface-100 border border-surface-300 px-2.5 py-2 text-[0.86em]" />
            <Button size="sm" variant="secondary" className="w-full"
              disabled={!newMem.trim()}
              onClick={async () => { await addMemory(newMem); setNewMem(''); await refreshMemories(); }}>
              Add memory
            </Button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5 scrollbar-thin">
            {!memItems.length && <div className="text-[0.86em] text-surface-400 px-2 py-6 text-center">No memories yet. The agent saves what matters automatically — or add one above.</div>}
            {memItems.map((m) => (
              <div key={m.id} className="rounded-lg border border-surface-200 bg-surface-100 px-2.5 py-2 text-[0.86em] group">
                {memPanelEditingId === m.id ? (
                  <div className="flex gap-1">
                    <input defaultValue={m.text} id={'mem-' + m.id}
                      className="flex-1 rounded border border-primary-300 px-1.5 py-1" />
                    <button className="text-success" onClick={async () => {
                      const el = document.getElementById('mem-' + m.id) as HTMLInputElement | null;
                      await updateMemory(m.id, el?.value || m.text);
                      setMemPanelEditingId(null);
                      await refreshMemories();
                    }}>✓</button>
                    <button onClick={() => setMemPanelEditingId(null)}>✕</button>
                  </div>
                ) : (
                  <>
                    <div className="text-surface-700">{m.text}</div>
                    <div className="mt-1 hidden group-hover:flex items-center gap-2 text-[0.71em]">
                      <span className="text-surface-400">{m.source === 'agent' ? 'saved by agent' : 'added by you'} · {new Date(m.at).toLocaleDateString()}</span>
                      <button className="text-primary-600" onClick={() => setMemPanelEditingId(m.id)}>edit</button>
                      <button className="text-error" onClick={async () => { await deleteMemory(m.id); await refreshMemories(); }}>delete</button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </aside>
      )}

      {/* ---- Main column ---- */}
      <div className="flex-1 min-w-0 flex flex-col os-pane">
        <header className="flex items-center justify-between gap-3 flex-wrap px-4 sm:px-6 py-3 border-b border-surface-200 bg-surface-50/80 backdrop-blur os-pop-host">
          <div className="flex items-center gap-3 min-w-0">
            <button className="text-surface-500 hover:text-surface-800" onClick={() => setRailOpen((v) => !v)} title="Toggle sidebar">☰</button>
            <div className="min-w-0">
              <h1 className="text-[1.14em] font-semibold text-surface-900 truncate">{conv?.title || 'Chat with DAEDALUS'}</h1>
              <p className="text-[0.86em] text-surface-500 flex items-center gap-1.5">
                {activeProvider ? (
                  <>
                    <span className="dot-ok status-dot" />
                    <span className="truncate">{activeProvider.name}{activeModel ? ' · ' + activeModel.name : ''}</span>
                  </>
                ) : (
                  <>
                    <span className="dot-ok status-dot" />
                    <span className="truncate">
                      {usingBuiltin && <>Kilo Gateway free · {BUILTIN_FREE_PROVIDER.model} · no key needed</>}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 relative">
            {/* Task mode — the agent defines the work, then plans and builds it. */}
            <div className="flex items-center gap-0.5 rounded-lg border border-surface-300 p-0.5" role="group" aria-label="Task mode">
              <button
                type="button"
                onClick={() => setTaskMode(null)}
                title="Chat — answer my message"
                className={'h-7 px-2 rounded-md text-[0.79em] transition-colors ' + (!taskMode ? 'bg-surface-900 text-surface-50' : 'text-surface-500 hover:text-surface-800')}
              >
                Chat
              </button>
              {TASK_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTaskMode(taskMode === m.id ? null : m.id)}
                  title={m.hintFa + '\n' + m.hintEn}
                  className={'h-7 px-2 rounded-md text-[0.79em] transition-colors ' + (taskMode === m.id ? 'bg-surface-900 text-surface-50' : 'text-surface-500 hover:text-surface-800')}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {/* Chat text size: A- / A+ step one size and stop at the ends. */}
            <div className="flex items-center gap-0.5 rounded-lg border border-surface-300 p-0.5" role="group" aria-label="Chat text size">
              <button type="button" onClick={() => bumpChatFont(-1)} disabled={chatFontStep(fontScale, -1) === fontScale}
                title={chatFontStep(fontScale, -1) === fontScale ? `Smaller chat text — already the smallest (${CHAT_FONT_PX.sm}px)` : 'Smaller chat text'}
                className="h-7 px-2 rounded-md text-[0.86em] text-surface-500 hover:text-surface-800 disabled:text-surface-300 transition-colors">
                A-
              </button>
              <span className="os-num text-[0.79em] w-8 text-center text-surface-500" title='Chat text size'>{CHAT_FONT_PX[fontScale]}px</span>
              <button type="button" onClick={() => bumpChatFont(1)} disabled={chatFontStep(fontScale, 1) === fontScale}
                title={chatFontStep(fontScale, 1) === fontScale ? `Larger chat text — already the largest (${CHAT_FONT_PX.xl}px)` : 'Larger chat text'}
                className="h-7 px-2 rounded-md text-[0.86em] text-surface-500 hover:text-surface-800 disabled:text-surface-300 transition-colors">
                A+
              </button>
            </div>
            {/* The run's task list: the chip carries the live progress and owns
                the drawer over the messages. The A+/A- pair above steps through
                CHAT_FONT_ORDER and disables with the reason in its title. */}
            {taskMode && convTasks.length > 0 && (
              <button
                type="button"
                onClick={() => setTasksOpen((v) => !v)}
                aria-expanded={tasksOpen}
                title={tasksOpen ? 'Hide the task list (drawer over the chat)' : 'Show the task list (drawer over the chat)'}
                className={'h-8 px-2 rounded-lg border text-[0.86em] flex items-center gap-1.5 transition-colors ' + (tasksOpen ? 'border-primary-400 text-primary-600 bg-primary-50' : 'border-surface-300 text-surface-500 hover:border-primary-300')}
              >
                <span className="os-num">{progress.done + progress.failed + progress.blocked}/{progress.total}</span>
                <span className="hidden sm:inline">{progress.labelFa}</span>
                <span className="h-1.5 w-12 rounded-full bg-surface-300 overflow-hidden">
                  <span className="block h-full bg-primary-500 transition-[width] duration-300" style={{ width: progress.pct + '%' }} />
                </span>
              </button>
            )}
            {/* theme picker */}
            <div className="relative">
              <button onClick={() => setThemePicker((v) => !v)} title="Theme packs"
                className="h-8 px-2 rounded-lg border border-surface-300 text-surface-500 hover:border-primary-300 flex items-center gap-1.5 transition-colors">
                <span className="flex gap-0.5">
                  {activeTheme.swatch.map((c, i) => <span key={i} className="w-2 h-2 rounded-full border border-black/10" style={{ background: c }} />)}
                </span>
                <span className="text-[0.79em] hidden sm:inline">{activeTheme.nameFa}</span>
              </button>
              <ThemePicker
                open={themePicker}
                onClose={() => setThemePicker(false)}
                activeId={activeTheme.id}
                activeSkin={activeSkin.id}
                activeIconSet={activeIconSet}
                onPick={pickTheme}
                onPickSkin={pickSkin}
                onPickIconSet={pickIconSet}
              />
            </div>
            {/* inspector toggle */}
            <button onClick={() => setInspectorOpen((v) => !v)} title="Context inspector (folders · run · sources · artifacts)"
              className={'h-8 px-2 rounded-lg border text-[0.86em] transition-colors ' + (inspectorOpen ? 'border-primary-400 text-primary-600 bg-primary-50' : 'border-surface-300 text-surface-500 hover:border-primary-300')}>
              ▦
            </button>
            {/* permission switches quick-state + drawer */}
            {perms && (
              <button onClick={() => setPermDrawer((v) => !v)} title="Agent powers (🛡)"
                className={'h-8 px-2 rounded-lg border text-[0.86em] flex items-center gap-1 transition-colors ' + (permDrawer ? 'border-primary-400 text-primary-600 bg-primary-50' : 'border-surface-300 text-surface-500 hover:border-primary-300')}>
                🛡 <span className="hidden sm:inline">{Object.values(perms).filter(Boolean).length}/7</span>
              </button>
            )}
            {run && <Button variant="ghost" size="sm" onClick={() => void stopRun()}>■ Stop</Button>}
            {messages.length > 0 && (
              <>
                <Button variant="ghost" size="sm" onClick={() => void exportConversation()} title="Export as Markdown">⤓</Button>
                <Button variant="ghost" size="sm" onClick={clearActive}>Clear</Button>
              </>
            )}
          </div>
        </header>

        {/* ---- Messages: the run's task list is a DRAWER over this column (v1.13).
             Measured on the shipped build: as a 300px column it halved the chat
             width for the whole run, and the list read as "tasks inside the chat".
             The drawer takes no width from the messages, and it cannot reach the
             composer, which sits outside this box. ---- */}
        <div className="flex flex-1 min-h-0 min-w-0">
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        <div className="relative flex-1 min-h-0 min-w-0 flex flex-col">


        {/* ---- Messages ---- */}
        <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 space-y-4" style={msgFont}>
          {!messages.length && !run && (
            <div className="h-full flex items-center justify-center">
              <div className="max-w-md w-full">
                <EmptyState
                  icon={<svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 10h8m-8 4h5m3 8-3-3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-1v3z" /></svg>}
                  title={taskMode ? `حالت تسک · ${modeLabel(taskMode)}` : 'Talk to your architectural agent'}
                  description={taskMode
                    ? 'ایجنت خودش این بریف را به تسک میشکند، برای هر تسک پلن میدهد و/یا با ابزارها اجرا میکند — بعد گزارش و ۲ تا ۴ پیشنهاد بعدی میدهد.'
                    : 'The agent can search the web, read your project folders, run the design engine, build in Revit, run commands, and remember — every power is a switch in 🛡.'}
                />
                <div className="mt-4 space-y-2">
                  {suggestions.map((s) => (
                    <button key={s} onClick={() => setInput(s)}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg bg-surface-100/80 hover:bg-surface-200 border border-surface-200 text-[1em] text-surface-700 transition-colors duration-150">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <TurnView key={i} turn={m} onSpeak={doSpeak} speaking={speaking} onRegenerate={i === messages.length - 1 && m.role === 'assistant' && !run ? regenerate : undefined} fontPx={CHAT_FONT_PX[fontScale]} onOpenImage={setLightbox} />
          ))}

          {/* The run's own next steps — clickable, 2–4, never invented. */}
          {turnSuggestions.length > 0 && (
            <div className="space-y-1.5" aria-label="Suggested next steps">
              <div className="text-[0.79em] text-surface-400">پیشنهاد بعدی</div>
              {turnSuggestions.map((s) => (
                <button
                  key={s}
                  onClick={() => { setInput(s); inputRef.current?.focus(); }}
                  className="w-full text-left px-3.5 py-2 rounded-lg bg-surface-100/80 hover:bg-surface-200 border border-surface-200 text-[0.86em] text-surface-700 transition-colors duration-150"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {/* Live run: steps + streaming text */}
          {run && (
            <div className="flex justify-start msg-in msg-in-assistant">
              <div className="max-w-[85%] w-full bg-surface-50 border border-surface-200 rounded-2xl rounded-bl-md px-4 py-3 shadow-sm space-y-2">
                <ProcessPanel steps={run.steps} fontPx={CHAT_FONT_PX[fontScale]} />
                {run.liveText
                  ? <div className="space-y-1 break-words">{renderContent(run.liveText, CHAT_FONT_PX[fontScale], setLightbox)}</div>
                  : <div className="flex items-center gap-2.5" aria-label="DAEDALUS is thinking"><span className="thinking-bar" /><span className="text-[0.86em] text-surface-500">DAEDALUS is thinking…</span></div>}
              </div>
            </div>
          )}

          {voiceNotice && (
            <div className="text-center text-[0.86em] text-error bg-error/5 border border-error/25 rounded-lg px-3 py-2">{voiceNotice}</div>
          )}

          {/* Agent option-question (ask_user): the loop pauses here until answered. */}
          {agentQuestion && agentQuestion.convId === activeId && (
            <div className="msg-in msg-in-assistant max-w-[85%] rounded-2xl border border-primary-300 bg-primary-50 px-4 py-3 space-y-2" role="group" aria-label="Agent question">
              <div className="text-[0.86em] font-semibold text-primary-800">❓ {agentQuestion.question}</div>
              <div className="flex flex-wrap gap-1.5">
                {agentQuestion.options.map((o) => (
                  <button key={o} type="button" onClick={() => answerAgentQuestion(activeId, o)}
                    className="px-3 py-1.5 rounded-lg border border-primary-300 bg-surface-50 text-[0.86em] text-primary-700 hover:bg-primary-100 transition-colors">
                    {o}
                  </button>
                ))}
                <button type="button" onClick={() => { setInput(''); dismissAgentQuestion(); inputRef.current?.focus(); }}
                  className="px-3 py-1.5 rounded-lg border border-surface-300 bg-surface-50 text-[0.86em] text-surface-600 hover:bg-surface-100 transition-colors">
                  خودم مینویسم…
                </button>
              </div>
            </div>
          )}

          {/* Queued messages: visible, ordered, removable until they send. */}
          {pending.map((q, i) => (
            <div key={i} className="flex justify-end msg-in">
              <div className="max-w-[85%] rounded-2xl rounded-br-md border border-dashed border-surface-300 bg-surface-100/70 px-4 py-2 text-[0.86em] text-surface-500 flex items-center gap-2">
                <span className="truncate">{q.text || '(' + (q.images?.length || 0) + ' تصویر)'}</span>
                <span className="shrink-0 text-[0.71em] text-surface-400">در صف</span>
                <button title="Remove from queue" onClick={() => useChatStore.setState((st) => ({ pendingByConv: { ...st.pendingByConv, [activeId]: (st.pendingByConv[activeId] || []).filter((_, j) => j !== i) } }))}
                  className="shrink-0 text-surface-400 hover:text-error">✕</button>
              </div>
            </div>
          ))}
        </div>

        {/* Run tasks — the drawer (v1.13). It is absolutely positioned inside the
             message pane's own box, so the chat keeps its full width and the
             composer below is never covered. The header chip toggles it, and it
             opens for a run and closes when the run ends. */}
        {taskMode && convTasks.length > 0 && tasksOpen && (
          <section className="os-taskpanel os-taskrail os-taskrail-drawer border-l border-surface-200 bg-surface-50/95 backdrop-blur-sm shadow-xl" aria-label="Task list">
            <div className="flex items-center gap-2 px-4 py-2 text-[0.79em] text-surface-500">
              <span className="font-semibold text-surface-700">تسک · {modeLabel(taskMode)}</span>
              <span>{progress.labelFa}</span>
              <span className="flex-1" />
              <span className="os-num text-[0.71em] text-surface-400">{progress.done + progress.failed + progress.blocked}/{progress.total}</span>
              <span className="h-1.5 w-20 rounded-full bg-surface-300 overflow-hidden">
                <span className="block h-full bg-primary-500 transition-[width] duration-300" style={{ width: progress.pct + '%' }} />
              </span>
              <button type="button" onClick={() => setTasksOpen(false)}
                title="Hide the task list"
                className="os-num text-surface-500 hover:text-surface-800 transition-colors">
                {'\u2715'}
              </button>
            </div>
            <ul className="mt-1.5 space-y-1 px-4 pb-3 os-scroll">
            {convTasks.map((t) => (
              <li key={t.id} className="flex items-start gap-2 text-[0.86em]">
                <span className={'mt-0.5 ' + STATUS_CLASS[t.status]} title={t.status} aria-label={t.status}>{STATUS_GLYPH[t.status]}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-surface-800">{t.title}</div>
                  {t.plan && (
                    <details className="mt-0.5">
                      <summary className="cursor-pointer text-[0.79em] text-surface-500">پلن</summary>
                      <div className="whitespace-pre-wrap text-[0.79em] text-surface-600 mt-1">{t.plan}</div>
                    </details>
                  )}
                  {t.result && (
                    <details className="mt-0.5">
                      <summary className="cursor-pointer text-[0.79em] text-surface-500">نتیجه</summary>
                      <div className="whitespace-pre-wrap text-[0.79em] text-surface-600 mt-1">{t.result}</div>
                    </details>
                  )}
                  {t.note && <div className="text-[0.79em] text-error mt-0.5">{t.note}</div>}
                </div>
                <span className="os-num text-[0.71em] text-surface-400 whitespace-nowrap">{t.status}{t.steps ? ` · ${t.steps}` : ''}</span>
              </li>
            ))}
            </ul>
          </section>
        )}
        </div>

        {/* ---- Composer ---- */}
        <footer
          className={'border-t border-surface-200 bg-surface-50/80 backdrop-blur px-4 sm:px-6 py-3 os-pane transition-colors ' + (dropping ? 'ring-2 ring-primary-400 bg-primary-50' : '')}
          onDragOver={(e) => { e.preventDefault(); setDropping(true); }}
          onDragLeave={() => setDropping(false)}
          onDrop={onDropImages}
        >
          {pendingImages.length > 0 && (
            <div className="flex gap-2 flex-wrap items-end mb-2">
              {pendingImages.map((img, i) => (
                <span key={i} className="relative group/img rounded-lg overflow-hidden border border-surface-300 bg-surface-100" title={img.name}>
                  <img src={img.dataUrl} alt={img.name} className="h-16 w-16 object-cover" />
                  <button type="button" title="Remove" onClick={() => setPendingImages((cur) => cur.filter((_, j) => j !== i))}
                    className="absolute top-0 right-0 h-5 w-5 grid place-items-center bg-black/55 text-white text-[0.71em] opacity-0 group-hover/img:opacity-100 transition-opacity">✕</button>
                </span>
              ))}
              <span className="text-[0.71em] text-surface-400">
                {pendingImages.length} image{pendingImages.length > 1 ? 's' : ''} — the model sees them, and image_generate can use them as references
              </span>
            </div>
          )}
          {(folders.length > 0 || attachedFiles.length > 0) && (
            <div className="flex gap-1.5 flex-wrap mb-2">
              {folders.map((f) => (
                <span key={f} className="attach-chip inline-flex items-center gap-1 rounded-full border border-primary-200 bg-primary-50 text-primary-700 text-[0.79em] px-2.5 py-1">
                  📁 {f.split(/[\\/]/).pop()}<button onClick={() => void persistWorkspace(folders.filter((x) => x !== f), attachedFiles)} className="text-primary-400 hover:text-error">✕</button>
                </span>
              ))}
              {attachedFiles.map((f) => (
                <span key={f} className="attach-chip inline-flex items-center gap-1 rounded-full border border-surface-300 bg-surface-100 text-surface-600 text-[0.79em] px-2.5 py-1">
                  📄 {f.split(/[\\/]/).pop()}<button onClick={() => void persistWorkspace(folders, attachedFiles.filter((x) => x !== f))} className="text-surface-400 hover:text-error">✕</button>
                </span>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
            <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp" multiple className="hidden"
              onChange={(e) => { void readImageFiles(Array.from(e.target.files || [])); e.target.value = ''; }} />
            <button title="Attach files" onClick={() => void attachFiles()}
              className="h-10 w-10 shrink-0 rounded-xl border bg-surface-100 border-surface-300 text-surface-600 hover:border-primary-400 transition-colors">📎</button>
            <button title="Attach an image (or paste / drop one) — the agent reads it, and can use it as a reference for image_generate"
              onClick={() => imageInputRef.current?.click()}
              className="h-10 w-10 shrink-0 rounded-xl border bg-surface-100 border-surface-300 text-surface-600 hover:border-primary-400 transition-colors">📷</button>
            <button title="Grant project folder" onClick={() => void grantFolder()}
              className="h-10 w-10 shrink-0 rounded-xl border bg-surface-100 border-surface-300 text-surface-600 hover:border-primary-400 transition-colors">📁</button>
            <button
              title={recording ? 'Stop recording → transcribe with local whisper' : 'Voice input — recorded locally, transcribed by local whisper (large-v3 turbo)'}
              onClick={() => void startVoice()}
              className={'h-10 w-10 shrink-0 rounded-xl border flex items-center justify-center transition-colors ' + (recording ? 'bg-error text-white border-error animate-pulse' : 'bg-surface-100 border-surface-300 text-surface-600 hover:border-primary-400')}>
              {recording === 'transcribing' ? '⏳' : '🎙'}
            </button>
            <button
              title={talkMode
                ? 'Voice conversation ON — speak, it auto-sends, you hear the reply, the mic re-arms. Click to stop.'
                : 'Voice conversation (hands-free): speak → auto-send → hear the reply → mic re-arms'}
              onClick={() => toggleTalk()}
              className={'h-10 w-10 shrink-0 rounded-xl border flex items-center justify-center transition-colors ' + (talkMode ? 'bg-primary-600 text-white border-primary-600' : 'bg-surface-100 border-surface-300 text-surface-600 hover:border-primary-400')}>
              🎧
            </button>
            <textarea
              ref={inputRef}
              value={input}
              onChange={onInput}
              onKeyDown={onKeyDown}
              onPaste={onPasteImages}
              rows={2}
              placeholder={recording === 'recording' ? 'Listening… speak now' : recording === 'transcribing' ? 'Transcribing with local whisper…' : 'Ask DAEDALUS anything architectural… (Enter to send, Shift+Enter for newline)'}
              className="flex-1 min-w-[200px] resize-none rounded-xl bg-surface-100 border border-surface-300 px-4 py-3 text-[1em] text-surface-900 placeholder-surface-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-shadow"
            />
            <Button onClick={() => void doSend()} disabled={!input.trim() && !pendingImages.length} className="h-10">
              Send
            </Button>
          </div>
        </footer>
        </div>
        </div>
      </div>

      {/* ---- Right inspector ---- */}
      <ContextInspector
        open={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        run={run}
        conversation={conv}
        folders={folders}
        attachedFiles={attachedFiles}
        sources={sources}
        artifacts={artifacts}
        onRevokeFolder={(f) => void persistWorkspace(folders.filter((x) => x !== f), attachedFiles)}
        onRevokeFile={(f) => void persistWorkspace(folders, attachedFiles.filter((x) => x !== f))}
        rawThinking={!!perms?.rawThinking}
        onToggleRaw={(v) => void changePermission('rawThinking', v)}
      />

      {/* ---- Overlays ---- */}
      <PermissionDrawer open={permDrawer} onClose={() => setPermDrawer(false)} perms={perms} onChange={(k, v) => void changePermission(k, v)} />

      {paletteOpen && (
        <QuickPalette
          onClose={() => setPaletteOpen(false)}
          actions={paletteActions}
        />
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 os-toast rounded-xl bg-surface-900 text-white text-[0.86em] px-4 py-2.5 shadow-xl toast-in">{toast}</div>
      )}

      {lightbox && <Lightbox src={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}

// ---- Quick palette (Ctrl+K) ----------------------------------------------------

function QuickPalette({ onClose, actions }: { onClose: () => void; actions: Array<{ id: string; label: string; fa: string; run: () => void }> }) {
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const filtered = actions.filter((a) => (a.label + a.fa).toLowerCase().includes(q.toLowerCase()));
  const commit = (a?: typeof filtered[number]) => {
    const action = a || filtered[idx];
    if (action) { onClose(); action.run(); }
  };
  return (
    <div className="fixed inset-0 os-palette flex items-start justify-center pt-24" onClick={onClose}>
      <div className="absolute inset-0 bg-black/25 backdrop-drawer" />
      <div className="relative w-[420px] rounded-2xl border border-surface-200 bg-surface-50 shadow-2xl overflow-hidden palette-in" onClick={(e) => e.stopPropagation()}>
        <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setIdx(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, filtered.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
            if (e.key === 'Enter') commit();
          }}
          placeholder="Type a command… (new chat, attach folder, theme, permissions…)"
          className="w-full px-4 py-3 bg-transparent border-b border-surface-200 text-[1em] outline-none placeholder-surface-400" />
        <div className="max-h-72 overflow-y-auto p-1.5 scrollbar-thin">
          {filtered.map((a, i) => (
            <button key={a.id} onMouseEnter={() => setIdx(i)} onClick={() => commit(a)}
              className={'w-full flex items-center justify-between px-3 py-2 rounded-lg text-[1em] transition-colors ' + (i === idx ? 'bg-primary-50 text-primary-800' : 'text-surface-700 hover:bg-surface-100')}>
              <span>{a.label}</span>
              <span className="text-[0.79em] text-surface-400">{a.fa}</span>
            </button>
          ))}
          {!filtered.length && <div className="text-[0.86em] text-surface-400 text-center py-4">No matching action.</div>}
        </div>
      </div>
    </div>
  );
}

// ---- Turn rendering ------------------------------------------------------------

function TurnView({ turn, onSpeak, speaking, onRegenerate, fontPx, onOpenImage }: {
  turn: ChatTurn;
  onSpeak: (t: string) => void;
  speaking: boolean;
  onRegenerate?: () => void;
  fontPx: number;
  onOpenImage?: (src: string) => void;
}) {
  const user = turn.role === 'user';
  return (
    <div className={'flex group/msg msg-in ' + (user ? 'justify-end msg-in-user' : 'justify-start msg-in-assistant')}>
      <div className={'max-w-[82%] rounded-2xl px-4 py-3 border ' + (user
        ? 'bg-primary-500 text-white border-primary-500 rounded-br-md shadow-sm'
        : turn.error
          ? 'bg-error/5 border-error/30 text-error rounded-bl-md'
          : 'bg-surface-50 border-surface-200 rounded-bl-md shadow-sm')}
        style={{ fontSize: fontPx }}>
        {!user && !turn.error && (
          <div className="flex items-center justify-between gap-2 mb-1.5 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="dot-ok status-dot shrink-0" />
              <span className="text-[0.79em] uppercase tracking-wide text-surface-500 truncate">
                DAEDALUS{turn.model ? ' · ' + turn.model : ''}{turn.latency ? ' · ' + (turn.latency / 1000).toFixed(1) + 's' : ''}
              </span>
            </div>
          </div>
        )}
        {turn.images && turn.images.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-1.5">
            {turn.images.map((src, i) => (
              <button key={i} type="button" onClick={() => onOpenImage?.(src)} title="Open full size"
                className="rounded-lg overflow-hidden border border-white/40 block">
                <img src={src} alt="attachment" className="max-h-40 max-w-[220px] object-cover" />
              </button>
            ))}
          </div>
        )}
        {turn.steps && turn.steps.length > 0 && <ProcessPanel steps={turn.steps} defaultOpen={false} fontPx={fontPx} />}
        <div className="space-y-1 break-words">{renderContent(turn.content, fontPx, onOpenImage)}</div>
        {turn.image && <GeneratedImageCard image={turn.image} onOpen={onOpenImage} />}
        {turn.design && <DesignCard turn={turn} />}
        {turn.veritas && (
          <div
            title="Veritas — ادعاها در برابر رد ابزارهای همین نوبت سنجیده شد"
            className={
              'mt-1.5 text-[0.71em] rounded-lg px-2 py-1 inline-block border ' +
              (turn.veritas.summary === 'contradicted'
                ? 'text-error bg-error/5 border-error/25'
                : turn.veritas.summary === 'unverified'
                  ? 'text-warning bg-warning/5 border-warning/25'
                  : 'text-success bg-success/5 border-success/25')
            }>
            {turn.veritas.stamp}
          </div>
        )}
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <span className="text-[0.71em] text-surface-400">{fmtTime(turn.at)}{turn.tokens ? ' · ' + turn.tokens + ' tokens' : ''}</span>
          {!user && <MessageActions text={turn.content} onSpeak={() => onSpeak(turn.content)} speaking={speaking} onRegenerate={onRegenerate} />}
        </div>
      </div>
    </div>
  );
}

// ---- Process panel -------------------------------------------------------------

function ProcessPanel({ steps, defaultOpen = true, fontPx }: { steps: ChatTurn['steps']; defaultOpen?: boolean; fontPx?: number }) {
  const items = steps || [];
  const [open, setOpen] = useState(defaultOpen);
  const [openDetail, setOpenDetail] = useState<number | null>(null);
  if (!items.length) return null;
  return (
    <div className="rounded-xl border border-surface-200 bg-surface-100/60 overflow-hidden mb-1.5">
      <button className="w-full px-3 py-1.5 flex items-center justify-between text-[0.79em] text-surface-500 hover:bg-surface-100"
        onClick={() => setOpen((v) => !v)}>
        <span>⚙ Thought process — {items.length} step{items.length === 1 ? '' : 's'}</span>
        <span>{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="px-3 pb-2 space-y-1 max-h-56 overflow-y-auto scrollbar-thin">
          {items.map((s, i) => (
            <div key={i} className="text-[0.79em] leading-relaxed">
              {s.kind === 'phase' && <div className="text-primary-600 font-medium">▸ {s.label}</div>}
              {s.kind === 'status' && <div className="text-surface-500">· {s.text}</div>}
              {s.kind === 'tool' && (
                <div className="flex items-start gap-1.5">
                  <span className={s.ok === true ? 'text-success' : s.ok === false ? 'text-error' : 'text-primary-500'}>
                    {s.ok === true ? '✓' : s.ok === false ? '✕' : '◌'}
                  </span>
                  <div className="min-w-0">
                    <span className="font-mono text-[0.71em] text-surface-600">{s.name}</span>
                    {s.summary && <span className="text-surface-600"> — {s.summary}</span>}
                    {s.detail && (
                      <>
                        {' '}
                        <button className="text-primary-600 underline" onClick={() => setOpenDetail(openDetail === i ? null : i)}>
                          {openDetail === i ? 'hide' : 'raw'}
                        </button>
                        {openDetail === i && <pre className="mt-1 p-2 rounded bg-surface-50 border border-surface-200 text-[0.71em] overflow-x-auto whitespace-pre-wrap">{s.detail}</pre>}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---- Design card ----------------------------------------------------------------

type DesignSummary = NonNullable<ChatTurn['design']>['result']['concept']['summary'];

function DesignCard({ turn }: { turn: ChatTurn }) {
  const d = turn.design!;
  const c = d.result.concept;
  const s: DesignSummary | null = c.summary ?? null;
  const [fi, setFi] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const svg = d.result.svgs?.[Math.min(fi, (d.result.svgs?.length ?? 1) - 1)];
  const scores = [
    ['فشردگی', c.critique.scores.compactness], ['نورگیری', c.critique.scores.daylight],
    ['گردش', c.critique.scores.circulation], ['تطبیق', c.critique.scores.programFit],
  ] as const;
  return (
    <div className="mt-3 rounded-xl border border-surface-200 bg-surface-50 p-3 space-y-2.5 design-svg-in">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[0.79em] uppercase tracking-wide text-primary-600">طرح قطعی · seed {d.seed} · {c.variantName.fa} / {c.facade.fa}</span>
        <span className="text-[0.79em] text-surface-500">{c.envelopeM.w}×{c.envelopeM.d}m · {c.floorsCount} طبقه</span>
      </div>
      {/* Floor plan: clamped with a fade + expand toggle so the card always fits. */}
      {svg && (
        <div className="relative">
          <div className="rounded-lg bg-surface-50 border border-surface-200 p-1.5 overflow-hidden transition-[max-height] duration-300" style={{ maxHeight: expanded ? 1200 : 300 }}>
            <div dangerouslySetInnerHTML={{ __html: svg }} />
          </div>
          {!expanded && (
            <button onClick={() => setExpanded(true)}
              className="absolute bottom-1.5 left-0 right-0 h-10 bg-gradient-to-t from-surface-50 to-transparent flex items-end justify-center pb-0.5 text-[0.79em] text-primary-600 font-medium">
              نمایش کامل ⌄
            </button>
          )}
        </div>
      )}
      {c.perFloor.length > 1 && (
        <div className="flex gap-1 flex-wrap">
          {c.perFloor.map((_, i) => (
            <button key={i} onClick={() => setFi(i)} className={'text-[0.79em] rounded-md px-2 py-0.5 border transition-colors ' + (i === fi ? 'border-primary-500 text-primary-600 bg-primary-50' : 'border-surface-300 text-surface-500 hover:border-surface-400')}>{i === 0 ? 'همکف' : 'طبقه ' + (i + 1)}</button>
          ))}
        </div>
      )}
      {/* Area schedule */}
      {s?.totals && (
        <div className="flex gap-3 flex-wrap text-[0.79em] tabular-nums text-surface-600">
          <span>خالص <b className="text-surface-900">{s.totals.net}</b> م²</span>
          <span>ناخالص <b className="text-surface-900">{s.totals.gross}</b> م²</span>
          <span>بازده <b className="text-surface-900">{s.totals.efficiency}٪</b></span>
          <span>{s.totals.rooms} فضا</span>
        </div>
      )}
      {/* Grouped program — one chip per room TYPE, never one per room */}
      {!!s?.programMix?.length && (
        <div className="flex gap-1.5 flex-wrap">
          {s.programMix.map((g) => (
            <span key={g.key} className="rounded-full border border-surface-300 bg-surface-100 px-2 py-0.5 text-[0.75em] text-surface-700 tabular-nums">
              {g.nameFa}{g.count > 1 ? ` ×${g.count}` : ''} · {g.unitArea}m²
            </span>
          ))}
        </div>
      )}
      <div className="space-y-1">
        {scores.map(([label, v]) => (
          <div key={label} className="flex items-center gap-2">
            <span className="text-[0.71em] text-surface-500 w-14 shrink-0">{label}</span>
            <div className="h-1 flex-1 rounded-full bg-surface-200 overflow-hidden">
              <div className="h-full rounded-full bg-primary-500 transition-[width] duration-500 ease-out" style={{ width: Math.max(4, Math.min(100, v)) + '%' }} />
            </div>
            <span className="text-[0.71em] tabular-nums text-surface-500 w-7 text-right">{v}</span>
          </div>
        ))}
      </div>
      {/* Brief vs design conflicts — stated up front, never buried: if the engine
          had to enlarge the area or squeeze rooms, that is the first thing read. */}
      {!!s?.conflicts?.length && (
        <div className="rounded-lg border border-warning/40 bg-warning/5 px-2.5 py-1.5 space-y-0.5 text-[0.79em] text-surface-700">
          {s.conflicts.map((x, i) => (
            <div key={i}>⚠️ {x.fa}</div>
          ))}
        </div>
      )}
      {/* Core / spans / facade / zoning — real architectural notes */}
      {(s?.core || s?.spans || s?.facadeParams) && (
        <div className="space-y-0.5 text-[0.79em] text-surface-600">
          {s?.core && <div>🏗 {s.core.noteFa}</div>}
          {s?.spans && <div>📐 {s.spans.verdictFa} ({s.spans.x}×{s.spans.y}m)</div>}
          {s?.facadeParams && <div>🪟 {s.facadeParams.noteFa}</div>}
          {s?.zoningNote && <div>🧭 {s.zoningNote.fa}</div>}
        </div>
      )}
      <div className="text-[0.79em] text-surface-600 border-t border-surface-200 pt-2">{c.honesty.layout}</div>
    </div>
  );
}

// ---- A generated image: the bytes, where they landed, and the honest actions ----

function GeneratedImageCard({ image, onOpen }: { image: GeneratedImageTurn; onOpen?: (src: string) => void }) {
  const [note, setNote] = useState<string | null>(null);
  const flashNote = (m: string) => { setNote(m); setTimeout(() => setNote(null), 2600); };
  const saveAs = async () => {
    try {
      const res = await window.electronAPI.imageSave({ dataUrl: image.dataUrl, defaultFilename: 'daedalus-render.png' });
      flashNote(res.saved ? 'Saved: ' + (res.path || '') : (res.error || 'Save canceled'));
    } catch { flashNote('Saving needs the desktop app.'); }
  };
  return (
    <figure className="mt-2 rounded-xl overflow-hidden border border-surface-200 bg-surface-100">
      <button type="button" className="block w-full" onClick={() => onOpen?.(image.dataUrl)} title="Open full size">
        <img src={image.dataUrl} alt={image.prompt} className="w-full max-h-[420px] object-contain bg-surface-50" />
      </button>
      <figcaption className="flex items-center gap-2 flex-wrap px-2.5 py-1.5 text-[0.71em] text-surface-500">
        <span className="truncate" title={image.model}>{image.model} · {Math.round(image.bytes / 1024)} KB</span>
        <span className="flex-1" />
        <button type="button" className="hover:text-surface-800" onClick={() => onOpen?.(image.dataUrl)}>full size</button>
        <button type="button" className="hover:text-surface-800" onClick={() => void saveAs()}>save as…</button>
        {image.savedPath && (
          <button type="button" className="hover:text-surface-800" title={image.savedPath}
            onClick={() => { void navigator.clipboard?.writeText(image.savedPath || ''); flashNote('Path copied'); }}>copy path</button>
        )}
        {image.savedPath && (
          <button type="button" className="hover:text-surface-800" onClick={() => void window.electronAPI.revealInFolder(image.savedPath || '')}>reveal</button>
        )}
        {note && <span className="text-primary-600">{note}</span>}
      </figcaption>
    </figure>
  );
}

function Lightbox({ src, onClose }: { src: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 os-modal flex items-center justify-center bg-black/70 p-6" role="dialog" aria-modal="true"
      onClick={onClose}>
      <img src={src} alt="" className="max-h-full max-w-full rounded-xl shadow-2xl" onClick={(e) => e.stopPropagation()} />
      <button type="button" onClick={onClose} aria-label="Close"
        className="absolute top-4 right-5 text-white/80 hover:text-white text-2xl">✕</button>
    </div>
  );
}

/** A paragraph that IS an image: a bare data URL or a markdown image line. */
function imageSourceIn(line: string): string | null {
  const t = line.trim();
  const md = /^!\[[^\]]*\]\(([^)]+)\)$/.exec(t);
  if (md && (md[1].startsWith('data:image/') || /^https?:\/\//.test(md[1]))) return md[1];
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(t)) return t;
  return null;
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function extractUrls(text: string): string[] {
  return (text.match(/https?:\/\/[^\s)"']+/g) || []).slice(0, 8);
}

function titleFromDetail(detail: string): string {
  const m = /^Title:\s*(.+)$/m.exec(detail) || /Read “([^”]+)”/.exec(detail);
  return m ? m[1].slice(0, 120) : '';
}

// Markdown renderer: headings, bold, inline code, bullets, fenced code blocks.
function renderContent(text: string, fontPx: number, onOpenImage?: (src: string) => void): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const segments = text.split(/```/);
  segments.forEach((seg, si) => {
    if (si % 2 === 1) {
      // fenced block: first line may be the language
      const nl = seg.indexOf('\n');
      const lang = nl > 0 ? seg.slice(0, nl).trim() : '';
      const code = nl > 0 ? seg.slice(nl + 1) : seg;
      nodes.push(<CodeBlock key={'c' + si} code={code.replace(/\n$/, '')} lang={lang} />);
      return;
    }
    seg.split(/\n+/).forEach((para, pi) => {
      const key = si + '-' + pi;
      if (!para.trim()) return;
      const imgSrc = imageSourceIn(para);
      if (imgSrc) {
        nodes.push(
          <button key={key} type="button" onClick={() => onOpenImage?.(imgSrc)} title="Open full size"
            className="block my-1 rounded-lg overflow-hidden border border-surface-200">
            <img src={imgSrc} alt="" className="max-h-72 object-contain bg-surface-50" />
          </button>
        );
        return;
      }
      if (para.startsWith('### ')) { nodes.push(<h4 key={key} className="mt-3 mb-1 text-[1em] font-semibold text-surface-900">{para.slice(4)}</h4>); return; }
      if (para.startsWith('## ')) { nodes.push(<h3 key={key} className="mt-3 mb-1 font-semibold text-surface-900">{para.slice(3)}</h3>); return; }
      const html = para
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/\*\*([^*]+)\*\*/g, '<strong class="text-surface-900">$1</strong>')
        .replace(/`([^`]+)`/g, '<code class="px-1.5 py-0.5 rounded bg-surface-100 text-primary-700 text-[0.85em]">$1</code>')
        .replace(/(https?:\/\/[^\s<"']+)/g, '<a href="$1" target="_blank" rel="noreferrer" class="text-primary-600 underline break-all">$1</a>');
      const isBullet = /^[-*] /.test(para);
      nodes.push(isBullet
        ? <li key={key} className="ml-4 list-disc text-surface-700" style={{ fontSize: fontPx }} dangerouslySetInnerHTML={{ __html: html.slice(2) }} />
        : <p key={key} className="text-surface-700 leading-relaxed" style={{ fontSize: fontPx }} dangerouslySetInnerHTML={{ __html: html }} />);
    });
  });
  return nodes;
}
