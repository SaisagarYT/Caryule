import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { loadSettings, saveSetting } from '../db/repositories/settingsRepo.mjs';
import { agyAcp } from './agyAcpClient.mjs';
import { checkAgyLoginStatus } from './agyAuthService.mjs';

const execFileAsync = promisify(execFile);
const AGY_BIN = process.platform === 'win32' ? 'agy.exe' : 'agy';
const isWin = process.platform === 'win32';

function modelsKey(provider) {
  return `models_${String(provider || 'local').trim()}`;
}

function tierKey(provider) {
  return `models_tier_${String(provider || 'local').trim()}`;
}

function configKey(provider) {
  return `models_config_${String(provider || 'local').trim()}`;
}

function formatEffortLabel(rawLevel) {
  const clean = String(rawLevel || '').trim();
  const lower = clean.toLowerCase();
  if (lower === 'xhigh' || lower === 'extra') return 'Extra High';
  if (lower === 'low') return 'Low';
  if (lower === 'medium') return 'Medium';
  if (lower === 'high') return 'High';
  return clean;
}

/** Clears cached models, configOptions, and tier for a provider when logged out. */
export function clearStoredModels(provider) {
  saveSetting(modelsKey(provider), '');
  saveSetting(tierKey(provider), '');
  saveSetting(configKey(provider), '');
  if (provider === 'agy-cli') {
    agyAcp.availableModels = [];
    agyAcp.configOptions = [];
    agyAcp.tier = null;
  }
}

/**
 * Verifies live authentication state for any provider before allowing model discovery or serving cached models.
 */
export async function isProviderAuthenticated(provider, apiKey = '') {
  if (provider === 'agy-cli') {
    const signedIn = await checkAgyLoginStatus();
    if (!signedIn) {
      clearStoredModels('agy-cli');
    }
    return signedIn;
  }
  if (provider === 'openrouter' || provider === 'openai' || provider === 'anthropic') {
    return Boolean(typeof apiKey === 'string' && apiKey.trim());
  }
  if (provider === 'claude-cli' || provider === 'codex-cli') {
    const bin = provider === 'claude-cli' ? 'claude' : 'codex';
    try {
      await execFileAsync(bin, ['--version'], { timeout: 3000, shell: isWin });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Dynamically groups flat model variants like `"Gemini 4 Hydrogen (High)"`
 * into `{ baseId, name, levelCategory, levels: [{ id, level, label }] }` without hardcoding any names or levels.
 */
export function groupModelsDynamically(flatModels, configOptions = []) {
  const models = Array.isArray(flatModels) ? flatModels : [];
  const levelCfg = Array.isArray(configOptions)
    ? configOptions.find((c) => c?.category === 'thought_level' || c?.id === 'thought_level')
    : null;
  const modelCfg = Array.isArray(configOptions)
    ? configOptions.find((c) => c?.category === 'model' || c?.id === 'model')
    : null;

  const baseNameById = new Map();
  for (const opt of modelCfg?.options || []) {
    if (opt?.value && opt?.name) baseNameById.set(String(opt.value), String(opt.name));
  }

  const levelLabelByValue = new Map();
  for (const opt of levelCfg?.options || []) {
    if (opt?.value && opt?.name) {
      levelLabelByValue.set(String(opt.value).toLowerCase(), formatEffortLabel(opt.name));
    }
  }

  const levelCategory = levelCfg?.name || 'Thinking effort';
  const groupMap = new Map();

  for (const item of models) {
    if (!item?.id) continue;
    const id = String(item.id);
    const label = String(item.label || item.id);

    const parenMatch = label.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    let baseName = label;
    let baseId = id;
    let levelName = '';

    if (parenMatch) {
      baseName = parenMatch[1].trim();
      const rawLevel = parenMatch[2].trim();
      const lastDash = id.lastIndexOf('-');
      const suffix = lastDash > 0 ? id.slice(lastDash + 1).toLowerCase() : rawLevel.toLowerCase();
      baseId = lastDash > 0 ? id.slice(0, lastDash) : baseName.toLowerCase().replace(/\s+/g, '-');
      levelName = levelLabelByValue.get(suffix) || formatEffortLabel(rawLevel);
      if (!baseNameById.has(baseId) && modelCfg?.options?.length === 1) {
        const onlyBase = modelCfg.options[0];
        if (id.startsWith(`${onlyBase.value}-`)) {
          baseId = String(onlyBase.value);
          baseName = String(onlyBase.name || baseName);
        }
      }
    }

    let entry = groupMap.get(baseId);
    if (!entry) {
      entry = {
        baseId,
        name: baseNameById.get(baseId) || baseName,
        levelCategory,
        levels: [],
      };
      groupMap.set(baseId, entry);
    }

    if (levelName) {
      entry.levels.push({ id, level: levelName, label });
    }
  }

  const LEVEL_ORDER = new Map([
    ['low', 1],
    ['medium', 2],
    ['high', 3],
    ['extra high', 4],
    ['xhigh', 4],
    ['extra', 4],
  ]);

  return Array.from(groupMap.values()).map((g) => {
    const sortedLevels = [...g.levels].sort((a, b) => {
      const ra = LEVEL_ORDER.get(a.level.toLowerCase()) ?? 99;
      const rb = LEVEL_ORDER.get(b.level.toLowerCase()) ?? 99;
      return ra - rb;
    });
    return {
      ...g,
      levels: sortedLevels,
      defaultModelId: sortedLevels[0]?.id || g.baseId,
    };
  });
}

/** Loads auto-detected models previously persisted in SQLite for a provider. */
export function getStoredModels(provider) {
  const all = loadSettings();
  const raw = all[modelsKey(provider)];
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((m) => m && m.id) : [];
  } catch {
    return [];
  }
}

export function getStoredModelMeta(provider) {
  const all = loadSettings();
  let tier = null;
  let configOptions = [];
  try {
    if (all[tierKey(provider)]) tier = JSON.parse(all[tierKey(provider)]);
  } catch {
    tier = null;
  }
  try {
    if (all[configKey(provider)]) {
      const parsed = JSON.parse(all[configKey(provider)]);
      if (Array.isArray(parsed)) configOptions = parsed;
    }
  } catch {
    configOptions = [];
  }
  const models = getStoredModels(provider);
  return {
    models,
    groups: groupModelsDynamically(models, configOptions),
    tier,
  };
}

/** Persists auto-detected { id, label }[] model records + metadata into SQLite. */
export function saveStoredModels(provider, models, meta = {}) {
  const clean = (Array.isArray(models) ? models : [])
    .filter((m) => m && typeof m.id === 'string' && m.id.trim())
    .map((m) => ({
      id: m.id.trim(),
      label: String(m.label || m.id).trim(),
    }));
  saveSetting(modelsKey(provider), JSON.stringify(clean));
  if (meta.tier !== undefined) {
    saveSetting(tierKey(provider), meta.tier ? JSON.stringify(meta.tier) : '');
  }
  if (Array.isArray(meta.configOptions)) {
    saveSetting(configKey(provider), JSON.stringify(meta.configOptions));
  }
  return clean;
}

function parseAgyModelsCliOutput(stdout) {
  const models = [];
  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^fetching\b/i.test(line) || /^error:/i.test(line)) continue;
    const parts = line.split('\t').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      models.push({ id: parts[0], label: parts[1] });
    } else if (/^[a-z0-9._-]+$/i.test(line)) {
      models.push({ id: line, label: line });
    }
  }
  return models;
}

async function discoverAgyModels() {
  const signedIn = await checkAgyLoginStatus();
  if (!signedIn) {
    clearStoredModels('agy-cli');
    return [];
  }

  if (!agyAcp.sessionId || agyAcp.availableModels.length === 0 || !agyAcp.tier) {
    await agyAcp.ensureStarted().catch(() => {});
  }

  if (Array.isArray(agyAcp.availableModels) && agyAcp.availableModels.length > 0) {
    return saveStoredModels('agy-cli', agyAcp.availableModels, {
      tier: agyAcp.tier,
      configOptions: agyAcp.configOptions,
    });
  }

  try {
    const { stdout } = await execFileAsync(AGY_BIN, ['models'], { timeout: 25000, shell: false });
    const parsed = parseAgyModelsCliOutput(stdout);
    if (parsed.length > 0) {
      return saveStoredModels('agy-cli', parsed);
    }
  } catch {
    // ignore if agy models fails
  }
  return getStoredModels('agy-cli');
}

async function discoverApiModels(provider, apiKey) {
  if (!apiKey) return [];

  try {
    if (provider === 'openrouter') {
      const res = await fetch('https://openrouter.ai/api/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (res.ok) {
        const json = await res.json();
        const list = (json?.data || []).slice(0, 80).map((m) => ({
          id: m.id,
          label: m.name || m.id,
        }));
        if (list.length > 0) return saveStoredModels(provider, list);
      }
    } else if (provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (res.ok) {
        const json = await res.json();
        const list = (json?.data || [])
          .filter((m) => m?.id)
          .slice(0, 80)
          .map((m) => ({ id: m.id, label: m.id }));
        if (list.length > 0) return saveStoredModels(provider, list);
      }
    } else if (provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/models', {
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
      });
      if (res.ok) {
        const json = await res.json();
        const list = (json?.data || []).map((m) => ({
          id: m.id,
          label: m.display_name || m.id,
        }));
        if (list.length > 0) return saveStoredModels(provider, list);
      }
    }
  } catch {
    // preserve stored cache if remote endpoint is unreachable
  }

  return getStoredModels(provider);
}

/**
 * Dynamically detects all available models for an authenticated provider and stores them in SQLite.
 * Returns [] if the provider is not authenticated.
 */
export async function discoverModelsForProvider({ provider, apiKey = '' }) {
  if (!(await isProviderAuthenticated(provider, apiKey))) {
    return [];
  }
  if (provider === 'agy-cli') {
    return discoverAgyModels();
  }
  if (provider === 'openrouter' || provider === 'openai' || provider === 'anthropic') {
    return discoverApiModels(provider, apiKey);
  }
  return getStoredModels(provider);
}
