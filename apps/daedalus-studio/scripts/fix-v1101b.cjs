const fs = require('fs');
const path = require('path');
const root = 'C:\\Users\\Mohammadamain\\Desktop\\deadalus\\apps\\daedalus-studio';

function mustReplaceOnce(file, oldText, newText, label) {
  const p = path.join(root, file);
  const t = fs.readFileSync(p, 'utf8');
  const n = t.split(oldText).length - 1;
  if (n !== 1) throw new Error(label + ': expected 1 occurrence, found ' + n + ' in ' + file);
  fs.writeFileSync(p, t.replace(oldText, newText));
  console.log('OK: ' + label);
}

// Fix 3 — AgentTeams route reads isRunning, but the store exposes runningAgentIds.
// Derive the flag from the store's own truth instead of inventing new state.
mustReplaceOnce(
  'src/renderer/routes/AgentTeams.tsx',
  '  const { runs, isRunning, runAgent } = useAgentTeamStore();',
  '  const { runs, runningAgentIds, runAgent } = useAgentTeamStore();\n  const isRunning = runningAgentIds.size > 0;',
  'AgentTeams isRunning'
);

// Fix 4 — assetsStore interface omits uploadBuffer (implemented but untyped).
mustReplaceOnce(
  'src/renderer/stores/assetsStore.ts',
  '  upload: (filePath: string) => Promise<void>;\n  remove: (id: string) => Promise<void>;',
  '  upload: (filePath: string) => Promise<void>;\n  uploadBuffer: (fileName: string, mimeType: string, buffer: ArrayBuffer) => Promise<void>;\n  remove: (id: string) => Promise<void>;',
  'assetsStore uploadBuffer type'
);

console.log('ALL FIXES APPLIED');
