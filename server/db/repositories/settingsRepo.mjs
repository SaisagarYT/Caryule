import { getDb } from '../client.mjs';

export function saveSetting(key, value) {
  const db = getDb();
  db.prepare(`
    INSERT INTO settings (key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, String(value ?? ''));
}

export function loadSettings() {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = {};
  for (const row of rows) out[row.key] = row.value;
  return out;
}

export function loadProviderConfigs() {
  const db = getDb();
  const rows = db
    .prepare('SELECT provider_id, enabled, api_key, base_url, default_model, updated_at FROM provider_configs')
    .all();
  const out = {};
  for (const r of rows) {
    out[r.provider_id] = {
      providerId: r.provider_id,
      enabled: Boolean(r.enabled),
      apiKey: r.api_key || '',
      baseUrl: r.base_url || '',
      defaultModel: r.default_model || '',
      updatedAt: r.updated_at,
    };
  }
  return out;
}

export function getProviderConfig(providerId) {
  const db = getDb();
  const r = db
    .prepare('SELECT provider_id, enabled, api_key, base_url, default_model, updated_at FROM provider_configs WHERE provider_id = ?')
    .get(providerId);
  if (!r) return null;
  return {
    providerId: r.provider_id,
    enabled: Boolean(r.enabled),
    apiKey: r.api_key || '',
    baseUrl: r.base_url || '',
    defaultModel: r.default_model || '',
    updatedAt: r.updated_at,
  };
}

export function saveProviderConfig(providerId, patch = {}) {
  const db = getDb();
  const existing = getProviderConfig(providerId);
  const next = {
    enabled: patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : existing ? (existing.enabled ? 1 : 0) : 1,
    api_key: patch.apiKey !== undefined ? String(patch.apiKey) : existing?.apiKey || '',
    base_url: patch.baseUrl !== undefined ? String(patch.baseUrl) : existing?.baseUrl || '',
    default_model: patch.defaultModel !== undefined ? String(patch.defaultModel) : existing?.defaultModel || '',
    updated_at: new Date().toISOString(),
  };
  db.prepare(`
    INSERT INTO provider_configs (provider_id, enabled, api_key, base_url, default_model, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(provider_id) DO UPDATE SET
      enabled = excluded.enabled,
      api_key = excluded.api_key,
      base_url = excluded.base_url,
      default_model = excluded.default_model,
      updated_at = excluded.updated_at
  `).run(providerId, next.enabled, next.api_key, next.base_url, next.default_model, next.updated_at);
  return getProviderConfig(providerId);
}
