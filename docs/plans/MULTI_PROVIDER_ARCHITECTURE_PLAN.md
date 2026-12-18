# Scalable Multi-Provider & Multi-Model Architecture Plan

> **Goal:** Replace single-provider global state (`provider` + `apiKey`) with a **declarative, registry-driven multi-provider system** supporting **Antigravity CLI (`agy`)**, **Claude Code / Anthropic**, **Codex CLI / OpenAI**, **OpenRouter**, and custom OpenAI-compatible endpoints—with isolated per-provider credentials, dependency/auth health checks, and multi-model orchestration.

---

## 1. Provider Convention Matrix (Research Summary)

| Provider | Kind | Auth Mechanism | Base URL / Endpoint | Headless / Non-Interactive Execution |
| :--- | :--- | :--- | :--- | :--- |
| **Antigravity CLI (`agy-cli`)** | CLI / ACP Daemon | Google OAuth / PKCE (`agy login`, `agy login --no-browser`) | Google internal (`cloudcode-pa.googleapis.com`) | Persistent `agy acp` stdio daemon (`AgyAcpClient`) or `agy -p "..." --output-format json` |
| **Claude Code (`claude-cli`)** | CLI | OAuth (`claude auth login` / `CLAUDE_CODE_OAUTH_TOKEN`) or `ANTHROPIC_API_KEY` / `ANTHROPIC_AUTH_TOKEN` | `ANTHROPIC_BASE_URL` (optional gateway) | `claude -p "..." --permission-mode bypassPermissions --output-format json` |
| **Codex CLI (`codex-cli`)** | CLI | `OPENAI_API_KEY` or `codex login` | `OPENAI_BASE_URL` (optional proxy/OpenRouter) | `codex exec "..."` / non-interactive CLI wrapper |
| **OpenRouter (`openrouter`)** | HTTP API | `OPENROUTER_API_KEY` (`Authorization: Bearer`) | `https://openrouter.ai/api/v1` (customizable) | OpenAI-compatible `POST /chat/completions` + `GET /models` |
| **Anthropic API (`anthropic`)** | HTTP API | `ANTHROPIC_API_KEY` (`x-api-key`) | `https://api.anthropic.com/v1` (customizable) | `POST /messages` |
| **OpenAI / Custom (`openai`)** | HTTP API | `OPENAI_API_KEY` (`Authorization: Bearer`) | `https://api.openai.com/v1` (or Ollama/LiteLLM URL) | OpenAI-compatible `POST /chat/completions` + `GET /models` |

---

## 2. Core Architecture (Scalability, Reliability, Reusability)

### 2.1 Declarative Provider Registry (`server/providers/providerRegistry.mjs`)
Single source of truth describing every supported provider—no scattered `if (provider === ...)` chains:
- Metadata per provider: `id`, `name`, `kind` (`'cli' | 'api'`), `authModes`, `binaryName`, `installCmd`, `loginCmd`, `defaultBaseUrl`, `supportsCustomBaseUrl`, `envKeyName`, `capabilities` (`{ streaming, jsonMode, modelDiscovery }`).
- Adding a new provider in the future only requires adding one registry entry + adapter binding.

### 2.2 Per-Provider Isolated Config & Credentials (`server/db/migrations.mjs` + `settingsRepo.mjs`)
- Instead of overwriting one global `apiKey` when switching providers, store a **`provider_configs`** map/table keyed by `providerId`:
  ```json
  {
    "agy-cli":    { "enabled": true, "defaultModel": "gemini-4-hydrogen-medium" },
    "claude-cli": { "enabled": true, "apiKey": "", "baseUrl": "" },
    "openrouter": { "enabled": true, "apiKey": "sk-or-...", "baseUrl": "https://openrouter.ai/api/v1" },
    "openai":     { "enabled": false, "apiKey": "", "baseUrl": "https://api.openai.com/v1" }
  }
  ```
- **Reliability:** Switching active provider in Settings never erases keys or custom base URLs for other providers.

### 2.3 Unified `ProviderAdapter` Contract (`server/providers/adapters/`)
Standardize all providers behind one reusable interface:
- `checkHealth(config)` → returns `{ installed, authenticated, accountLabel, version, error?, fixHint? }` (checks CLI binary on `PATH` / `--version`, OAuth status, or API key presence).
- `discoverModels(config)` → returns normalized `{ models, groups, tier }` (cached with TTL + manual refresh).
- `generateText({ systemPrompt, userPrompt, model, signal })` & `generateJson(...)` → handles retries, timeouts, and structured JSON extraction uniformly.
- **Fallback Chain (Reliability):** Optional secondary provider fallback if the primary provider hits rate-limit / quota / offline error.

### 2.4 Multi-Model Routing (`orchestratorService.mjs`)
- Support `providerId:modelId` (or explicit `roleModels: { planner, worker, critique, summary }`) so **different models/providers can collaborate in one run**:
  - e.g. `agy-cli:gemini-4-hydrogen-high` or `claude-cli:sonnet` for **Planner / Critique**
  - e.g. `openrouter:llama-3.3-70b` or `agy-cli:gemini-4-hydrogen-low` for fast **Browser Workers**.

---

## 3. Reusable Settings & Model Picker UI

### 3.1 Fix & Upgrade `ProfilePage.tsx` (AI Provider Card)
- **Fix layout bug** seen in screenshot (`AuthenticationSigned in as ...` — restore proper `.st-row-text` vertical/gap spacing).
- **Dynamic Registry-Driven Form** powered by `GET /api/providers`:
  - **CLI Providers (`agy-cli`, `claude-cli`, `codex-cli`)**:
    - Binary status pill (`Installed v...` / `Not found` with copyable install command).
    - Auth status + `Sign in` / `Log out` button.
    - Optional `API Key` & `Custom Base URL` fields for `claude-cli` / `codex-cli` (injected into child process `env`).
  - **API Providers (`openrouter`, `anthropic`, `openai`)**:
    - Masked `API Key` input, `Base URL` input (pre-filled with default, editable for proxies/Ollama/LiteLLM), and **`Test Connection`** button.

### 3.2 Unified Multi-Provider `ModelSelector.tsx`
- Aggregate models from **all enabled & authenticated providers** into grouped sections in `ModelSelector` (e.g., *Antigravity CLI*, *OpenRouter*, *Claude*, *OpenAI*), so users can pick any model across providers directly from the prompt bar without switching global settings each time.

---

## 4. Phased Implementation Order
1. **Phase 1 — Backend Registry & Per-Provider Storage**: Create `providerRegistry.mjs`, add `provider_configs` persistence in `carule.db`, and migrate `settings.mjs` / `settings.routes.mjs` (preserving backward compatibility).
2. **Phase 2 — Unified Adapters & Health Checks**: Refactor `llmProvider.mjs` and `modelDiscoveryService.mjs` to use the registry + per-provider `checkHealth()` + `GET /api/providers`.
3. **Phase 3 — Settings UI & `Authentication` Spacing Fix**: Update `ProfilePage.tsx` to render per-provider cards dynamically with `Test Connection` / binary status / base URL + fix `.st-row-text` spacing.
4. **Phase 4 — Cross-Provider `ModelSelector` & Multi-Model Orchestration**: Expose all authenticated providers' models in `ModelSelector.tsx` and allow `providerId:modelId` routing in `orchestratorService.mjs`.
