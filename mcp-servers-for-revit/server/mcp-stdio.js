import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerTools } from './build/tools/register.js';

const server = new McpServer({ name: 'revit-mcp', version: '1.0.0' });
await registerTools(server);

process.title = 'revit-mcp';
const transport = new StdioServerTransport();
await server.connect(transport);
