/**
 * Centralized server configuration (environment defaults + runtime overrides).
 */

export const SERVER_PORT = Number(process.env.PORT || 8000);
export const MAX_JSON_BODY_BYTES = 1_000_000;
export const FETCH_TIMEOUT_MS = 8_000;
export const ACP_TIMEOUT_MS = 45_000;
export const CLI_TIMEOUT_MS = 90_000;

export const ENV_DEFAULTS = {
  provider: process.env.CARULE_PROVIDER || 'openrouter',
  apiKey:
    process.env.OPENROUTER_API_KEY ||
    process.env.OPENAI_API_KEY ||
    process.env.ANTHROPIC_API_KEY ||
    '',
  model: process.env.CARULE_MODEL || '',
};
