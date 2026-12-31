import { clipboard, type WebContents } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import vm from 'vm';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SnapshotRef {
  ref: string;
  role: string;
  name: string;
  backendDOMNodeId: number;
}

export interface SnapshotResult {
  url: string;
  title: string;
  refsCount: number;
  treeText: string;
  filePath?: string;
}

export type DiffMode = 'full' | 'summary' | 'none';

export interface ActField {
  ref: string;
  value: string;
}

export interface ActInput {
  kind:
    | 'click'
    | 'dblclick'
    | 'rightClick'
    | 'middleClick'
    | 'longPress'
    | 'clickAt'
    | 'dblclickAt'
    | 'hover'
    | 'drag'
    | 'type'
    | 'select'
    | 'press'
    | 'hotkey'
    | 'paste'
    | 'fill'
    | 'scroll'
    | 'goBack'
    | 'goForward'
    | 'reload'
    | 'upload'
    | 'media';
  ref?: string;
  toRef?: string;
  x?: number;
  y?: number;
  toX?: number;
  toY?: number;
  text?: string;
  key?: string;
  keys?: string[];
  files?: string[];
  holdMs?: number;
  mediaAction?: 'play' | 'pause' | 'mute' | 'unmute' | 'seek';
  seekSeconds?: number;
  direction?: 'up' | 'down' | 'left' | 'right';
  amount?: number;
  fields?: ActField[];
  diff?: DiffMode;
}

export interface ActResult {
  ok: boolean;
  error?: string;
  settledMs: number;
  diffMode: DiffMode;
  diff?: {
    added: string[];
    removed: string[];
    summary: string;
  };
}

export interface ReadResult {
  url: string;
  title: string;
  markdown: string;
  charCount: number;
  filePath?: string;
}

export interface GrepMatch {
  line: number;
  text: string;
}

export interface GrepResult {
  pattern: string;
  totalMatches: number;
  matches: GrepMatch[];
}

export interface RunResult {
  ok: boolean;
  result?: unknown;
  logs: string[];
  error?: string;
  elapsedMs: number;
}

// ---------------------------------------------------------------------------
// Per-tab ref store & output offloading
// ---------------------------------------------------------------------------

const MAX_INLINE_CHARS = 16_000;
const MAX_RUN_MS = 30_000;

const refStore = new Map<number, Map<string, SnapshotRef>>();
const lastSnapshotLines = new Map<number, string[]>();
const dialogWatchedIds = new Set<number>();

function pruneTempSnapshots(dir: string, maxFiles = 30, maxAgeMs = 3600_000): void {
  try {
    const now = Date.now();
    const entries = fs
      .readdirSync(dir)
      .map((name) => {
        const full = path.join(dir, name);
        try {
          const stat = fs.statSync(full);
          return stat.isFile() ? { full, mtimeMs: stat.mtimeMs } : null;
        } catch {
          return null;
        }
      })
      .filter((x): x is { full: string; mtimeMs: number } => Boolean(x))
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    entries.forEach((entry, idx) => {
      if (idx >= maxFiles || now - entry.mtimeMs > maxAgeMs) {
        try {
          fs.unlinkSync(entry.full);
        } catch {
          // ignore concurrent lock
        }
      }
    });
  } catch {
    // ignore temp dir cleanup errors
  }
}

function offloadIfLarge(prefix: string, content: string, ext: string): { text: string; filePath?: string } {
  if (content.length <= MAX_INLINE_CHARS) {
    return { text: content };
  }
  const dir = path.join(os.tmpdir(), 'carule-neo');
  fs.mkdirSync(dir, { recursive: true });
  pruneTempSnapshots(dir);
  const filePath = path.join(dir, `${prefix}-${Date.now()}.${ext}`);
  fs.writeFileSync(filePath, content, 'utf8');
  const head = content.slice(0, 3500);
  const tailBudget = 12000;
  const mainStart = Math.min(
    Math.max(3500, Math.floor(content.length * 0.25)),
    Math.max(3500, content.length - tailBudget)
  );
  const mainSlice = content.slice(mainStart, mainStart + tailBudget);
  const skippedHeader = mainStart - 3500;
  const skippedTail = Math.max(0, content.length - (mainStart + mainSlice.length));
  const preview = `${head}\n\n... [skipped ${skippedHeader} chars of header/nav] ...\n\n${mainSlice}\n\n... [truncated ${skippedTail} trailing chars — full output saved to ${filePath}]`;
  return { text: preview, filePath };
}

// ---------------------------------------------------------------------------
// CDP Debugger lifecycle & JS Dialog Auto-Handler
// ---------------------------------------------------------------------------

async function ensureDebugger(wc: WebContents): Promise<void> {
  if (wc.isDestroyed()) throw new Error('Tab is destroyed');
  if (!wc.debugger.isAttached()) {
    wc.debugger.attach('1.3');
    wc.once('destroyed', () => {
      refStore.delete(wc.id);
      lastSnapshotLines.delete(wc.id);
      dialogWatchedIds.delete(wc.id);
    });
  }
  if (!dialogWatchedIds.has(wc.id)) {
    dialogWatchedIds.add(wc.id);
    await wc.debugger.sendCommand('Page.enable').catch(() => {});
    wc.debugger.on('message', (_ev, method) => {
      if (method === 'Page.javascriptDialogOpening') {
        void wc.debugger.sendCommand('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
      }
    });
  }
}

// ---------------------------------------------------------------------------
// 1. Page-settling readiness (no blind sleep)
// ---------------------------------------------------------------------------

export async function waitForSettle(
  wc: WebContents,
  options: { quietMs?: number; timeoutMs?: number } = {}
): Promise<number> {
  const quietMs = options.quietMs ?? 300;
  const timeoutMs = options.timeoutMs ?? 5000;
  const start = Date.now();

  while (wc.isLoading() && Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 50));
  }

  const remaining = Math.max(200, timeoutMs - (Date.now() - start));

  try {
    await wc.executeJavaScript(`
      new Promise((resolve) => {
        let timer = null;
        const cap = setTimeout(() => { observer.disconnect(); resolve(true); }, ${remaining});
        const reset = () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => { clearTimeout(cap); observer.disconnect(); resolve(true); }, ${quietMs});
        };
        const observer = new MutationObserver(reset);
        if (document.body) {
          observer.observe(document.body, { childList: true, subtree: true, attributes: true });
        }
        reset();
      });
    `);
  } catch {
    // Ignore transient navigation execution errors
  }

  return Date.now() - start;
}

export async function navigateAndSettle(
  wc: WebContents,
  url: string
): Promise<{ url: string; title: string; settledMs: number }> {
  const target = url.startsWith('http://') || url.startsWith('https://') ? url : `https://${url}`;
  const normTarget = target.replace(/\/+$/, '');
  const normCurrent = (wc.getURL() || '').replace(/\/+$/, '');

  if (!(normCurrent === normTarget && wc.isLoading())) {
    try {
      await wc.loadURL(target);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (err?.errno !== -3 && err?.code !== 'ERR_ABORTED' && !msg.includes('ERR_ABORTED')) {
        throw err;
      }
    }
  }

  if (wc.isLoading()) {
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      wc.once('did-finish-load', done);
      wc.once('did-fail-load', done);
      setTimeout(done, 8000);
    });
  }

  const settledMs = await waitForSettle(wc);
  return { url: wc.getURL(), title: wc.getTitle(), settledMs };
}

// ---------------------------------------------------------------------------
// 2. Accessibility-tree snapshot with [ref=eN] handles (top frame + iframes)
// ---------------------------------------------------------------------------

interface AXNode {
  nodeId: string;
  ignored?: boolean;
  role?: { value?: string };
  name?: { value?: string };
  value?: { value?: string };
  backendDOMNodeId?: number;
  childIds?: string[];
}

const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'textbox',
  'searchbox',
  'combobox',
  'checkbox',
  'radio',
  'switch',
  'menuitem',
  'tab',
  'option',
  'slider',
  'spinbutton',
]);

function collectFrameIds(tree: { frame?: { id?: string }; childFrames?: any[] }): string[] {
  const ids: string[] = [];
  if (tree?.frame?.id) ids.push(tree.frame.id);
  for (const child of tree?.childFrames || []) {
    ids.push(...collectFrameIds(child));
  }
  return ids;
}

export async function takeSnapshot(wc: WebContents): Promise<SnapshotResult> {
  await ensureDebugger(wc);

  const refs = new Map<string, SnapshotRef>();
  const lines: string[] = [];
  let refCounter = 1;

  // Gather main frame + child iframe accessibility trees
  let frameIds: Array<string | undefined> = [undefined];
  try {
    const { frameTree } = (await wc.debugger.sendCommand('Page.getFrameTree')) as { frameTree?: any };
    const allIds = collectFrameIds(frameTree);
    if (allIds.length > 0) frameIds = allIds;
  } catch {
    frameIds = [undefined];
  }

  for (let fIdx = 0; fIdx < frameIds.length; fIdx++) {
    const frameId = frameIds[fIdx];
    let nodes: AXNode[] = [];
    try {
      const res = (await wc.debugger.sendCommand(
        'Accessibility.getFullAXTree',
        frameId ? { frameId } : {}
      )) as { nodes: AXNode[] };
      nodes = res.nodes || [];
    } catch {
      continue;
    }

    if (fIdx > 0 && nodes.length > 0) {
      lines.push(`- iframe [frame=${fIdx}]`);
    }

    const nodeById = new Map<string, AXNode>();
    for (const n of nodes) nodeById.set(n.nodeId, n);

    const visit = (nodeId: string, depth: number) => {
      const node = nodeById.get(nodeId);
      if (!node) return;

      const role = String(node.role?.value ?? 'generic');
      const name = String(node.name?.value ?? '').replace(/\s+/g, ' ').trim();
      const val = String(node.value?.value ?? '').replace(/\s+/g, ' ').trim();
      const isInteractive = INTERACTIVE_ROLES.has(role) && typeof node.backendDOMNodeId === 'number';
      const isSemanticText = (role === 'heading' || role === 'StaticText' || role === 'image') && name.length > 0;

      if (!node.ignored && (isInteractive || isSemanticText)) {
        const indent = '  '.repeat(Math.min(depth + (fIdx > 0 ? 1 : 0), 6));
        let refTag = '';
        if (isInteractive && node.backendDOMNodeId) {
          const ref = `e${refCounter++}`;
          refTag = ` [ref=${ref}]`;
          refs.set(ref, {
            ref,
            role,
            name,
            backendDOMNodeId: node.backendDOMNodeId,
          });
        }
        const labelPart = name ? ` "${name.slice(0, 120)}"` : '';
        const valPart = val ? ` value="${val.slice(0, 60)}"` : '';
        lines.push(`${indent}- ${role}${labelPart}${valPart}${refTag}`);
      }

      for (const childId of node.childIds || []) {
        visit(childId, node.ignored ? depth : depth + 1);
      }
    };

    if (nodes.length > 0) {
      visit(nodes[0].nodeId, 0);
    }
  }

  if (
    /docs\.google\.com\/(presentation|document)|figma\.com|canva\.com/i.test(wc.getURL())
  ) {
    try {
      const canvasTargets = (await wc.executeJavaScript(`
        (() => {
          const out = [];
          const seen = new Set();
          const candidates = document.querySelectorAll(
            '.sketchy-text-content-wrapper, .punch-viewer-svgpage g[id], [role="textbox"], [aria-roledescription="slide"] [aria-label]'
          );
          for (const el of candidates) {
            const rect = el.getBoundingClientRect();
            if (rect.width < 12 || rect.height < 8 || rect.bottom < 0 || rect.top > window.innerHeight) continue;
            const raw = (el.getAttribute('aria-label') || el.textContent || '').replace(/\\s+/g, ' ').trim();
            if (!raw || raw.length > 140) continue;
            const x = Math.round(rect.left + rect.width / 2);
            const y = Math.round(rect.top + rect.height / 2);
            const key = x + ':' + y;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({ text: raw.slice(0, 80), x, y });
            if (out.length >= 25) break;
          }
          return out;
        })()
      `)) as Array<{ text: string; x: number; y: number }>;
      if (Array.isArray(canvasTargets) && canvasTargets.length > 0) {
        lines.push('- canvasEditorTargets');
        for (const t of canvasTargets) {
          lines.push(`  - canvasText "${t.text}" [at x=${t.x}, y=${t.y}]`);
        }
      }
    } catch {
      // ignore cross-origin or restricted canvas inspection
    }
  }

  refStore.set(wc.id, refs);
  lastSnapshotLines.set(wc.id, lines);

  const rawTree = lines.join('\n');
  const offloaded = offloadIfLarge(`snapshot-${wc.id}`, rawTree, 'txt');

  return {
    url: wc.getURL(),
    title: wc.getTitle(),
    refsCount: refs.size,
    treeText: offloaded.text,
    filePath: offloaded.filePath,
  };
}

// ---------------------------------------------------------------------------
// 3. Hardware-Level CDP Mouse, Keyboard, Clipboard, File & Media Actions
// ---------------------------------------------------------------------------

async function resolveObjectId(wc: WebContents, backendNodeId: number): Promise<string> {
  const { object } = (await wc.debugger.sendCommand('DOM.resolveNode', { backendNodeId })) as {
    object?: { objectId?: string };
  };
  if (!object?.objectId) {
    throw new Error('Element is no longer in the DOM (stale ref — take a new snapshot).');
  }
  return object.objectId;
}

async function getElementCenter(wc: WebContents, backendNodeId: number): Promise<{ x: number; y: number }> {
  await wc.debugger.sendCommand('DOM.scrollIntoViewIfNeeded', { backendNodeId }).catch(() => {});
  const { model } = (await wc.debugger.sendCommand('DOM.getBoxModel', { backendNodeId })) as {
    model?: { content?: number[] };
  };
  const quad = model?.content;
  if (!quad || quad.length < 8) {
    throw new Error('Element has no visible bounding box (stale or hidden ref).');
  }
  const x = Math.round((quad[0] + quad[2] + quad[4] + quad[6]) / 4);
  const y = Math.round((quad[1] + quad[3] + quad[5] + quad[7]) / 4);
  return { x, y };
}

function getRefTarget(wc: WebContents, ref?: string): SnapshotRef {
  if (!ref) throw new Error('Action requires a ref (e.g. "e1").');
  const target = refStore.get(wc.id)?.get(ref);
  if (!target) throw new Error(`Unknown or stale ref "${ref}". Take a fresh snapshot first.`);
  return target;
}

async function showCaruleCursor(wc: WebContents, x: number, y: number, clicking = false): Promise<void> {
  try {
    await wc.executeJavaScript(`
      (() => {
        let wrap = document.getElementById('__carule_ai_cursor__');
        if (!wrap) {
          wrap = document.createElement('div');
          wrap.id = '__carule_ai_cursor__';
          wrap.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:transform 140ms cubic-bezier(0.22,1,0.36,1),opacity 200ms ease;will-change:transform;';
          wrap.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" style="filter:drop-shadow(0 2px 6px rgba(0,0,0,0.45));display:block;"><path d="M4.5 3.5L19.5 11.2L12.6 13.4L9.8 20.2L4.5 3.5Z" fill="#18181b" stroke="#fafafa" stroke-width="1.6" stroke-linejoin="round"/></svg><div id="__carule_ai_ripple__" style="position:absolute;left:-8px;top:-8px;width:22px;height:22px;border-radius:999px;border:1.5px solid #27272a;background:rgba(24,24,27,0.14);opacity:0;transform:scale(0.5);transition:transform 260ms ease,opacity 260ms ease;"></div>';
          (document.body || document.documentElement).appendChild(wrap);
        }
        wrap.style.opacity = '1';
        wrap.style.transform = 'translate3d(' + ${Math.round(x)} + 'px,' + ${Math.round(y)} + 'px,0)';
        if (${clicking ? 'true' : 'false'}) {
          const r = document.getElementById('__carule_ai_ripple__');
          if (r) {
            r.style.transition = 'none';
            r.style.opacity = '0.95';
            r.style.transform = 'scale(0.55)';
            void r.offsetWidth;
            r.style.transition = 'transform 280ms ease-out, opacity 280ms ease-out';
            r.style.opacity = '0';
            r.style.transform = 'scale(1.65)';
          }
        }
      })()
    `).catch(() => {});
  } catch {
    // ignore if page is navigating
  }
}

async function dispatchRealMouseClick(
  wc: WebContents,
  x: number,
  y: number,
  options: { button?: 'left' | 'right' | 'middle'; clickCount?: number; holdMs?: number } = {}
): Promise<void> {
  const button = options.button ?? 'left';
  const clickCount = options.clickCount ?? 1;
  await showCaruleCursor(wc, x, y, false);
  await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  await new Promise((r) => setTimeout(r, 90));
  await showCaruleCursor(wc, x, y, true);

  for (let i = 1; i <= clickCount; i++) {
    await wc.debugger.sendCommand('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button,
      clickCount: i,
    });
    await new Promise((r) => setTimeout(r, options.holdMs ?? 35));
    await wc.debugger.sendCommand('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button,
      clickCount: i,
    });
  }
}

async function dispatchDrag(
  wc: WebContents,
  from: { x: number; y: number },
  to: { x: number; y: number }
): Promise<void> {
  await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y, button: 'none' });
  await wc.debugger.sendCommand('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: from.x,
    y: from.y,
    button: 'left',
    clickCount: 1,
  });
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    const nx = Math.round(from.x + ((to.x - from.x) * i) / steps);
    const ny = Math.round(from.y + ((to.y - from.y) * i) / steps);
    await wc.debugger.sendCommand('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: nx,
      y: ny,
      button: 'left',
    });
    await new Promise((r) => setTimeout(r, 18));
  }
  await wc.debugger.sendCommand('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: to.x,
    y: to.y,
    button: 'left',
    clickCount: 1,
  });
}

const KEY_CODES: Record<string, { code: string; keyCode: number }> = {
  Enter: { code: 'Enter', keyCode: 13 },
  Tab: { code: 'Tab', keyCode: 9 },
  Escape: { code: 'Escape', keyCode: 27 },
  Backspace: { code: 'Backspace', keyCode: 8 },
  Delete: { code: 'Delete', keyCode: 46 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  PageDown: { code: 'PageDown', keyCode: 34 },
  PageUp: { code: 'PageUp', keyCode: 33 },
  Home: { code: 'Home', keyCode: 36 },
  End: { code: 'End', keyCode: 35 },
};

async function dispatchRealKey(wc: WebContents, key: string, modifiers = 0): Promise<void> {
  const upper = key.length === 1 ? key.toUpperCase() : key;
  const mapped = KEY_CODES[key] || {
    code: key.length === 1 ? `Key${upper}` : key,
    keyCode: upper.charCodeAt(0),
  };

  await wc.debugger.sendCommand('Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    key,
    code: mapped.code,
    modifiers,
    windowsVirtualKeyCode: mapped.keyCode,
    nativeVirtualKeyCode: mapped.keyCode,
  });
  if (key === 'Enter' && modifiers === 0) {
    await wc.debugger.sendCommand('Input.dispatchKeyEvent', {
      type: 'char',
      text: '\r',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
    });
  }
  await wc.debugger.sendCommand('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key,
    code: mapped.code,
    modifiers,
    windowsVirtualKeyCode: mapped.keyCode,
    nativeVirtualKeyCode: mapped.keyCode,
  });
}

async function dispatchHotkey(wc: WebContents, keys: string[]): Promise<void> {
  let modifiers = 0;
  let mainKey = '';
  for (const k of keys) {
    const low = k.toLowerCase();
    if (low === 'alt') modifiers |= 1;
    else if (low === 'ctrl' || low === 'control') modifiers |= 2;
    else if (low === 'meta' || low === 'cmd' || low === 'command') modifiers |= 4;
    else if (low === 'shift') modifiers |= 8;
    else mainKey = k;
  }
  if (!mainKey) throw new Error('hotkey requires a non-modifier key (e.g. ["Control", "a"]).');
  await dispatchRealKey(wc, mainKey, modifiers);
}

async function performSingleRefAction(
  wc: WebContents,
  ref: string,
  action: {
    kind: 'click' | 'dblclick' | 'rightClick' | 'middleClick' | 'longPress' | 'hover' | 'type' | 'select' | 'press';
    text?: string;
    key?: string;
    holdMs?: number;
  }
): Promise<void> {
  const target = getRefTarget(wc, ref);

  if (action.kind === 'hover') {
    const { x, y } = await getElementCenter(wc, target.backendDOMNodeId);
    await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    return;
  }

  if (
    action.kind === 'click' ||
    action.kind === 'dblclick' ||
    action.kind === 'rightClick' ||
    action.kind === 'middleClick' ||
    action.kind === 'longPress'
  ) {
    const { x, y } = await getElementCenter(wc, target.backendDOMNodeId);
    await dispatchRealMouseClick(wc, x, y, {
      button: action.kind === 'rightClick' ? 'right' : action.kind === 'middleClick' ? 'middle' : 'left',
      clickCount: action.kind === 'dblclick' ? 2 : 1,
      holdMs: action.kind === 'longPress' ? action.holdMs ?? 600 : 35,
    });
    return;
  }

  if (action.kind === 'type') {
    const { x, y } = await getElementCenter(wc, target.backendDOMNodeId);
    await dispatchRealMouseClick(wc, x, y);
    const objectId = await resolveObjectId(wc, target.backendDOMNodeId);
    await wc.debugger.sendCommand('Runtime.callFunctionOn', {
      objectId,
      functionDeclaration: `function() { if ('value' in this) this.value = ''; }`,
    });
    const text = action.text ?? '';
    for (const ch of text) {
      await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'char', text: ch });
      await new Promise((r) => setTimeout(r, 18));
    }
    return;
  }

  if (action.kind === 'select') {
    const objectId = await resolveObjectId(wc, target.backendDOMNodeId);
    const value = action.text ?? '';
    await wc.debugger.sendCommand('Runtime.callFunctionOn', {
      objectId,
      arguments: [{ value }],
      functionDeclaration: `function(val) {
        this.scrollIntoView({ block: 'center', inline: 'center' });
        this.focus?.();
        if ('value' in this) this.value = val;
        this.dispatchEvent(new Event('input', { bubbles: true }));
        this.dispatchEvent(new Event('change', { bubbles: true }));
      }`,
    });
    return;
  }

  if (action.kind === 'press') {
    const { x, y } = await getElementCenter(wc, target.backendDOMNodeId).catch(() => ({ x: 0, y: 0 }));
    if (x > 0 && y > 0) await dispatchRealMouseClick(wc, x, y);
    await dispatchRealKey(wc, action.key || 'Enter');
  }
}

function computeLineDiff(before: string[], after: string[]): { added: string[]; removed: string[]; summary: string } {
  const beforeSet = new Set(before);
  const afterSet = new Set(after);
  const added = after.filter((line) => !beforeSet.has(line));
  const removed = before.filter((line) => !afterSet.has(line));
  const summary = `+${added.length} added, -${removed.length} removed`;
  return { added, removed, summary };
}

export async function actOnPage(wc: WebContents, input: ActInput): Promise<ActResult> {
  await ensureDebugger(wc);
  const diffMode: DiffMode = input.diff ?? 'full';
  const beforeLines = lastSnapshotLines.get(wc.id) ?? [];

  try {
    if (input.kind === 'scroll') {
      const amount = input.amount || 650;
      const deltaX = input.direction === 'left' ? -amount : input.direction === 'right' ? amount : 0;
      const deltaY = input.direction === 'up' ? -amount : input.direction === 'down' || !input.direction ? amount : 0;
      await wc.debugger.sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseWheel',
        x: 400,
        y: 350,
        deltaX,
        deltaY,
      });
    } else if (input.kind === 'clickAt') {
      if (typeof input.x !== 'number' || typeof input.y !== 'number') {
        return { ok: false, error: 'clickAt requires numeric x and y coordinates.', settledMs: 0, diffMode };
      }
      await dispatchRealMouseClick(wc, input.x, input.y);
    } else if (input.kind === 'dblclickAt') {
      if (typeof input.x !== 'number' || typeof input.y !== 'number') {
        return { ok: false, error: 'dblclickAt requires numeric x and y coordinates.', settledMs: 0, diffMode };
      }
      await dispatchRealMouseClick(wc, input.x, input.y, { clickCount: 2 });
    } else if (input.kind === 'drag') {
      const from =
        input.ref
          ? await getElementCenter(wc, getRefTarget(wc, input.ref).backendDOMNodeId)
          : { x: input.x ?? 0, y: input.y ?? 0 };
      const to =
        input.toRef
          ? await getElementCenter(wc, getRefTarget(wc, input.toRef).backendDOMNodeId)
          : { x: input.toX ?? from.x, y: input.toY ?? from.y };
      await dispatchDrag(wc, from, to);
    } else if (input.kind === 'hotkey') {
      await dispatchHotkey(wc, input.keys ?? []);
    } else if (input.kind === 'paste') {
      clipboard.writeText(input.text ?? '');
      if (input.ref) {
        const { x, y } = await getElementCenter(wc, getRefTarget(wc, input.ref).backendDOMNodeId);
        await dispatchRealMouseClick(wc, x, y);
      }
      wc.paste();
    } else if (input.kind === 'goBack') {
      if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    } else if (input.kind === 'goForward') {
      if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    } else if (input.kind === 'reload') {
      wc.reload();
    } else if (input.kind === 'upload') {
      const target = getRefTarget(wc, input.ref);
      await wc.debugger.sendCommand('DOM.setFileInputFiles', {
        backendNodeId: target.backendDOMNodeId,
        files: input.files ?? [],
      });
    } else if (input.kind === 'media') {
      const action = input.mediaAction || 'play';
      const seek = input.seekSeconds ?? 0;
      await wc.executeJavaScript(`
        (() => {
          const el = document.querySelector('video, audio');
          if (!el) return false;
          if ('${action}' === 'play') el.play();
          else if ('${action}' === 'pause') el.pause();
          else if ('${action}' === 'mute') el.muted = true;
          else if ('${action}' === 'unmute') el.muted = false;
          else if ('${action}' === 'seek') el.currentTime = ${Number(seek)};
          return true;
        })();
      `);
    } else if (input.kind === 'fill') {
      const fields = input.fields ?? [];
      if (fields.length === 0) {
        return { ok: false, error: 'fill requires a non-empty fields[] array.', settledMs: 0, diffMode };
      }
      for (const field of fields) {
        await performSingleRefAction(wc, field.ref, { kind: 'type', text: field.value });
      }
    } else {
      if (!input.ref) {
        if (input.kind === 'press') {
          await dispatchRealKey(wc, input.key || 'Enter');
        } else {
          return { ok: false, error: `Action "${input.kind}" requires a ref (e.g. "e1").`, settledMs: 0, diffMode };
        }
      } else {
        await performSingleRefAction(wc, input.ref, {
          kind: input.kind,
          text: input.text,
          key: input.key,
          holdMs: input.holdMs,
        });
      }
    }

    const settledMs = await waitForSettle(wc);

    if (diffMode === 'none') {
      return { ok: true, settledMs, diffMode };
    }

    const afterSnap = await takeSnapshot(wc);
    const afterLines = afterSnap.treeText.split('\n');
    const diff = computeLineDiff(beforeLines, afterLines);

    return {
      ok: true,
      settledMs,
      diffMode,
      diff:
        diffMode === 'summary'
          ? { added: [], removed: [], summary: diff.summary }
          : {
              added: diff.added.slice(0, 40),
              removed: diff.removed.slice(0, 40),
              summary: diff.summary,
            },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      settledMs: 0,
      diffMode,
    };
  }
}

// ---------------------------------------------------------------------------
// 4. Context-efficient Markdown read & grep
// ---------------------------------------------------------------------------

export async function readPageMarkdown(wc: WebContents): Promise<ReadResult> {
  const rawMarkdown: string = await wc.executeJavaScript(`
    (() => {
      const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'NAV', 'FOOTER', 'HEADER', 'ASIDE']);
      const root = document.querySelector('main, [role="main"], #search, #centerCol') || document.body;
      const out = [];
      const walk = (el) => {
        if (!el || skip.has(el.tagName)) return;
        const tag = el.tagName;
        if (/^H[1-6]$/.test(tag)) {
          const level = '#'.repeat(Number(tag[1]));
          const txt = el.innerText.trim();
          if (txt) out.push('\\n' + level + ' ' + txt + '\\n');
          return;
        }
        if (tag === 'LI') {
          const txt = el.innerText.trim();
          if (txt) out.push('- ' + txt);
          return;
        }
        if (tag === 'PRE' || tag === 'CODE') {
          const txt = el.innerText.trim();
          if (txt && tag === 'PRE') out.push('\\n\`\`\`\\n' + txt + '\\n\`\`\`\\n');
          return;
        }
        if (tag === 'P' || tag === 'BLOCKQUOTE') {
          const txt = el.innerText.trim();
          if (txt) out.push(txt + '\\n');
          return;
        }
        if (tag === 'SPAN' && el.classList?.contains('a-offscreen')) {
          const txt = (el.textContent || '').trim();
          if (txt) out.push('Price: ' + txt);
          return;
        }
        if (tag === 'A') {
          const txt = el.innerText.trim();
          const href = el.getAttribute('href');
          if (txt && txt.length > 2) {
            if (href && href.length <= 80 && !href.includes('/sspa/click')) {
              out.push('[' + txt + '](' + href + ')');
            } else {
              out.push(txt);
            }
            return;
          }
        }
        for (const child of el.children) walk(child);
      };
      walk(root);
      const result = out.join('\\n').replace(/\\n{3,}/g, '\\n\\n').trim();
      return result || (root?.innerText || document.body?.innerText || '').trim();
    })();
  `);

  const offloaded = offloadIfLarge(`read-${wc.id}`, rawMarkdown, 'md');
  return {
    url: wc.getURL(),
    title: wc.getTitle(),
    markdown: offloaded.text,
    charCount: rawMarkdown.length,
    filePath: offloaded.filePath,
  };
}

export async function grepPage(wc: WebContents, pattern: string): Promise<GrepResult> {
  const fullText: string = await wc.executeJavaScript(`(document.body?.innerText || '').toString()`);
  const lines = fullText.split(/\r?\n/);
  const lower = pattern.toLowerCase();
  const matches: GrepMatch[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.toLowerCase().includes(lower)) {
      matches.push({ line: i + 1, text: line.slice(0, 240) });
    }
  }

  return {
    pattern,
    totalMatches: matches.length,
    matches: matches.slice(0, 50),
  };
}

// ---------------------------------------------------------------------------
// 5. Sandboxed `run` script runner (30s hard cap, no Node/network globals)
// ---------------------------------------------------------------------------

export async function runPageScript(
  wc: WebContents,
  scriptSource: string,
  timeoutMs = MAX_RUN_MS
): Promise<RunResult> {
  const logs: string[] = [];
  const start = Date.now();
  const clampedTimeout = Math.min(Math.max(500, timeoutMs), MAX_RUN_MS);

  const pageApi = {
    snapshot: () => takeSnapshot(wc),
    act: (input: ActInput) => actOnPage(wc, input),
    read: () => readPageMarkdown(wc),
    grep: (pattern: string) => grepPage(wc, pattern),
    navigate: (url: string) => navigateAndSettle(wc, url),
    settle: () => waitForSettle(wc),
    screenshot: async () => (await wc.capturePage()).toDataURL(),
    waitFor: async (textOrSelector: string, waitMs = 5000) => {
      const deadline = Date.now() + Math.min(waitMs, clampedTimeout);
      while (Date.now() < deadline) {
        const found = await wc.executeJavaScript(`
          (() => {
            const q = ${JSON.stringify(textOrSelector)};
            if (document.body?.innerText?.includes(q)) return true;
            try { return Boolean(document.querySelector(q)); } catch { return false; }
          })();
        `);
        if (found) return true;
        await new Promise((r) => setTimeout(r, 120));
      }
      throw new Error(`Timed out waiting for "${textOrSelector}"`);
    },
    evaluateInPage: async (fnBody: string, opts?: { settle?: boolean }) => {
      const res = await wc.executeJavaScript(fnBody);
      if (opts?.settle) await waitForSettle(wc);
      return res;
    },
  };

  const sandbox = {
    page: pageApi,
    console: {
      log: (...args: unknown[]) => logs.push(args.map((a) => String(a)).join(' ')),
      warn: (...args: unknown[]) => logs.push(`[warn] ${args.map((a) => String(a)).join(' ')}`),
      error: (...args: unknown[]) => logs.push(`[error] ${args.map((a) => String(a)).join(' ')}`),
    },
  };

  try {
    const wrapped = `(async () => {\n${scriptSource}\n})()`;
    const context = vm.createContext(sandbox);
    const promise = vm.runInContext(wrapped, context, { timeout: 2000 }) as Promise<unknown>;

    const result = await Promise.race([
      promise,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`Run script hit ${clampedTimeout}ms wall-clock cap`)), clampedTimeout)
      ),
    ]);

    return { ok: true, result, logs, elapsedMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      logs,
      error: err instanceof Error ? err.message : String(err),
      elapsedMs: Date.now() - start,
    };
  }
}

// ---------------------------------------------------------------------------
// 6. Human-takeover detection on worker tabs
// ---------------------------------------------------------------------------

const watchedTakeoverIds = new Set<number>();

export function attachTakeoverWatcher(wc: WebContents, onTakeover: () => void): void {
  if (watchedTakeoverIds.has(wc.id)) return;
  watchedTakeoverIds.add(wc.id);

  wc.on('before-input-event', (_event, input) => {
    if (input.type === 'mouseDown' || input.type === 'keyDown') {
      onTakeover();
    }
  });

  wc.once('destroyed', () => {
    watchedTakeoverIds.delete(wc.id);
  });
}
