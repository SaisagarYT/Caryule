import { listRecentRuns } from '../db/repositories/runRepo.mjs';
import { readJsonBody, sendJson } from '../middleware/http.mjs';
import { fetchAndExtractPage, grepMarkdown } from '../services/browserBridge.mjs';
import { startOrchestration } from '../services/orchestratorService.mjs';

export async function handleMcpRoute(req, res, url) {
  if (req.method !== 'POST' || url.pathname !== '/mcp') return false;

  const rpc = await readJsonBody(req);
  const id = rpc.id ?? null;

  if (rpc.method === 'initialize') {
    sendJson(res, 200, {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'carule-mcp', version: '0.1.0' },
      },
    });
    return true;
  }

  if (rpc.method === 'notifications/initialized') {
    res.writeHead(204);
    res.end();
    return true;
  }

  if (rpc.method === 'tools/list') {
    sendJson(res, 200, {
      jsonrpc: '2.0',
      id,
      result: {
        tools: [
          {
            name: 'carule_execute_goal',
            description: 'Decompose a compound web goal into parallel isolated Caryule subtasks and run them.',
            inputSchema: { type: 'object', properties: { goal: { type: 'string' } }, required: ['goal'] },
          },
          {
            name: 'carule_read_page',
            description: 'Fetch a URL safely (with SSRF policy) and extract clean Markdown.',
            inputSchema: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
          },
          {
            name: 'carule_grep_page',
            description: 'Search a URL for lines matching a keyword without loading the full page.',
            inputSchema: {
              type: 'object',
              properties: { url: { type: 'string' }, pattern: { type: 'string' } },
              required: ['url', 'pattern'],
            },
          },
          {
            name: 'carule_list_runs',
            description: 'List recent Caryule orchestration runs from SQLite.',
            inputSchema: { type: 'object', properties: {} },
          },
        ],
      },
    });
    return true;
  }

  if (rpc.method === 'tools/call') {
    const toolName = rpc.params?.name;
    const args = rpc.params?.arguments || {};

    if (toolName === 'carule_execute_goal') {
      const run = await startOrchestration({ goal: String(args.goal || '') });
      sendJson(res, 200, {
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(run, null, 2) }] },
      });
      return true;
    }

    if (toolName === 'carule_read_page') {
      const page = await fetchAndExtractPage(String(args.url || ''));
      sendJson(res, 200, {
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: `# ${page.title}\n\n${page.markdown}` }] },
      });
      return true;
    }

    if (toolName === 'carule_grep_page') {
      const page = await fetchAndExtractPage(String(args.url || ''));
      const matches = grepMarkdown(page.markdown, String(args.pattern || ''));
      sendJson(res, 200, {
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(matches, null, 2) }] },
      });
      return true;
    }

    if (toolName === 'carule_list_runs') {
      sendJson(res, 200, {
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(listRecentRuns(10), null, 2) }] },
      });
      return true;
    }

    sendJson(res, 200, {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Unknown tool: ${toolName}` },
    });
    return true;
  }

  sendJson(res, 200, {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${rpc.method}` },
  });
  return true;
}
