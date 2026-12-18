import { app, safeStorage, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export interface VaultSaveInput {
  id: string;
  domain: string;
  username: string;
  password: string;
  spaceId: string;
  permission: string;
}

interface StoredVaultRecord {
  id: string;
  domain: string;
  username: string;
  spaceId: string;
  permission: string;
  cipherBase64: string;
  encrypted: boolean;
  updatedAt: string;
}

function getVaultFilePath(): string {
  return path.join(app.getPath('userData'), 'carule-vault.json');
}

function readRecords(): StoredVaultRecord[] {
  const filePath = getVaultFilePath();
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRecords(records: StoredVaultRecord[]): void {
  const filePath = getVaultFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(records, null, 2), 'utf8');
}

export function saveVaultSecret(input: VaultSaveInput): { ok: boolean; id: string; encrypted: boolean } {
  const canEncrypt = safeStorage.isEncryptionAvailable();
  const cipherBase64 = canEncrypt
    ? safeStorage.encryptString(input.password).toString('base64')
    : Buffer.from(input.password, 'utf8').toString('base64');

  const records = readRecords().filter((r) => r.id !== input.id);
  records.unshift({
    id: input.id,
    domain: input.domain,
    username: input.username,
    spaceId: input.spaceId,
    permission: input.permission,
    cipherBase64,
    encrypted: canEncrypt,
    updatedAt: new Date().toISOString(),
  });
  writeRecords(records);
  return { ok: true, id: input.id, encrypted: canEncrypt };
}

export function listVaultMetadata() {
  return readRecords().map(({ id, domain, username, spaceId, permission, encrypted, updatedAt }) => ({
    id,
    domain,
    username,
    spaceId,
    permission,
    encrypted,
    updatedAt,
  }));
}

export function removeVaultSecret(id: string): { ok: boolean } {
  const next = readRecords().filter((r) => r.id !== id);
  writeRecords(next);
  return { ok: true };
}

/**
 * Decrypts the stored credential inside Electron's main process ONLY and injects it
 * straight into the active page's username/password inputs without exposing it to the LLM or renderer.
 */
export async function autofillVaultCredential(
  wc: WebContents,
  id: string
): Promise<{ ok: boolean; filledUsername: boolean; filledPassword: boolean; error?: string }> {
  const record = readRecords().find((r) => r.id === id);
  if (!record) {
    return { ok: false, filledUsername: false, filledPassword: false, error: 'Credential not found in local vault.' };
  }

  let currentHost = '';
  try {
    currentHost = new URL(wc.getURL()).hostname.toLowerCase();
  } catch {
    currentHost = '';
  }
  const targetDomain = record.domain.toLowerCase().replace(/^www\./, '');
  if (!currentHost || (!currentHost.endsWith(targetDomain) && !targetDomain.endsWith(currentHost))) {
    return {
      ok: false,
      filledUsername: false,
      filledPassword: false,
      error: `Domain mismatch: active tab (${currentHost || 'blank'}) does not match ${record.domain}`,
    };
  }

  const secret = record.encrypted
    ? safeStorage.decryptString(Buffer.from(record.cipherBase64, 'base64'))
    : Buffer.from(record.cipherBase64, 'base64').toString('utf8');

  const result = (await wc.executeJavaScript(`
    (() => {
      const setVal = (el, val) => {
        if (!el) return false;
        const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
        proto?.set?.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      };
      const userEl = document.querySelector('input[type="email"], input[name*="user" i], input[name*="email" i], input[autocomplete="username"]');
      const passEl = document.querySelector('input[type="password"]');
      const filledUsername = setVal(userEl, ${JSON.stringify(record.username)});
      const filledPassword = setVal(passEl, ${JSON.stringify(secret)});
      return { filledUsername, filledPassword };
    })();
  `)) as { filledUsername: boolean; filledPassword: boolean };

  return { ok: result.filledUsername || result.filledPassword, ...result };
}
