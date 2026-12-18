import { loadProviderConfigs, saveProviderConfig } from '../db/repositories/settingsRepo.mjs';
import { readJsonBody, sendJson } from '../middleware/http.mjs';
import {
  cancelAgyLogin,
  getAgyLoginState,
  logoutAgyCli,
  startAgyLogin,
  submitAgyLoginCode,
} from '../providers/agyAuthService.mjs';
import { checkAllProvidersHealth, detectInstalledClis } from '../providers/llmProvider.mjs';
import { getProviderSpec, listProviderSpecs } from '../providers/providerRegistry.mjs';
import {
  discoverModelsForProvider,
  getStoredModelMeta,
  isProviderAuthenticated,
} from '../providers/modelDiscoveryService.mjs';
import {
  getFullRuntimeConfig,
  getRuntimeSettings,
  setRuntimeSettings,
} from '../services/orchestratorService.mjs';

export async function handleSettingsRoutes(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/cli-status') {
    sendJson(res, 200, await detectInstalledClis());
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/cli/agy-login/status') {
    sendJson(res, 200, await getAgyLoginState());
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/cli/agy-login') {
    const body = await readJsonBody(req);
    const mode = body.mode === 'browser' ? 'browser' : 'no-browser';
    sendJson(res, 200, await startAgyLogin({ mode }));
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/cli/agy-login/code') {
    const body = await readJsonBody(req);
    sendJson(res, 200, await submitAgyLoginCode(body.code));
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/cli/agy-login/cancel') {
    sendJson(res, 200, cancelAgyLogin());
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/cli/agy-login/logout') {
    sendJson(res, 200, await logoutAgyCli());
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/models/all') {
    const cfg = getFullRuntimeConfig();
    const storedConfigs = loadProviderConfigs();
    const specs = listProviderSpecs();
    const activeModel = getRuntimeSettings().model;
    const providersOut = [];

    for (const spec of specs) {
      const pCfg = storedConfigs[spec.id] || {};
      const apiKey = pCfg.apiKey || (spec.envKeyName ? process.env[spec.envKeyName] || '' : '');
      const authed = await isProviderAuthenticated(spec.id, apiKey);
      if (!authed) continue;
      let meta = getStoredModelMeta(spec.id);
      if (meta.models.length === 0) {
        await discoverModelsForProvider({ provider: spec.id, apiKey }).catch(() => {});
        meta = getStoredModelMeta(spec.id);
      }
      if (meta.models.length > 0) {
        providersOut.push({
          providerId: spec.id,
          providerName: spec.name,
          models: meta.models,
          groups: meta.groups || [],
          tier: meta.tier || null,
        });
      }
    }

    sendJson(res, 200, {
      activeProvider: cfg.provider,
      activeModel,
      providers: providersOut,
    });
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/models') {
    const cfg = getFullRuntimeConfig();
    const targetProvider = url.searchParams.get('provider') || cfg.provider;
    const authenticated = await isProviderAuthenticated(targetProvider, cfg.apiKey);

    if (!authenticated) {
      sendJson(res, 200, {
        provider: targetProvider,
        authenticated: false,
        currentModel: '',
        models: [],
        groups: [],
        tier: null,
      });
      return true;
    }

    let meta = getStoredModelMeta(targetProvider);
    if (
      (meta.models.length === 0 || (targetProvider === 'agy-cli' && !meta.tier)) &&
      url.searchParams.get('discover') === '1'
    ) {
      await discoverModelsForProvider({ provider: targetProvider, apiKey: cfg.apiKey });
      meta = getStoredModelMeta(targetProvider);
    }

    let activeModel = getRuntimeSettings().model;
    if (
      targetProvider === cfg.provider &&
      meta.models.length > 0 &&
      !meta.models.some((m) => m.id === activeModel)
    ) {
      activeModel = meta.models[0].id;
      setRuntimeSettings({ model: activeModel });
    }

    sendJson(res, 200, {
      provider: targetProvider,
      authenticated: true,
      currentModel: meta.models.some((m) => m.id === activeModel) ? activeModel : '',
      ...meta,
    });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/models/discover') {
    const body = await readJsonBody(req);
    const cfg = getFullRuntimeConfig();
    const targetProvider =
      typeof body.provider === 'string' && body.provider ? body.provider : cfg.provider;
    const targetKey = typeof body.apiKey === 'string' && body.apiKey ? body.apiKey : cfg.apiKey;
    const authenticated = await isProviderAuthenticated(targetProvider, targetKey);

    if (!authenticated) {
      sendJson(res, 200, {
        ok: true,
        provider: targetProvider,
        authenticated: false,
        currentModel: '',
        models: [],
        groups: [],
        tier: null,
      });
      return true;
    }

    await discoverModelsForProvider({ provider: targetProvider, apiKey: targetKey });
    const meta = getStoredModelMeta(targetProvider);
    let activeModel = getRuntimeSettings().model;
    if (
      targetProvider === cfg.provider &&
      meta.models.length > 0 &&
      !meta.models.some((m) => m.id === activeModel)
    ) {
      activeModel = meta.models[0].id;
      setRuntimeSettings({ model: activeModel });
    }

    sendJson(res, 200, {
      ok: true,
      provider: targetProvider,
      authenticated: true,
      currentModel: meta.models.some((m) => m.id === activeModel) ? activeModel : '',
      ...meta,
    });
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/providers') {
    const activeProvider = getRuntimeSettings().provider;
    const providers = await checkAllProvidersHealth(loadProviderConfigs());
    sendJson(res, 200, { activeProvider, providers });
    return true;
  }

  if (req.method === 'POST' && /^\/api\/providers\/[^/]+\/test$/.test(url.pathname)) {
    const id = decodeURIComponent(url.pathname.split('/')[3] || '');
    const spec = getProviderSpec(id);
    if (!spec) {
      sendJson(res, 404, { ok: false, error: 'Unknown provider' });
      return true;
    }
    const configs = loadProviderConfigs();
    const cfg = configs[id] || {};
    const apiKey = cfg.apiKey || (spec.envKeyName ? process.env[spec.envKeyName] || '' : '');
    const authed = await isProviderAuthenticated(id, apiKey);
    if (!authed) {
      sendJson(res, 200, {
        ok: false,
        authenticated: false,
        modelsCount: 0,
        message: spec.kind === 'cli' ? `${spec.name} is not signed in or binary missing.` : 'API key is missing.',
      });
      return true;
    }
    await discoverModelsForProvider({ provider: id, apiKey });
    const meta = getStoredModelMeta(id);
    sendJson(res, 200, {
      ok: true,
      authenticated: true,
      modelsCount: meta.models.length,
      message: `Connected (${meta.models.length} models ready).`,
    });
    return true;
  }

  if (req.method === 'POST' && url.pathname.startsWith('/api/providers/')) {
    const id = decodeURIComponent(url.pathname.replace('/api/providers/', ''));
    const spec = getProviderSpec(id);
    if (!spec) {
      sendJson(res, 404, { ok: false, error: 'Unknown provider' });
      return true;
    }
    const body = await readJsonBody(req);
    const saved = saveProviderConfig(id, {
      enabled: body.enabled,
      apiKey: body.apiKey,
      baseUrl: body.baseUrl,
      defaultModel: body.defaultModel,
    });
    if (body.activate === true || getRuntimeSettings().provider === id) {
      setRuntimeSettings({
        provider: id,
        apiKey: saved?.apiKey,
        baseUrl: saved?.baseUrl,
        model: saved?.defaultModel,
      });
    }
    const providers = await checkAllProvidersHealth(loadProviderConfigs());
    sendJson(res, 200, { ok: true, activeProvider: getRuntimeSettings().provider, providers });
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/settings') {
    sendJson(res, 200, getRuntimeSettings());
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/settings') {
    const body = await readJsonBody(req);
    setRuntimeSettings({
      provider: body.provider,
      apiKey: body.apiKey,
      openrouterApiKey: body.openrouterApiKey,
      baseUrl: body.baseUrl,
      model: body.model,
    });
    const full = getFullRuntimeConfig();
    let meta = getStoredModelMeta(full.provider);
    if (body.discoverModels === true && meta.models.length === 0) {
      await discoverModelsForProvider({ provider: full.provider, apiKey: full.apiKey });
      meta = getStoredModelMeta(full.provider);
      if (!full.model && meta.models.length > 0) {
        setRuntimeSettings({ model: meta.models[0].id });
      }
    }
    sendJson(res, 200, { ok: true, ...getRuntimeSettings(), ...meta });
    return true;
  }

  return false;
}
