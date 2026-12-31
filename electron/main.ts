import electron from 'electron';
import type { BrowserWindow as BrowserWindowType, BrowserView as BrowserViewType } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  actOnPage,
  attachTakeoverWatcher,
  grepPage,
  navigateAndSettle,
  readPageMarkdown,
  runPageScript,
  takeSnapshot,
  type ActInput,
} from './neoPrimitives';
import {
  autofillVaultCredential,
  listVaultMetadata,
  removeVaultSecret,
  saveVaultSecret,
  type VaultSaveInput,
} from './vault';

const app = typeof electron === 'object' ? electron.app : undefined;
const BrowserWindow = typeof electron === 'object' ? electron.BrowserWindow : undefined;
const BrowserView = typeof electron === 'object' ? electron.BrowserView : undefined;
const ipcMain = typeof electron === 'object' ? electron.ipcMain : undefined;
const screen = typeof electron === 'object' ? electron.screen : undefined;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

process.env.DIST = path.join(__dirname, '../dist');
process.env.VITE_PUBLIC = app?.isPackaged
  ? process.env.DIST
  : path.join(process.env.DIST, '../public');

interface WorkerCaptureEntry {
  tabId: string;
  timer: ReturnType<typeof setInterval>;
  lastSentAt: number;
  latestFavicon?: string;
}

let mainWindow: BrowserWindowType | null = null;
let captureHostWindow: BrowserWindowType | null = null;
let embeddedServer: ChildProcess | null = null;

async function ensureEmbeddedServer() {
  try {
    const res = await fetch('http://127.0.0.1:8000/health');
    if (res.ok) return; // Already running
  } catch {
    // Not running yet — start it automatically
  }
  const serverEntry = path.join(__dirname, '../server/index.mjs');
  embeddedServer = spawn(process.execPath, [serverEntry], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PORT: '8000' },
    stdio: 'ignore',
  });
  embeddedServer.on('exit', () => {
    embeddedServer = null;
  });

  // Wait briefly for Port 8000 to bind before opening the renderer window so initial UI fetches succeed
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 75));
    try {
      const res = await fetch('http://127.0.0.1:8000/health');
      if (res.ok) return;
    } catch {
      // still starting
    }
  }
}
const tabViews = new Map<string, BrowserViewType>();
const tabTargetUrls = new Map<string, string>();
const workerCaptures = new Map<string, WorkerCaptureEntry>();
let activeTabId: string | null = null;
let currentBounds = { x: 62, y: 78, width: 1200, height: 750 };
let isWebviewVisible = false;

function getCaptureHostWindow(): BrowserWindowType | null {
  if (!BrowserWindow) return null;
  if (captureHostWindow && !captureHostWindow.isDestroyed()) {
    return captureHostWindow;
  }
  captureHostWindow = new BrowserWindow({
    show: false,
    width: 1024,
    height: 640,
    webPreferences: {
      offscreen: true,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  captureHostWindow.setMaxListeners(30);
  return captureHostWindow;
}

function resolveWorkerCaptureUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('carule://')) {
    try {
      const parsed = new URL(trimmed.replace('carule://', 'https://carule.local/'));
      const q = parsed.searchParams.get('q') || '';
      if (!q) return null;
      if (q.toLowerCase().includes('wikipedia') || trimmed.toLowerCase().includes('wikipedia')) {
        return `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}`;
      }
      return `https://duckduckgo.com/?q=${encodeURIComponent(q)}`;
    } catch {
      return null;
    }
  }
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (parsed.hostname.endsWith('.local')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function stopWorkerCapture(subTaskId: string) {
  const entry = workerCaptures.get(subTaskId);
  if (!entry) return;
  clearInterval(entry.timer);
  workerCaptures.delete(subTaskId);
}

function resolveSpacePartition(spaceId?: string): string {
  if (!spaceId || spaceId === 'space-default' || spaceId === 'default') {
    return 'persist:carule-default';
  }
  return `persist:carule-space-${spaceId}`;
}

function createTabView(tabId: string, partition?: string): BrowserViewType {
  if (!BrowserView) throw new Error('BrowserView is not supported');
  const resolvedPartition = partition || resolveSpacePartition('space-default');
  const view = new BrowserView({
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      partition: resolvedPartition,
    },
  });

  // Remove Electron/app tokens so Google Sign-In and SaaS SSO accept BrowserView sessions
  const cleanUa = view.webContents
    .getUserAgent()
    .replace(/\s*Electron\/[\d.]+/i, '')
    .replace(/\s*agentic-browser-ui\/[\d.]+/i, '');
  view.webContents.setUserAgent(cleanUa);

  const sendNavState = () => {
    if (!mainWindow) return;
    const wc = view.webContents;
    mainWindow.webContents.send('browser:nav-state-changed', {
      tabId,
      url: wc.getURL(),
      title: wc.getTitle(),
      canGoBack: wc.navigationHistory.canGoBack(),
      canGoForward: wc.navigationHistory.canGoForward(),
      isLoading: wc.isLoading(),
    });
  };

  view.webContents.on('did-navigate', sendNavState);
  view.webContents.on('did-navigate-in-page', sendNavState);
  view.webContents.on('did-start-loading', sendNavState);
  view.webContents.on('did-stop-loading', sendNavState);
  view.webContents.on('page-title-updated', sendNavState);

  // Send real favicon whenever page updates its favicon
  view.webContents.on('page-favicon-updated', (_event, favicons) => {
    if (favicons && favicons.length > 0 && mainWindow) {
      const wc = view.webContents;
      mainWindow.webContents.send('browser:nav-state-changed', {
        tabId,
        url: wc.getURL(),
        title: wc.getTitle(),
        canGoBack: wc.navigationHistory.canGoBack(),
        canGoForward: wc.navigationHistory.canGoForward(),
        isLoading: wc.isLoading(),
        favicon: favicons[0],
      });
    }
  });

  // Handle target="_blank" and window.open links by requesting React to open a new tab
  view.webContents.setWindowOpenHandler(({ url }) => {
    if (mainWindow) {
      mainWindow.webContents.send('browser:open-new-tab', url);
    }
    return { action: 'deny' };
  });

  tabViews.set(tabId, view);
  return view;
}

function getOrCreateTabView(tabId: string, partition?: string): BrowserViewType {
  let view = tabViews.get(tabId);
  if (!view) {
    view = createTabView(tabId, partition);
  }
  return view;
}

function attachActiveTabView(tabId: string) {
  if (!mainWindow) return;

  activeTabId = tabId;
  const view = tabViews.get(tabId);

  if (view) {
    if (captureHostWindow && !captureHostWindow.isDestroyed()) {
      try {
        captureHostWindow.removeBrowserView(view);
      } catch {
        // ignore if not attached to captureHostWindow
      }
    }
    mainWindow.setBrowserView(view);
    view.setBounds(currentBounds);
    isWebviewVisible = true;
  } else {
    mainWindow.setBrowserView(null);
    isWebviewVisible = false;
  }
}

function createWindow() {
  if (!BrowserWindow || !BrowserView) return;

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#18181b',
    title: 'Caryule',
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximize-change', true);
  });

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximize-change', false);
  });

  // Remove default File, Edit, View, Window native menu bar to eliminate wasted vertical space
  mainWindow.removeMenu();

  // Track OS cursor vs window top ceiling so -webkit-app-region: drag never causes false mouseleave closes
  let isTopBarOpen = false;
  let triggerEnteredAt: number | null = null;
  let leftTopBarAt: number | null = null;

  const setTopBarVisibility = (visible: boolean) => {
    if (visible === isTopBarOpen) return;
    isTopBarOpen = visible;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:top-bar-visibility', visible);
    }
  };

  const topHoverTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!screen || mainWindow.isMinimized() || !mainWindow.isVisible()) {
      triggerEnteredAt = null;
      leftTopBarAt = null;
      setTopBarVisibility(false);
      return;
    }

    const cursor = screen.getCursorScreenPoint();
    const bounds = mainWindow.getContentBounds();
    const insideX = cursor.x >= bounds.x && cursor.x <= bounds.x + bounds.width;
    const insideOpenX = cursor.x >= bounds.x - 4 && cursor.x <= bounds.x + bounds.width + 4;
    const relY = cursor.y - bounds.y;
    const now = Date.now();

    if (!isTopBarOpen) {
      leftTopBarAt = null;
      const inTriggerZone = insideX && relY >= -8 && relY <= 12;
      if (inTriggerZone) {
        if (triggerEnteredAt === null) {
          triggerEnteredAt = now;
        } else if (now - triggerEnteredAt >= 75) {
          triggerEnteredAt = null;
          setTopBarVisibility(true);
        }
      } else {
        triggerEnteredAt = null;
      }
    } else {
      triggerEnteredAt = null;
      const inKeepOpenZone = insideOpenX && relY >= -12 && relY <= 46;
      if (inKeepOpenZone) {
        leftTopBarAt = null;
      } else {
        if (leftTopBarAt === null) {
          leftTopBarAt = now;
        } else if (now - leftTopBarAt >= 320) {
          leftTopBarAt = null;
          setTopBarVisibility(false);
        }
      }
    }
  }, 60);

  mainWindow.setMaxListeners(30);

  // Load the React Vite frontend
  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else if (process.env.DIST) {
    mainWindow.loadFile(path.join(process.env.DIST, 'index.html'));
  }

  mainWindow.on('closed', () => {
    clearInterval(topHoverTimer);
    mainWindow = null;
    for (const view of tabViews.values()) {
      try {
        (view.webContents as any).close?.();
      } catch {
        // ignore
      }
    }
    tabViews.clear();
    for (const id of Array.from(workerCaptures.keys())) {
      stopWorkerCapture(id);
    }
    if (captureHostWindow && !captureHostWindow.isDestroyed()) {
      captureHostWindow.close();
      captureHostWindow = null;
    }
  });
}

// IPC Handlers
if (app && ipcMain && BrowserWindow && BrowserView) {
  ipcMain.on('browser:navigate', (_event, payload: any, fallbackUrl?: string) => {
    let tabId = typeof payload === 'object' && payload?.tabId ? payload.tabId : typeof payload === 'string' && fallbackUrl ? payload : activeTabId || 'tab-default';
    let rawUrl = typeof payload === 'object' && payload?.url ? payload.url : typeof fallbackUrl === 'string' ? fallbackUrl : typeof payload === 'string' ? payload : '';

    if (!rawUrl || !rawUrl.trim()) return;

    let url = rawUrl.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      if (url.includes('.') && !url.includes(' ')) {
        url = `https://${url}`;
      } else {
        url = `https://www.google.com/search?q=${encodeURIComponent(url)}`;
      }
    }

    const existingView = tabViews.get(tabId);
    const view = getOrCreateTabView(tabId, resolveSpacePartition('space-default'));
    attachActiveTabView(tabId);
    const alreadyStarted = Boolean(
      existingView && (tabTargetUrls.has(tabId) || view.webContents.getURL() || view.webContents.isLoading())
    );
    if (tabId.startsWith('watch-') && alreadyStarted) {
      const wc = view.webContents;
      mainWindow?.webContents.send('browser:nav-state-changed', {
        tabId,
        url: wc.getURL() || tabTargetUrls.get(tabId) || url,
        title: wc.getTitle(),
        canGoBack: wc.navigationHistory.canGoBack(),
        canGoForward: wc.navigationHistory.canGoForward(),
        isLoading: wc.isLoading(),
      });
    } else {
      tabTargetUrls.set(tabId, url);
      view.webContents.loadURL(url);
    }
  });

  ipcMain.on('browser:switch-tab', (_event, tabId: string) => {
    if (!mainWindow) return;
    activeTabId = tabId;
    const view = tabViews.get(tabId);
    if (view) {
      mainWindow.setBrowserView(view);
      view.setBounds(currentBounds);
      isWebviewVisible = true;
    } else {
      mainWindow.setBrowserView(null);
      isWebviewVisible = false;
    }
  });

  ipcMain.on('browser:close-tab', (_event, tabId: string) => {
    const view = tabViews.get(tabId);
    if (view) {
      if (activeTabId === tabId && mainWindow) {
        mainWindow.setBrowserView(null);
        isWebviewVisible = false;
      }
      try {
        (view.webContents as any).close?.();
      } catch {
        // ignore
      }
      tabViews.delete(tabId);
      tabTargetUrls.delete(tabId);
    }
  });

  ipcMain.on('browser:update-bounds', (_event, bounds) => {
    currentBounds = bounds;
    if (activeTabId && mainWindow && isWebviewVisible) {
      const view = tabViews.get(activeTabId);
      if (view) {
        view.setBounds(bounds);
      }
    }
  });

  let isHidingWebview = false;
  ipcMain.on('browser:hide-webview', async () => {
    if (!mainWindow || isHidingWebview) return;
    isHidingWebview = true;
    try {
      const prevTabId = activeTabId;
      const wasVisible = isWebviewVisible;
      const view = prevTabId ? tabViews.get(prevTabId) : undefined;

      if (wasVisible && view && prevTabId?.startsWith('watch-')) {
        const subTaskId = prevTabId.replace(/^watch-/, '');
        try {
          const shot = await view.webContents.capturePage();
          if (!shot.isEmpty() && mainWindow && !mainWindow.isDestroyed()) {
            const resized = shot.resize({ width: 520, quality: 'good' });
            const jpegBuf = resized.toJPEG(76);
            mainWindow.webContents.send('worker:frame-update', {
              subTaskId,
              frameDataUrl: `data:image/jpeg;base64,${jpegBuf.toString('base64')}`,
              favicon: workerCaptures.get(subTaskId)?.latestFavicon,
              url: view.webContents.getURL(),
              title: view.webContents.getTitle(),
            });
          }
        } catch {
          // ignore transient snapshot error
        }
      }

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setBrowserView(null);
      }
      isWebviewVisible = false;

      if (view && prevTabId?.startsWith('watch-')) {
        const subTaskId = prevTabId.replace(/^watch-/, '');
        if (workerCaptures.has(subTaskId)) {
          const host = getCaptureHostWindow();
          if (host) {
            host.addBrowserView(view);
            view.setBounds({ x: 0, y: 0, width: 1024, height: 640 });
          }
        }
      }
    } finally {
      isHidingWebview = false;
    }
  });

  ipcMain.on('browser:show-webview', (_event, tabId?: string) => {
    const targetId = tabId || activeTabId;
    if (targetId && mainWindow) {
      attachActiveTabView(targetId);
    }
  });

  // Window Controls IPC
  ipcMain.on('window:minimize', (event) => {
    const win = BrowserWindow?.fromWebContents(event.sender) || mainWindow || BrowserWindow?.getFocusedWindow();
    if (win) {
      win.minimize();
    }
  });

  ipcMain.on('window:maximize', (event) => {
    const win = BrowserWindow?.fromWebContents(event.sender) || mainWindow || BrowserWindow?.getFocusedWindow();
    if (!win) return;
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
  });

  ipcMain.on('window:close', (event) => {
    const win = BrowserWindow?.fromWebContents(event.sender) || mainWindow || BrowserWindow?.getFocusedWindow();
    if (win) {
      win.close();
    }
  });

  ipcMain.handle('window:is-maximized', (event) => {
    const win = BrowserWindow?.fromWebContents(event.sender) || mainWindow || BrowserWindow?.getFocusedWindow();
    return win?.isMaximized() ?? false;
  });

  ipcMain.on('browser:go-back', (_event, tabId?: string) => {
    const targetId = tabId || activeTabId;
    if (targetId) {
      const view = tabViews.get(targetId);
      if (view?.webContents.navigationHistory.canGoBack()) {
        view.webContents.navigationHistory.goBack();
      }
    }
  });

  ipcMain.on('browser:go-forward', (_event, tabId?: string) => {
    const targetId = tabId || activeTabId;
    if (targetId) {
      const view = tabViews.get(targetId);
      if (view?.webContents.navigationHistory.canGoForward()) {
        view.webContents.navigationHistory.goForward();
      }
    }
  });

  ipcMain.on('browser:reload', (_event, tabId?: string) => {
    const targetId = tabId || activeTabId;
    if (targetId) {
      const view = tabViews.get(targetId);
      view?.webContents.reload();
    }
  });

  // Shared BrowserView Worker Screenshot Stream IPC (preview & Watch use the exact same BrowserView)
  ipcMain.on(
    'worker:start-capture',
    (_event, payload: { subTaskId: string; url: string; spaceId?: string }) => {
      if (!payload?.subTaskId || !BrowserWindow || !BrowserView) return;
      const resolvedUrl = resolveWorkerCaptureUrl(payload.url);
      if (!resolvedUrl) return;

      stopWorkerCapture(payload.subTaskId);

      const watchTabId = `watch-${payload.subTaskId}`;
      const partition = resolveSpacePartition(payload.spaceId);
      const view = getOrCreateTabView(watchTabId, partition);
      const host = getCaptureHostWindow();

      if (host && (!isWebviewVisible || activeTabId !== watchTabId)) {
        try {
          host.addBrowserView(view);
          view.setBounds({ x: 0, y: 0, width: 1024, height: 640 });
        } catch {
          // ignore if already attached
        }
      }

      const captureAndSend = async (force = false) => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        const entryRef = workerCaptures.get(payload.subTaskId);
        if (!entryRef) return;
        const now = Date.now();
        if (!force && now - entryRef.lastSentAt < 480) return;
        entryRef.lastSentAt = now;
        try {
          const shot = await view.webContents.capturePage();
          if (shot.isEmpty()) return;
          const resized = shot.resize({ width: 520, quality: 'good' });
          const jpegBuf = resized.toJPEG(74);
          mainWindow.webContents.send('worker:frame-update', {
            subTaskId: payload.subTaskId,
            frameDataUrl: `data:image/jpeg;base64,${jpegBuf.toString('base64')}`,
            favicon: entryRef.latestFavicon,
            url: view.webContents.getURL(),
            title: view.webContents.getTitle(),
          });
        } catch {
          // ignore transient capture failures
        }
      };

      const timer = setInterval(() => {
        if (!isWebviewVisible || activeTabId !== watchTabId) {
          void captureAndSend(false);
        }
      }, 650);

      const entry: WorkerCaptureEntry = {
        tabId: watchTabId,
        timer,
        lastSentAt: 0,
      };
      workerCaptures.set(payload.subTaskId, entry);

      view.webContents.on('page-favicon-updated', (_ev, favicons) => {
        if (favicons && favicons.length > 0) {
          entry.latestFavicon = favicons[0];
        }
      });

      view.webContents.on('did-finish-load', () => {
        void captureAndSend(true);
      });

      attachTakeoverWatcher(view.webContents, () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('worker:human-takeover', { subTaskId: payload.subTaskId });
        }
      });

      if (!tabTargetUrls.has(watchTabId) && !view.webContents.getURL()) {
        tabTargetUrls.set(watchTabId, resolvedUrl);
        view.webContents.loadURL(resolvedUrl).catch(() => {
          // ignore aborted or blocked loads cleanly
        });
      } else {
        void captureAndSend(true);
      }
    }
  );

  ipcMain.on('worker:stop-capture', (_event, subTaskId: string) => {
    if (subTaskId) {
      stopWorkerCapture(subTaskId);
    }
  });

  // Neo-inspired Browser Primitives (snapshot, act, read, grep, navigate+settle, run)
  const getTargetWebContents = (tabId?: string) => {
    const id = tabId || activeTabId;
    if (!id) throw new Error('No active tab selected.');
    let view = tabViews.get(id);
    if ((!view || view.webContents.isDestroyed()) && id.startsWith('watch-')) {
      view = getOrCreateTabView(id, resolveSpacePartition('space-default'));
    }
    if (!view || view.webContents.isDestroyed()) {
      throw new Error(`Tab "${id}" is not open.`);
    }
    return view.webContents;
  };

  ipcMain.handle('neo:snapshot', (_event, tabId?: string) => {
    return takeSnapshot(getTargetWebContents(tabId));
  });

  ipcMain.handle('neo:act', (_event, payload: { tabId?: string; action: ActInput }) => {
    return actOnPage(getTargetWebContents(payload?.tabId), payload.action);
  });

  ipcMain.handle('neo:read', (_event, tabId?: string) => {
    return readPageMarkdown(getTargetWebContents(tabId));
  });

  ipcMain.handle('neo:grep', (_event, payload: { tabId?: string; pattern: string }) => {
    return grepPage(getTargetWebContents(payload?.tabId), payload.pattern);
  });

  ipcMain.handle('neo:navigate', (_event, payload: { tabId?: string; url: string }) => {
    return navigateAndSettle(getTargetWebContents(payload?.tabId), payload.url);
  });

  ipcMain.handle('neo:run', (_event, payload: { tabId?: string; script: string; timeoutMs?: number }) => {
    return runPageScript(getTargetWebContents(payload?.tabId), payload.script, payload.timeoutMs);
  });

  // Zero-exposure OS-encrypted Credential Vault (safeStorage)
  ipcMain.handle('vault:save', (_event, payload: VaultSaveInput) => saveVaultSecret(payload));
  ipcMain.handle('vault:list', () => listVaultMetadata());
  ipcMain.handle('vault:remove', (_event, id: string) => removeVaultSecret(id));
  ipcMain.handle('vault:autofill', (_event, payload: { tabId?: string; id: string }) => {
    return autofillVaultCredential(getTargetWebContents(payload?.tabId), payload.id);
  });

  app.whenReady().then(async () => {
    await ensureEmbeddedServer();
    createWindow();
  });

  app.on('before-quit', () => {
    if (embeddedServer && !embeddedServer.killed) {
      embeddedServer.kill();
      embeddedServer = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
}
