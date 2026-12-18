/**
 * Deterministic URL Policy Gate (SSRF & unsafe scheme protection).
 * Runs before any worker navigates to or fetches a target URL.
 */

const BLOCKED_SCHEMES = new Set(['file:', 'javascript:', 'data:', 'vbscript:', 'ftp:']);

const PRIVATE_IP_PATTERNS = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
];

export function checkUrlPolicy(rawUrl, policy = {}) {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { allowed: false, reason: 'Empty URL' };
  }

  const withScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { allowed: false, reason: 'Malformed URL' };
  }

  if (BLOCKED_SCHEMES.has(parsed.protocol)) {
    return { allowed: false, reason: `Blocked scheme: ${parsed.protocol}` };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { allowed: false, reason: `Unsupported protocol: ${parsed.protocol}` };
  }

  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';

  if (isLoopback && policy.allowLoopbackDev) {
    return { allowed: true, normalizedUrl: parsed.toString() };
  }

  if (isLoopback || PRIVATE_IP_PATTERNS.some((re) => re.test(host))) {
    return { allowed: false, reason: `Blocked private/loopback host: ${host}` };
  }

  return { allowed: true, normalizedUrl: parsed.toString() };
}
