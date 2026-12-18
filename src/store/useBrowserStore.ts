import { create } from 'zustand';
import type { BrowserStoreState, Tab, ActivePage, SearchEngineOption } from '../types';

const defaultTab: Tab = {
  id: 'tab-1',
  title: 'New Tab',
  url: '',
  isLoading: false,
  canGoBack: false,
  canGoForward: false,
  isAgentActive: false,
};

const applyThemeToDocument = (theme: 'dark' | 'light') => {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute('content', theme);
  }
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', theme === 'light' ? '#f1f3f5' : '#18181b');
  }
};

const getStoredTheme = (): 'dark' | 'light' => {
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('carule-theme');
      if (saved === 'dark' || saved === 'light') {
        applyThemeToDocument(saved);
        return saved;
      }
    } catch {
      // ignore
    }
  }
  applyThemeToDocument('dark');
  return 'dark';
};

const getStoredSearchEngine = (): SearchEngineOption => {
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('carule-search-engine');
      if (saved === 'google' || saved === 'duckduckgo' || saved === 'bing') {
        return saved;
      }
    } catch {
      // ignore
    }
  }
  return 'google';
};

const buildSearchUrl = (query: string, engine: SearchEngineOption): string => {
  const encoded = encodeURIComponent(query);
  if (engine === 'duckduckgo') return `https://duckduckgo.com/?q=${encoded}`;
  if (engine === 'bing') return `https://www.bing.com/search?q=${encoded}`;
  return `https://www.google.com/search?q=${encoded}`;
};

const initialTheme = getStoredTheme();
const initialSearchEngine = getStoredSearchEngine();
const initialActivePage = (() => {
  try {
    const saved = sessionStorage.getItem('carule-return-page') as ActivePage | null;
    if (saved) {
      sessionStorage.removeItem('carule-return-page');
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'single-browser' as ActivePage;
})();

export const useBrowserStore = create<BrowserStoreState>((set, get) => ({
  // Theme
  theme: initialTheme,

  // Active Navigation Page
  activePage: initialActivePage,

  // Initial Tab State
  tabs: [defaultTab],
  activeTabId: defaultTab.id,

  // Omnibar
  isOmnibarOpen: false,
  omnibarQuery: '',

  // Sidebar
  isSidebarCollapsed: false,

  // AI Chat Sidebar Drawer
  isAIChatSidebarOpen: false,

  // Agent & Search Defaults
  selectedModel: 'magic',
  searchEngine: initialSearchEngine,

  // Actions
  setActivePage: (page: ActivePage) => set({ activePage: page }),

  openTab: (url = '', title = 'New Tab') => {
    const newTabId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    let favicon: string | undefined = undefined;
    if (url) {
      try {
        const domain = new URL(url).hostname.replace(/^www\./, '');
        if (domain) {
          favicon = `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
        }
      } catch {
        // ignore
      }
    }
    const newTab: Tab = {
      id: newTabId,
      title,
      url,
      favicon,
      isLoading: false,
      canGoBack: false,
      canGoForward: false,
      isAgentActive: false,
    };
    set((state) => ({
      tabs: [...state.tabs, newTab],
      activeTabId: newTabId,
    }));

    if (typeof window !== 'undefined' && window.electronAPI) {
      if (url) {
        window.electronAPI.navigate(newTabId, url);
      } else {
        window.electronAPI.switchTab(newTabId);
      }
    }
  },

  closeTab: (id) => {
    if (typeof window !== 'undefined' && window.electronAPI) {
      window.electronAPI.closeTab(id);
    }
    set((state) => {
      if (state.tabs.length <= 1) {
        const resetId = `tab-${Date.now()}`;
        if (typeof window !== 'undefined' && window.electronAPI) {
          window.electronAPI.hideWebview();
        }
        return {
          tabs: [{ id: resetId, title: 'New Tab', url: '' }],
          activeTabId: resetId,
        };
      }
      const newTabs = state.tabs.filter((t) => t.id !== id);
      const nextActiveId =
        state.activeTabId === id
          ? newTabs[newTabs.length - 1].id
          : state.activeTabId;

      if (typeof window !== 'undefined' && window.electronAPI && state.activeTabId === id) {
        window.electronAPI.switchTab(nextActiveId);
      }

      return {
        tabs: newTabs,
        activeTabId: nextActiveId,
      };
    });
  },

  setActiveTab: (id) => {
    set({ activeTabId: id });
    if (typeof window !== 'undefined' && window.electronAPI) {
      window.electronAPI.switchTab(id);
    }
  },

  toggleHibernateTab: (id: string) => {
    set((state) => ({
      tabs: state.tabs.map((tab) =>
        tab.id === id
          ? {
              ...tab,
              isHibernated: !tab.isHibernated,
              hibernatedDuration: !tab.isHibernated ? '26hrs 32mins' : undefined,
            }
          : tab
      ),
    }));
  },

  updateTab: (id, updates) => {
    set((state) => ({
      tabs: state.tabs.map((tab) =>
        tab.id === id ? { ...tab, ...updates } : tab
      ),
    }));
  },

  navigateActiveTab: (url) => {
    const { activeTabId, searchEngine } = get();
    const formattedUrl =
      url.startsWith('http://') || url.startsWith('https://')
        ? url
        : url.includes('.') && !url.includes(' ')
        ? `https://${url}`
        : buildSearchUrl(url, searchEngine);

    let domain = '';
    try {
      domain = new URL(formattedUrl).hostname.replace(/^www\./, '');
    } catch {
      domain = '';
    }
    const favicon = domain ? `https://www.google.com/s2/favicons?domain=${domain}&sz=32` : undefined;

    let cleanTitle = url;
    if (domain) {
      if (domain.includes('google')) cleanTitle = 'Google';
      else if (domain.includes('youtube')) cleanTitle = 'YouTube';
      else if (domain.includes('github')) cleanTitle = 'GitHub';
      else if (domain.includes('wikipedia')) cleanTitle = 'Wikipedia';
      else if (domain.includes('reddit')) cleanTitle = 'Reddit';
      else if (domain.includes('britannica')) cleanTitle = 'Britannica';
      else cleanTitle = domain.charAt(0).toUpperCase() + domain.slice(1);
    }

    if (typeof window !== 'undefined' && window.electronAPI) {
      window.electronAPI.navigate(activeTabId, formattedUrl);
    }

    set((state) => ({
      tabs: state.tabs.map((tab) =>
        tab.id === state.activeTabId
          ? {
              ...tab,
              url: formattedUrl,
              title: cleanTitle,
              favicon,
              canGoBack: true,
            }
          : tab
      ),
    }));
  },

  goBack: () => {
    const { tabs, activeTabId, goHome } = get();
    const activeTab = tabs.find((t) => t.id === activeTabId);

    if (typeof window !== 'undefined' && window.electronAPI && activeTab?.canGoBack) {
      window.electronAPI.goBack(activeTabId);
    } else {
      goHome();
    }
  },

  goForward: () => {
    const { tabs, activeTabId } = get();
    const activeTab = tabs.find((t) => t.id === activeTabId);

    if (typeof window !== 'undefined' && window.electronAPI && activeTab?.canGoForward) {
      window.electronAPI.goForward(activeTabId);
    }
  },

  reload: () => {
    const { tabs, activeTabId, updateTab } = get();
    const activeTab = tabs.find((t) => t.id === activeTabId);

    if (typeof window !== 'undefined' && window.electronAPI) {
      window.electronAPI.reload(activeTabId);
    } else if (activeTab?.url) {
      updateTab(activeTabId, { isLoading: true });
      setTimeout(() => updateTab(activeTabId, { isLoading: false }), 600);
    }
  },

  goHome: () => {
    const { activeTabId, updateTab } = get();
    if (typeof window !== 'undefined' && window.electronAPI) {
      window.electronAPI.hideWebview();
    }
    updateTab(activeTabId, {
      url: '',
      title: 'New Tab',
      favicon: undefined,
      canGoBack: false,
      canGoForward: false,
      isLoading: false,
    });
  },

  toggleSidebar: () =>
    set((state) => ({ isSidebarCollapsed: !state.isSidebarCollapsed })),

  setSidebarCollapsed: (collapsed) => set({ isSidebarCollapsed: collapsed }),

  toggleAIChatSidebar: () =>
    set((state) => ({ isAIChatSidebarOpen: !state.isAIChatSidebarOpen })),

  setAIChatSidebarOpen: (open: boolean) =>
    set({ isAIChatSidebarOpen: open }),

  setSelectedModel: (model) => set({ selectedModel: model }),

  setSearchEngine: (searchEngine) => {
    try {
      localStorage.setItem('carule-search-engine', searchEngine);
    } catch {}
    set({ searchEngine });
  },

  toggleTheme: () => {
    const current = get().theme;
    const next = current === 'dark' ? 'light' : 'dark';
    applyThemeToDocument(next);
    try {
      localStorage.setItem('carule-theme', next);
    } catch {}
    set({ theme: next });
  },

  setTheme: (theme: 'dark' | 'light') => {
    applyThemeToDocument(theme);
    try {
      localStorage.setItem('carule-theme', theme);
    } catch {}
    set({ theme });
  },

  toggleOmnibar: (open) =>
    set((state) => ({
      isOmnibarOpen: open !== undefined ? open : !state.isOmnibarOpen,
    })),

  setOmnibarQuery: (query) => set({ omnibarQuery: query }),
}));
