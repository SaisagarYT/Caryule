/**
 * Declarative registry of all supported LLM & CLI providers.
 * Single source of truth for auth modes, binaries, env vars, base URLs, and capabilities.
 */

export const PROVIDER_REGISTRY = [
  {
    id: 'agy-cli',
    name: 'Antigravity CLI (agy)',
    kind: 'cli',
    authMode: 'oauth_cli',
    binary: 'agy',
    installCmd: 'Install Antigravity Desktop / CLI',
    loginCmd: 'agy login',
    defaultBaseUrl: '',
    supportsCustomBaseUrl: false,
    supportsApiKey: false,
    envKeyName: '',
    envBaseUrlName: '',
    capabilities: { streaming: true, jsonMode: true, modelDiscovery: true },
  },
  {
    id: 'claude-cli',
    name: 'Claude Code CLI',
    kind: 'cli',
    authMode: 'oauth_or_key',
    binary: 'claude',
    installCmd: 'npm install -g @anthropic-ai/claude-code',
    loginCmd: 'claude auth login',
    defaultBaseUrl: 'https://api.anthropic.com',
    supportsCustomBaseUrl: true,
    supportsApiKey: true,
    envKeyName: 'ANTHROPIC_API_KEY',
    envBaseUrlName: 'ANTHROPIC_BASE_URL',
    capabilities: { streaming: false, jsonMode: true, modelDiscovery: true },
  },
  {
    id: 'codex-cli',
    name: 'OpenAI Codex CLI',
    kind: 'cli',
    authMode: 'oauth_or_key',
    binary: 'codex',
    installCmd: 'npm install -g @openai/codex',
    loginCmd: 'codex login',
    defaultBaseUrl: 'https://api.openai.com/v1',
    supportsCustomBaseUrl: true,
    supportsApiKey: true,
    envKeyName: 'OPENAI_API_KEY',
    envBaseUrlName: 'OPENAI_BASE_URL',
    capabilities: { streaming: false, jsonMode: true, modelDiscovery: true },
  },
  {
    id: 'openrouter',
    name: 'OpenRouter API',
    kind: 'api',
    authMode: 'api_key',
    binary: '',
    installCmd: '',
    loginCmd: '',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    supportsCustomBaseUrl: true,
    supportsApiKey: true,
    envKeyName: 'OPENROUTER_API_KEY',
    envBaseUrlName: 'OPENROUTER_BASE_URL',
    capabilities: { streaming: false, jsonMode: true, modelDiscovery: true },
  },
  {
    id: 'anthropic',
    name: 'Anthropic API',
    kind: 'api',
    authMode: 'api_key',
    binary: '',
    installCmd: '',
    loginCmd: '',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    supportsCustomBaseUrl: true,
    supportsApiKey: true,
    envKeyName: 'ANTHROPIC_API_KEY',
    envBaseUrlName: 'ANTHROPIC_BASE_URL',
    capabilities: { streaming: false, jsonMode: true, modelDiscovery: true },
  },
  {
    id: 'openai',
    name: 'OpenAI / Compatible API',
    kind: 'api',
    authMode: 'api_key',
    binary: '',
    installCmd: '',
    loginCmd: '',
    defaultBaseUrl: 'https://api.openai.com/v1',
    supportsCustomBaseUrl: true,
    supportsApiKey: true,
    envKeyName: 'OPENAI_API_KEY',
    envBaseUrlName: 'OPENAI_BASE_URL',
    capabilities: { streaming: false, jsonMode: true, modelDiscovery: true },
  },
];

const BY_ID = new Map(PROVIDER_REGISTRY.map((p) => [p.id, p]));

export function getProviderSpec(providerId) {
  return BY_ID.get(providerId) || null;
}

export function listProviderSpecs() {
  return PROVIDER_REGISTRY;
}

export function maskSecret(secret) {
  const s = String(secret || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '••••••••';
  return `${s.slice(0, 6)}...${s.slice(-4)}`;
}
