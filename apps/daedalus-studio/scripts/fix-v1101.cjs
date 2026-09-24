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

// Fix 1 — preload infinite recursion: inv() called itself instead of ipcRenderer.invoke
mustReplaceOnce(
  'src/preload/index.ts',
  'return inv(channel, ...args);',
  'return ipcRenderer.invoke(channel, ...args);',
  'preload inv() recursion'
);

// Fix 2 — chatStore drainPending: don't mutate the queued array with shift()
mustReplaceOnce(
  'src/renderer/stores/chatStore.ts',
  '    drainPending: (convId) => {\n      const queue = get().pendingByConv[convId] || [];\n      if (!queue.length || get().runs[convId]) return false;\n      const next = queue.shift()!;\n      set((s) => ({ pendingByConv: { ...s.pendingByConv, [convId]: queue } }));\n      void (next.asTask ? get().sendTask(next.text) : get().send(next.text, undefined, next.images));\n      return true;\n    },',
  '    drainPending: (convId) => {\n      const queue = get().pendingByConv[convId] || [];\n      if (!queue.length || get().runs[convId]) return false;\n      const [next, ...rest] = queue;\n      set((s) => ({ pendingByConv: { ...s.pendingByConv, [convId]: rest } }));\n      void (next.asTask ? get().sendTask(next.text) : get().send(next.text, undefined, next.images));\n      return true;\n    },',
  'chatStore drainPending mutation'
);

console.log('ALL FIXES APPLIED');
