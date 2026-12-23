import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { registerTools } from './build/tools/register.js';

const app = express();
app.use(express.json());

const server = new McpServer({ name: 'revit-mcp', version: '1.0.0' });
await registerTools(server);

app.get('/health', (req, res) => res.json({ status: 'ok', server: 'revit-mcp' }));

app.get('/tools', (req, res) => {
  const tools = server._tools || {};
  res.json({ tools: Object.keys(tools).map(name => ({ name, description: tools[name]?.description || '' })) });
});

app.post('/tools/:toolName', async (req, res) => {
  const tool = server._tools?.[req.params.toolName];
  if (!tool) return res.status(404).json({ error: 'Tool not found' });
  try {
    const result = await tool.handler(req.body);
    res.json({ success: true, result });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

const transports = {};

app.get('/sse', async (req, res) => {
  const transport = new SSEServerTransport('/messages', res);
  transports[transport.sessionId] = transport;
  res.on('close', () => delete transports[transport.sessionId]);
  await server.connect(transport);
});

app.post('/messages', async (req, res) => {
  const sessionId = req.query.sessionId;
  const transport = transports[sessionId];
  if (transport) {
    await transport.handlePostMessage(req, res);
  } else {
    res.status(404).json({ error: 'Session not found' });
  }
});

const PORT = process.env.PORT || 3002;
app.listen(PORT, () => console.log(`Revit MCP on ${PORT}`));