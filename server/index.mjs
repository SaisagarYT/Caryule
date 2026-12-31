import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { SERVER_PORT } from './config/settings.mjs';
import { closeDb } from './db/client.mjs';
import { runMigrations } from './db/migrations.mjs';
import { HttpError, sendJson, sendOptions } from './middleware/http.mjs';
import { checkAgyLoginStatus } from './providers/agyAuthService.mjs';
import { getProviderDiagnostics, shutdownProviders } from './providers/llmProvider.mjs';
import { handleMcpRoute } from './routes/mcp.routes.mjs';
import { handleRunRoutes } from './routes/runs.routes.mjs';
import { handleSettingsRoutes } from './routes/settings.routes.mjs';
import { handleSkillRoutes } from './routes/skills.routes.mjs';
import { handleSttRoutes } from './routes/stt.routes.mjs';
import { handleTaskRoutes } from './routes/tasks.routes.mjs';
import { getRuntimeSettings, initRuntimeConfig } from './services/orchestratorService.mjs';

export function createCaruleServer(port = SERVER_PORT) {
  runMigrations();
  initRuntimeConfig();

  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://localhost:${port}`);

    if (req.method === 'OPTIONS') {
      sendOptions(res);
      return;
    }

    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        const cfg = getRuntimeSettings();
        if (cfg.provider === 'agy-cli' && getProviderDiagnostics().agyAuthenticated === false) {
          await checkAgyLoginStatus();
        }
        const diag = getProviderDiagnostics();
        sendJson(res, 200, {
          ok: true,
          service: 'carule-orchestrator',
          port,
          provider: cfg.provider,
          llmConfigured: Boolean(
            cfg.hasApiKey ||
              (cfg.provider === 'agy-cli' && diag.agyAuthenticated) ||
              cfg.provider === 'claude-cli' ||
              cfg.provider === 'codex-cli'
          ),
          agyAuthenticated: diag.agyAuthenticated,
          agyError: diag.agyError,
        });
        return;
      }

      if (await handleSettingsRoutes(req, res, url)) return;
      if (await handleTaskRoutes(req, res, url)) return;
      if (await handleRunRoutes(req, res, url)) return;
      if (await handleSkillRoutes(req, res, url)) return;
      if (await handleSttRoutes(req, res, url)) return;
      if (await handleMcpRoute(req, res, url)) return;

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.statusCode, { error: err.message });
        return;
      }
      sendJson(res, 500, { error: err instanceof Error ? err.message : 'Internal server error' });
    }
  });
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  const server = createCaruleServer(SERVER_PORT);
  server.listen(SERVER_PORT, () => {
    console.log(`[carule-server] Orchestrator listening on http://localhost:${SERVER_PORT}`);
  });

  const shutdown = () => {
    shutdownProviders();
    server.close(() => {
      closeDb();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
