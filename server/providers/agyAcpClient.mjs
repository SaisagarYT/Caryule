import { spawn } from 'node:child_process';
import os from 'node:os';
import { ACP_TIMEOUT_MS } from '../config/settings.mjs';

const isWin = process.platform === 'win32';

/**
 * Persistent Antigravity ACP (--stdio) daemon.
 * Keeps one warm JSON-RPC session alive (~2.85s per turn vs ~67s cold CLI boot)
 * and blocks any external tool/browser launches via --sandbox + cancelled permissions.
 */
export class AgyAcpClient {
  constructor() {
    this.child = null;
    this.buf = '';
    this.nextId = 1;
    this.pending = new Map();
    this.sessionId = null;
    this.currentModelId = '';
    this.availableModels = [];
    this.configOptions = [];
    this.tier = null;
    this.turnText = '';
    this.readyPromise = null;
    this.authRequired = false;
    this.lastError = '';
    this.queue = Promise.resolve();
  }

  ensureStarted() {
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = (async () => {
      const bin = isWin ? 'agy.exe' : 'agy';
      this.child = spawn(
        bin,
        ['acp', '--stdio', '--sandbox', '--include-default-customizations=false'],
        {
          cwd: os.tmpdir(),
          stdio: ['pipe', 'pipe', 'pipe'],
        }
      );

      this.child.stdout.on('data', (chunk) => {
        this.buf += chunk.toString();
        const lines = this.buf.split('\n');
        this.buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.id && msg.method === 'session/request_permission') {
              this.child?.stdin.write(
                JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { outcome: { outcome: 'cancelled' } } }) + '\n'
              );
            } else if (msg.id && this.pending.has(msg.id)) {
              const { res, rej } = this.pending.get(msg.id);
              this.pending.delete(msg.id);
              if (msg.error) rej(new Error(msg.error.message || 'ACP error'));
              else res(msg.result);
            } else if (msg.method === 'session/update') {
              const u = msg.params?.update;
              if (u?.sessionUpdate === 'agent_message_chunk' && u?.content?.text) {
                this.turnText += u.content.text;
              }
            }
          } catch {
            // ignore non-JSON output
          }
        }
      });

      const reset = () => {
        for (const { rej } of this.pending.values()) rej(new Error('ACP closed'));
        this.pending.clear();
        this.child = null;
        this.sessionId = null;
        this.availableModels = [];
        this.configOptions = [];
        this.tier = null;
        this.readyPromise = null;
      };
      this.child.on('error', reset);
      this.child.on('close', reset);

      await this.send('initialize', { protocolVersion: 1, clientCapabilities: {} });
      try {
        const sess = await this.send('session/new', { cwd: os.tmpdir(), mcpServers: [] });
        this.sessionId = sess?.sessionId;
        this.currentModelId = sess?.models?.currentModelId || '';
        this.availableModels = Array.isArray(sess?.models?.availableModels)
          ? sess.models.availableModels
              .filter((m) => m && m.modelId)
              .map((m) => ({ id: String(m.modelId), label: String(m.name || m.modelId) }))
          : [];
        this.configOptions = Array.isArray(sess?.configOptions) ? sess.configOptions : [];
        const rawTier = sess?._meta?.antigravity?.tier;
        this.tier =
          rawTier && typeof rawTier === 'object' && rawTier.name
            ? {
                name: String(rawTier.name),
                id: String(rawTier.id || ''),
                upgradeUri: String(rawTier.upgradeUri || ''),
              }
            : null;
        this.authRequired = false;
        this.lastError = '';
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err || 'ACP startup failed');
        this.lastError = msg;
        this.authRequired = /auth/i.test(msg);
        this.readyPromise = null;
        if (this.child && !this.child.killed) {
          this.child.kill();
        }
        this.child = null;
        if (this.authRequired) {
          throw new Error('Antigravity CLI is not signed in ("Authentication required"). Run `agy login` in a terminal to sign in.');
        }
        throw err;
      }
    })();

    return this.readyPromise;
  }

  send(method, params, timeoutMs = ACP_TIMEOUT_MS) {
    if (!this.child || !this.child.stdin.writable) {
      return Promise.reject(new Error('ACP process not running'));
    }
    const id = this.nextId++;
    this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rej(new Error(`ACP timeout on ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        res: (val) => {
          clearTimeout(timer);
          res(val);
        },
        rej: (err) => {
          clearTimeout(timer);
          rej(err);
        },
      });
    });
  }

  prompt({ model, systemPrompt, userPrompt }) {
    const task = this.queue.then(async () => {
      await this.ensureStarted();
      if (model && model !== this.currentModelId) {
        await this.send('session/set_model', { sessionId: this.sessionId, modelId: model }).catch(() => {});
        this.currentModelId = model;
      }
      this.turnText = '';
      const strictSystem = `${systemPrompt}\nIMPORTANT: Never call any tools, never run commands, and never open an external browser. Answer directly in text/JSON only.`;
      try {
        await this.send('session/prompt', {
          sessionId: this.sessionId,
          prompt: [{ type: 'text', text: `${strictSystem}\n\n${userPrompt}` }],
        });
      } catch (err) {
        if (err instanceof Error && /timeout/i.test(err.message)) {
          this.close();
        }
        throw err;
      }
      return this.turnText.trim() || null;
    });
    this.queue = task.catch(() => null);
    return task;
  }

  close() {
    if (this.child && !this.child.killed) {
      this.child.kill();
    }
    this.child = null;
    this.sessionId = null;
    this.availableModels = [];
    this.configOptions = [];
    this.tier = null;
    this.readyPromise = null;
  }
}

export const agyAcp = new AgyAcpClient();
