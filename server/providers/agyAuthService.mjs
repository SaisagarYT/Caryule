import { execFile, spawn } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import { agyAcp } from './agyAcpClient.mjs';
import { saveStoredModels } from './modelDiscoveryService.mjs';

const execFileAsync = promisify(execFile);
const isWin = process.platform === 'win32';
const AGY_BIN = isWin ? 'agy.exe' : 'agy';

const EMPTY_STATE = () => ({
  status: 'idle',
  mode: null,
  authUrl: '',
  output: '',
  authenticated: false,
  error: '',
});

let loginState = EMPTY_STATE();
let loginChild = null;
let exitWaiters = [];

function resolveExitWaiters(result) {
  const waiters = exitWaiters;
  exitWaiters = [];
  for (const fn of waiters) fn(result);
}

/**
 * Checks whether the local Antigravity CLI already holds a valid sign-in session.
 * Uses `agy login --status` (exit 0 = signed in, exit 1 = signed out).
 */
export async function checkAgyLoginStatus() {
  try {
    const { stdout } = await execFileAsync(AGY_BIN, ['login', '--status'], {
      timeout: 4000,
      shell: false,
    });
    const emailMatch = String(stdout || '').match(/Signed in as\s+([^\s(]+)/i);
    agyAcp.accountLabel = emailMatch ? emailMatch[1].trim() : '';
    agyAcp.authRequired = false;
    agyAcp.lastError = '';
    return true;
  } catch {
    agyAcp.accountLabel = '';
    agyAcp.authRequired = true;
    return false;
  }
}

export function cancelAgyLogin() {
  if (loginChild && !loginChild.killed) {
    try {
      loginChild.kill();
    } catch {
      // ignore cleanup error
    }
  }
  loginChild = null;
  resolveExitWaiters({ ok: false, error: 'Login cancelled' });
  loginState = EMPTY_STATE();
  return { ok: true };
}

/**
 * Signs out of Antigravity CLI (`agy logout`), closes the ACP session, and clears cached tier/models.
 */
export async function logoutAgyCli() {
  cancelAgyLogin();
  agyAcp.close();
  try {
    await execFileAsync(AGY_BIN, ['logout'], { timeout: 6000, shell: false });
  } catch {
    // ignore if already logged out
  }
  agyAcp.authRequired = true;
  agyAcp.lastError = 'Authentication required';
  saveStoredModels('agy-cli', [], { tier: null, configOptions: [] });
  loginState = EMPTY_STATE();
  return { ok: true, authenticated: false };
}

function extractAuthUrl(text) {
  const clean = text.replace(/\x1B\[[0-9;]*[A-Za-z]/g, '');
  const match = clean.match(/https:\/\/[^\s"'<>]+/i);
  return match ? match[0] : '';
}

/**
 * Launches `agy login` (`browser`) or `agy login --no-browser` (`no-browser`)
 * and captures any sign-in URL printed to stdout/stderr.
 */
export async function startAgyLogin({ mode = 'no-browser' } = {}) {
  if (await checkAgyLoginStatus()) {
    void agyAcp
      .ensureStarted()
      .then(() => {
        if (agyAcp.availableModels?.length > 0) {
          saveStoredModels('agy-cli', agyAcp.availableModels, {
            tier: agyAcp.tier,
            configOptions: agyAcp.configOptions,
          });
        }
      })
      .catch(() => {});
    loginState = {
      status: 'authenticated',
      mode,
      authUrl: '',
      output: 'Already signed in to Antigravity CLI.',
      authenticated: true,
      error: '',
    };
    return { ...loginState };
  }

  cancelAgyLogin();

  const normalizedMode = mode === 'browser' ? 'browser' : 'no-browser';
  const args = normalizedMode === 'browser' ? ['login'] : ['login', '--no-browser'];

  loginState = {
    status: normalizedMode === 'browser' ? 'awaiting_browser' : 'awaiting_code',
    mode: normalizedMode,
    authUrl: '',
    output: '',
    authenticated: false,
    error: '',
  };

  let urlResolver = null;
  const urlReady = new Promise((resolve) => {
    urlResolver = resolve;
    setTimeout(resolve, 4200);
  });

  const child = spawn(AGY_BIN, args, {
    cwd: os.tmpdir(),
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: false,
  });
  loginChild = child;

  const handleChunk = (chunk) => {
    const text = chunk.toString();
    loginState.output = `${loginState.output}${text}`.slice(-3000);
    if (!loginState.authUrl) {
      const found = extractAuthUrl(loginState.output);
      if (found) {
        loginState.authUrl = found;
        urlResolver?.();
      }
    }
  };

  child.stdout?.on('data', handleChunk);
  child.stderr?.on('data', handleChunk);

  child.on('error', (err) => {
    if (loginChild === child) loginChild = null;
    const msg = err instanceof Error ? err.message : 'Failed to start agy login';
    loginState = { ...loginState, status: 'error', error: msg };
    urlResolver?.();
    resolveExitWaiters({ ok: false, error: msg });
  });

  child.on('close', (code) => {
    if (loginChild === child) loginChild = null;
    if (code === 0) {
      agyAcp.close();
      agyAcp.authRequired = false;
      agyAcp.lastError = '';
      void agyAcp
        .ensureStarted()
        .then(() => {
          if (agyAcp.availableModels?.length > 0) {
            saveStoredModels('agy-cli', agyAcp.availableModels, {
              tier: agyAcp.tier,
              configOptions: agyAcp.configOptions,
            });
          }
        })
        .catch(() => {});
      loginState = {
        ...loginState,
        status: 'authenticated',
        authenticated: true,
        error: '',
      };
      resolveExitWaiters({ ok: true, authenticated: true });
    } else if (loginState.status !== 'idle') {
      const msg = loginState.error || `agy login exited with code ${code ?? 'unknown'}`;
      loginState = { ...loginState, status: 'error', authenticated: false, error: msg };
      resolveExitWaiters({ ok: false, error: msg });
    }
    urlResolver?.();
  });

  await urlReady;
  return { ...loginState };
}

/**
 * Pipes the pasted Google authorization code into an active `agy login --no-browser` process.
 */
export async function submitAgyLoginCode(code) {
  const cleanCode = String(code || '').trim();
  if (!cleanCode) {
    return { ok: false, authenticated: false, error: 'Authorization code is required.' };
  }
  if (!loginChild || !loginChild.stdin?.writable) {
    if (await checkAgyLoginStatus()) {
      return { ok: true, authenticated: true };
    }
    return {
      ok: false,
      authenticated: false,
      error: 'No active CLI sign-in session. Click Sign in again.',
    };
  }

  const exitResultPromise = new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve({
        ok: false,
        authenticated: false,
        error: 'Timed out waiting for Antigravity CLI to verify code.',
      });
    }, 10000);
    exitWaiters.push((res) => {
      clearTimeout(timer);
      resolve(res);
    });
  });

  loginChild.stdin.write(`${cleanCode}\n`);
  const outcome = await exitResultPromise;
  if (outcome.ok) {
    return { ok: true, authenticated: true };
  }
  return {
    ok: false,
    authenticated: false,
    error: outcome.error || loginState.error || 'Verification failed.',
  };
}

export async function getAgyLoginState() {
  if (loginState.status !== 'authenticated') {
    const signedIn = await checkAgyLoginStatus();
    if (signedIn) {
      if (!agyAcp.sessionId) {
        void agyAcp
          .ensureStarted()
          .then(() => {
            if (agyAcp.availableModels?.length > 0) {
              saveStoredModels('agy-cli', agyAcp.availableModels, {
                tier: agyAcp.tier,
                configOptions: agyAcp.configOptions,
              });
            }
          })
          .catch(() => {});
      } else if (agyAcp.availableModels?.length > 0) {
        saveStoredModels('agy-cli', agyAcp.availableModels, {
          tier: agyAcp.tier,
          configOptions: agyAcp.configOptions,
        });
      }
      loginState = {
        ...loginState,
        status: 'authenticated',
        authenticated: true,
        error: '',
      };
    }
  }
  return { ...loginState };
}
