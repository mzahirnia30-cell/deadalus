// End-to-end harness: reproduces exactly what agentTeamStore does for each
// MCP agent (status -> listMCPTools -> callMCP with registry args), but speaks
// stdio JSON-RPC directly to the same commands the Electron main process runs.
'use strict';
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const REPO = path.resolve(__dirname, '..', '..', '..');
const NL = String.fromCharCode(10);

// Mirror of SERVERS defs in src/main/mcp.ts (repo mode)
const SERVERS = {
  'revit-design-mcp': { command: 'node', args: [path.join(REPO, 'revit-design-mcp', 'src', 'index.js')] },
  'revit-mcp': { command: 'node', args: [fs.existsSync(path.join(REPO, 'mcp-servers-for-revit', 'server', 'build', 'bundle.cjs')) ? 'build/bundle.cjs' : 'build/index.js'], cwd: path.join(REPO, 'mcp-servers-for-revit', 'server') },
  'architecture-mcp': { command: 'npx', args: ['-y', 'architecture-mcp'] },
};

// Mirror of AGENT_TEAM mcpArgs in src/renderer/services/agentRegistry.ts
const AGENTS = [
  { id: 'architect-agent', server: 'revit-design-mcp', tool: 'design_from_prompt', args: { prompt: 'ویلا دوطبقه ۲۵۰ متر با ۳ اتاق خواب، آشپزخانه، نشیمن، استخر', seed: 7 } },
  { id: 'revit-agent', server: 'revit-mcp', tool: 'say_hello', args: {} },
  { id: 'tenjin-agent', server: 'revit-mcp', tool: 'analyze_model_statistics', args: {} },
];

class StdioClient {
  constructor(def) {
    this.child = spawn(def.command, def.args, { cwd: def.cwd || REPO, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdout.setEncoding('utf-8');
    this.buf = '';
    this.map = new Map();
    this.nextId = 0;
    this.child.stdout.on('data', (c) => {
      this.buf += c;
      const lines = this.buf.split(NL);
      this.buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const m = JSON.parse(line);
          if (typeof m.id === 'number' && this.map.has(m.id)) {
            const p = this.map.get(m.id);
            this.map.delete(m.id);
            clearTimeout(p.t);
            if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
          }
        } catch { /* stderr noise in stdout would be a server bug; ignore non-JSON */ }
      }
    });
    this.child.stderr.setEncoding('utf-8');
    this.child.stderr.on('data', () => { /* logged server chatter */ });
    this.child.on('exit', (code) => { for (const [, p] of this.map) { clearTimeout(p.t); p.rej(new Error('server exited ' + code)); } this.map.clear(); });
  }
  request(method, params, timeoutMs = 45000) {
    const id = ++this.nextId;
    return new Promise((res, rej) => {
      const t = setTimeout(() => { this.map.delete(id); rej(new Error('timeout ' + method)); }, timeoutMs);
      this.map.set(id, { res, rej, t });
      this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + NL);
    });
  }
  async callTool(name, args) {
    try { await this.request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'harness', version: '1' } }, 15000); } catch { /* tolerated upstream too */ }
    this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + NL);
    const r = await this.request('tools/call', { name, arguments: args || {} }, 100000);
    const texts = (r.content || []).filter((c) => c.type === 'text').map((c) => c.text || '');
    return texts.join(NL) || '';
  }
  kill() { try { this.child.kill(); } catch { /* already gone */ } }
}

async function main() {
  const clients = new Map();
  const get = (k) => { if (!clients.has(k)) clients.set(k, new StdioClient(SERVERS[k])); return clients.get(k); };
  let failures = 0;

  for (const a of AGENTS) {
    const label = a.id + ' (' + a.server + '.' + a.tool + ')';
    try {
      const c = get(a.server);
      // step 1: tools/list (what listMCPTools does)
      const tl = await c.request('tools/list', {}, 30000);
      const names = (tl.tools || []).map((t) => t.name);
      const has = names.includes(a.tool);
      console.log('PASS list  ' + label + ' -> ' + names.length + ' tools, has tool: ' + has);
      if (!has) failures++;
      // step 2: tools/call with registry args (what the execute step does)
      const text = await c.callTool(a.tool, a.args);
      const ok = text && !text.startsWith('ERROR:');
      console.log((ok ? 'PASS call  ' : 'FAIL call  ') + label + ' -> ' + text.slice(0, 140).replace(/\n/g, ' '));
      if (!ok) failures++;
    } catch (e) {
      console.log('FAIL ' + label + ' -> ' + (e && e.message));
      failures++;
    }
  }

  for (const c of clients.values()) c.kill();
  console.log(failures === 0 ? 'ALL AGENT FLOWS PASS' : failures + ' FAILURE(S)');
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error('harness error', e); process.exit(1); });
