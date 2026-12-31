import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sendJson } from '../middleware/http.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WHISPER_SCRIPT = path.resolve(__dirname, '../scripts/whisper_transcribe.py');

let worker = null;
let workerBuffer = '';
let nextReqId = 1;
const pending = new Map();

function ensureWorker() {
  if (worker && !worker.killed) return worker;

  worker = spawn('python', [WHISPER_SCRIPT, '--serve'], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  workerBuffer = '';

  worker.stdout.on('data', (chunk) => {
    workerBuffer += chunk.toString('utf8');
    const lines = workerBuffer.split(/\r?\n/);
    workerBuffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const msg = JSON.parse(trimmed);
        if (msg.ready) continue;
        const entry = pending.get(msg.id);
        if (!entry) continue;
        pending.delete(msg.id);
        if (msg.error) {
          entry.reject(new Error(msg.error));
        } else {
          entry.resolve(String(msg.text || '').trim());
        }
      } catch {
        // ignore non-JSON diagnostic output
      }
    }
  });

  worker.on('close', () => {
    for (const entry of pending.values()) {
      entry.reject(new Error('Whisper worker exited unexpectedly.'));
    }
    pending.clear();
    worker = null;
  });

  return worker;
}

function readRawBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Audio payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function runWhisper(audioPath) {
  const proc = ensureWorker();
  const id = nextReqId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    proc.stdin.write(`${JSON.stringify({ id, path: audioPath })}\n`, (err) => {
      if (err) {
        pending.delete(id);
        reject(err);
      }
    });
  });
}

/**
 * Local offline Speech-to-Text endpoint powered by a warm persistent faster-whisper worker.
 * Zero API keys, ~250-400ms per chunk after warm-up, temp audio cleaned up immediately.
 */
export async function handleSttRoutes(req, res, url) {
  if (req.method === 'POST' && url.pathname === '/api/stt/transcribe') {
    const buffer = await readRawBody(req);
    if (!buffer.length) {
      sendJson(res, 400, { error: 'Empty audio recording.' });
      return true;
    }

    const contentType = String(req.headers['content-type'] || 'audio/webm');
    const ext = contentType.includes('wav')
      ? '.wav'
      : contentType.includes('ogg')
      ? '.ogg'
      : contentType.includes('mp4')
      ? '.mp4'
      : '.webm';

    const tmpPath = path.join(os.tmpdir(), `caryule-stt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    try {
      await fs.writeFile(tmpPath, buffer);
      const text = await runWhisper(tmpPath);
      sendJson(res, 200, { text });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Whisper transcription failed.',
      });
    } finally {
      await fs.unlink(tmpPath).catch(() => {});
    }
    return true;
  }

  return false;
}
