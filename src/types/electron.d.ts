export interface ViewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NavigationState {
  tabId: string;
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  isLoading: boolean;
  favicon?: string;
}

export interface WorkerFrameUpdate {
  subTaskId: string;
  frameDataUrl: string;
  favicon?: string;
  url?: string;
  title?: string;
}

export interface ElectronAPI {
  navigate: (tabId: string, url: string) => void;
  switchTab: (tabId: string) => void;
  closeTab: (tabId: string) => void;
  updateBounds: (bounds: ViewBounds) => void;
  hideWebview: () => void;
  showWebview: (tabId?: string) => void;
  goBack: (tabId?: string) => void;
  goForward: (tabId?: string) => void;
  reload: (tabId?: string) => void;
  onNavigationState: (callback: (state: NavigationState) => void) => () => void;
  onOpenNewTab?: (callback: (url: string) => void) => () => void;
  startWorkerCapture?: (payload: { subTaskId: string; url: string; spaceId?: string }) => void;
  stopWorkerCapture?: (subTaskId: string) => void;
  onWorkerFrame?: (callback: (payload: WorkerFrameUpdate) => void) => () => void;
  onHumanTakeover?: (callback: (payload: { subTaskId: string }) => void) => () => void;
  neo?: {
    snapshot: (tabId?: string) => Promise<{
      url: string;
      title: string;
      refsCount: number;
      treeText: string;
      filePath?: string;
    }>;
    act: (
      action: {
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
        fields?: Array<{ ref: string; value: string }>;
        diff?: 'full' | 'summary' | 'none';
      },
      tabId?: string
    ) => Promise<{
      ok: boolean;
      error?: string;
      settledMs: number;
      diffMode: 'full' | 'summary' | 'none';
      diff?: { added: string[]; removed: string[]; summary: string };
    }>;
    read: (tabId?: string) => Promise<{
      url: string;
      title: string;
      markdown: string;
      charCount: number;
      filePath?: string;
    }>;
    grep: (
      pattern: string,
      tabId?: string
    ) => Promise<{
      pattern: string;
      totalMatches: number;
      matches: Array<{ line: number; text: string }>;
    }>;
    navigate: (
      url: string,
      tabId?: string
    ) => Promise<{ url: string; title: string; settledMs: number }>;
    run: (
      script: string,
      tabId?: string,
      timeoutMs?: number
    ) => Promise<{
      ok: boolean;
      result?: unknown;
      logs: string[];
      error?: string;
      elapsedMs: number;
    }>;
  };
  vault?: {
    save: (payload: {
      id: string;
      domain: string;
      username: string;
      password: string;
      spaceId: string;
      permission: string;
    }) => Promise<{ ok: boolean; id: string; encrypted: boolean }>;
    list: () => Promise<
      Array<{
        id: string;
        domain: string;
        username: string;
        spaceId: string;
        permission: string;
        encrypted: boolean;
        updatedAt: string;
      }>
    >;
    remove: (id: string) => Promise<{ ok: boolean }>;
    autofill: (
      id: string,
      tabId?: string
    ) => Promise<{ ok: boolean; filledUsername: boolean; filledPassword: boolean; error?: string }>;
  };
  minimizeWindow?: () => void;
  maximizeWindow?: () => void;
  closeWindow?: () => void;
  isMaximized?: () => Promise<boolean>;
  onMaximizeChange?: (callback: (isMax: boolean) => void) => () => void;
  onTopBarVisibility?: (callback: (visible: boolean) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
