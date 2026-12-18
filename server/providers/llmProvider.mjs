import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { CLI_TIMEOUT_MS } from '../config/settings.mjs';
import { agyAcp } from './agyAcpClient.mjs';
import { cancelAgyLogin, checkAgyLoginStatus } from './agyAuthService.mjs';
import { discoverModelsForProvider, isProviderAuthenticated } from './modelDiscoveryService.mjs';
import { getProviderSpec, listProviderSpecs, maskSecret } from './providerRegistry.mjs';

const execFileAsync = promisify(execFile);
const isWin = process.platform === 'win32';

async function checkBinary(cmd) {
  try {
    await execFileAsync(cmd, ['--version'], { timeout: 3000, shell: isWin });
    return true;
  } catch {
    return false;
  }
}

export async function detectInstalledClis() {
  const [agy, claude, codex] = await Promise.all([
    checkBinary('agy'),
    checkBinary('claude'),
    checkBinary('codex'),
  ]);
  let agyAuthenticated = false;
  if (agy) {
    agyAuthenticated = await checkAgyLoginStatus();
    if (agyAuthenticated) {
      if (!agyAcp.sessionId) {
        await agyAcp.ensureStarted().catch(() => {});
      }
      if (agyAcp.availableModels?.length > 0) {
        void discoverModelsForProvider({ provider: 'agy-cli' });
      }
    }
  }
  return {
    agy,
    claude,
    codex,
    agyAuthenticated,
    agyAccount: agyAuthenticated ? agyAcp.accountLabel || '' : '',
    agyError: agy && !agyAuthenticated ? agyAcp.lastError || 'Authentication required' : '',
  };
}

export function getProviderDiagnostics() {
  return {
    agyAuthenticated: !agyAcp.authRequired,
    agyAccount: !agyAcp.authRequired ? agyAcp.accountLabel || '' : '',
    agyError: agyAcp.lastError || '',
  };
}

export function warmUpProvider(provider) {
  if (provider === 'agy-cli') {
    void checkAgyLoginStatus().then((ok) => {
      if (ok) {
        void agyAcp
          .ensureStarted()
          .then(() => discoverModelsForProvider({ provider: 'agy-cli' }))
          .catch(() => {});
      } else {
        agyAcp.lastError = 'Authentication required';
      }
    });
  }
}

export function shutdownProviders() {
  cancelAgyLogin();
  agyAcp.close();
}

function runCliPrompt(cmd, args, timeoutMs = CLI_TIMEOUT_MS, extraEnv = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: isWin,
      env: { ...process.env, ...extraEnv },
    });

    let stdout = '';
    const timer = setTimeout(() => {
      child.kill();
      resolve(null);
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve(code === 0 ? stdout.trim() || null : null);
    });
  });
}

export async function checkAllProvidersHealth(storedConfigs = {}) {
  const specs = listProviderSpecs();
  const results = await Promise.all(
    specs.map(async (spec) => {
      const cfg = storedConfigs[spec.id] || {};
      const apiKey = cfg.apiKey || (spec.envKeyName ? process.env[spec.envKeyName] || '' : '');
      const baseUrl = cfg.baseUrl || spec.defaultBaseUrl || '';
      const enabled = cfg.enabled !== undefined ? cfg.enabled : true;

      let installed = spec.kind === 'api';
      if (spec.kind === 'cli' && spec.binary) {
        installed = await checkBinary(spec.binary);
      }

      let authenticated = false;
      let accountLabel = '';
      let error = '';
      if (spec.id === 'agy-cli') {
        authenticated = installed ? await checkAgyLoginStatus() : false;
        accountLabel = authenticated ? agyAcp.accountLabel || '' : '';
        if (installed && !authenticated) error = agyAcp.lastError || 'Sign in required';
      } else if (spec.kind === 'cli') {
        authenticated = installed ? await isProviderAuthenticated(spec.id, apiKey) : false;
        if (!installed) error = `${spec.binary} CLI not found`;
      } else {
        authenticated = Boolean(apiKey);
        if (!authenticated) error = 'API key required';
      }

      return {
        id: spec.id,
        name: spec.name,
        kind: spec.kind,
        authMode: spec.authMode,
        binary: spec.binary,
        installCmd: spec.installCmd,
        loginCmd: spec.loginCmd,
        defaultBaseUrl: spec.defaultBaseUrl,
        supportsCustomBaseUrl: spec.supportsCustomBaseUrl,
        supportsApiKey: spec.supportsApiKey,
        enabled,
        hasApiKey: Boolean(apiKey),
        maskedKey: maskSecret(apiKey),
        baseUrl,
        defaultModel: cfg.defaultModel || '',
        installed,
        authenticated,
        accountLabel,
        error,
      };
    })
  );
  return results;
}

export async function generateText({ provider, apiKey, baseUrl, model, systemPrompt, userPrompt }) {
  if (provider === 'local') return null;

  const combinedPrompt = `${systemPrompt}\n\n${userPrompt}`;

  if (provider === 'agy-cli') {
    return agyAcp.prompt({ model, systemPrompt, userPrompt });
  }
  if (provider === 'claude-cli') {
    const extraEnv = {};
    if (apiKey) extraEnv.ANTHROPIC_API_KEY = apiKey;
    if (baseUrl) extraEnv.ANTHROPIC_BASE_URL = baseUrl;
    const args = ['-p', combinedPrompt, '--permission-mode', 'bypassPermissions'];
    if (model) args.push('--model', model);
    return runCliPrompt('claude', args, CLI_TIMEOUT_MS, extraEnv);
  }
  if (provider === 'codex-cli') {
    const extraEnv = {};
    if (apiKey) extraEnv.OPENAI_API_KEY = apiKey;
    if (baseUrl) extraEnv.OPENAI_BASE_URL = baseUrl;
    const args = ['exec', combinedPrompt];
    if (model) args.push('--model', model);
    return runCliPrompt('codex', args, CLI_TIMEOUT_MS, extraEnv);
  }

  const spec = getProviderSpec(provider);
  const resolvedBase = (baseUrl || spec?.defaultBaseUrl || '').replace(/\/+$/, '');
  if (!apiKey || !model) return null;

  if (provider === 'anthropic') {
    const res = await fetch(`${resolvedBase || 'https://api.anthropic.com/v1'}/messages`, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        max_tokens: 1024,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.content?.[0]?.text || null;
  }

  if (provider === 'openai') {
    const res = await fetch(`${resolvedBase || 'https://api.openai.com/v1'}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.choices?.[0]?.message?.content || null;
  }

  // OpenRouter (or OpenAI-compatible router)
  const res = await fetch(`${resolvedBase || 'https://openrouter.ai/api/v1'}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json?.choices?.[0]?.message?.content || null;
}

export async function generateJson(opts) {
  const raw = await generateText(opts);
  if (!raw) return null;
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  return JSON.parse(match[0]);
}
