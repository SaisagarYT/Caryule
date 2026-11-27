import React, { useState } from 'react';
import { Columns2, RotateCw, ExternalLink, Globe, ArrowRight } from 'lucide-react';
import { useBrowserStore } from '../../store/useBrowserStore';
import { isSearchQueryUrl } from '../../services/searchEngine';
import { SearchResultsView } from '../browser/SearchResultsView';
import './MultiBrowserPage.css';

type SplitLayoutMode = 'equal' | 'focus-left' | 'focus-right';

interface SplitPane {
  id: string;
  url: string;
  draftUrl: string;
  title: string;
  refreshKey: number;
}

const BLOCKED_EMBED_HOSTS = ['github.com', 'google.com', 'x.com', 'twitter.com', 'reddit.com', 'chatgpt.com'];

const isLikelyEmbedBlocked = (url: string): boolean => {
  if (!url || isSearchQueryUrl(url)) return false;
  try {
    const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    return BLOCKED_EMBED_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
  } catch {
    return false;
  }
};

export const MultiBrowserPage: React.FC = () => {
  const { openTab, setActivePage } = useBrowserStore();
  const [layoutMode, setLayoutMode] = useState<SplitLayoutMode>('equal');
  const [activePaneId, setActivePaneId] = useState('pane-1');

  const [panes, setPanes] = useState<SplitPane[]>([
    {
      id: 'pane-1',
      url: 'https://www.google.com/search?q=react+19+features+and+release+date',
      draftUrl: 'react 19 features and release date',
      title: 'React 19 Research',
      refreshKey: 0,
    },
    {
      id: 'pane-2',
      url: 'https://www.google.com/search?q=quantum+computing+explained+simply',
      draftUrl: 'quantum computing explained simply',
      title: 'Quantum Computing',
      refreshKey: 0,
    },
  ]);

  const formatInputToUrl = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
    if (trimmed.includes('.') && !trimmed.includes(' ')) return `https://${trimmed}`;
    return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
  };

  const handlePaneSubmit = (paneId: string, e: React.FormEvent) => {
    e.preventDefault();
    setPanes((prev) =>
      prev.map((pane) => {
        if (pane.id !== paneId) return pane;
        const formatted = formatInputToUrl(pane.draftUrl);
        if (!formatted) return pane;
        return {
          ...pane,
          url: formatted,
          title: pane.draftUrl.trim(),
          refreshKey: pane.refreshKey + 1,
        };
      })
    );
  };

  const handlePaneDraftChange = (paneId: string, val: string) => {
    setPanes((prev) =>
      prev.map((pane) => (pane.id === paneId ? { ...pane, draftUrl: val } : pane))
    );
  };

  const handlePaneReload = (paneId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPanes((prev) =>
      prev.map((pane) =>
        pane.id === paneId ? { ...pane, refreshKey: pane.refreshKey + 1 } : pane
      )
    );
  };

  const handleOpenInMainTab = (pane: SplitPane, e: React.MouseEvent) => {
    e.stopPropagation();
    openTab(pane.url, pane.title);
    setActivePage('single-browser');
  };

  return (
    <div className="multi-browser-container">
      <div className="multi-header-bar">
        <div className="flex items-center gap-2">
          <Columns2 size={16} className="text-[var(--text-2)]" />
          <span className="font-semibold text-sm text-[var(--text)]">Multitasking Split View</span>
          <span className="multi-header-badge">2 Active Panes</span>
        </div>

        <div className="multi-layout-switch" role="group" aria-label="Split View Layout">
          <button
            type="button"
            className={`multi-layout-btn ${layoutMode === 'equal' ? 'active' : ''}`}
            onClick={() => setLayoutMode('equal')}
          >
            50 / 50
          </button>
          <button
            type="button"
            className={`multi-layout-btn ${layoutMode === 'focus-left' ? 'active' : ''}`}
            onClick={() => setLayoutMode('focus-left')}
          >
            70 / 30
          </button>
          <button
            type="button"
            className={`multi-layout-btn ${layoutMode === 'focus-right' ? 'active' : ''}`}
            onClick={() => setLayoutMode('focus-right')}
          >
            30 / 70
          </button>
        </div>
      </div>

      <div className={`multi-panes-stage layout-${layoutMode}`}>
        {panes.map((pane) => {
          const isActive = activePaneId === pane.id;
          const isSearch = isSearchQueryUrl(pane.url);
          const embedBlocked = isLikelyEmbedBlocked(pane.url);

          return (
            <div
              key={pane.id}
              className={`multi-pane-frame ${isActive ? 'is-active' : ''}`}
              onClick={() => setActivePaneId(pane.id)}
            >
              <div className="multi-pane-top-bar">
                <form
                  className="multi-pane-url-form"
                  onSubmit={(e) => handlePaneSubmit(pane.id, e)}
                >
                  <span className="multi-pane-dot" aria-hidden="true" />
                  <input
                    type="text"
                    className="multi-pane-url-input"
                    value={pane.draftUrl}
                    onChange={(e) => handlePaneDraftChange(pane.id, e.target.value)}
                    placeholder="Search or enter URL..."
                    aria-label={`${pane.title} address bar`}
                  />
                </form>

                <div className="multi-pane-actions">
                  <button
                    type="button"
                    className="multi-pane-tool-btn"
                    onClick={(e) => handlePaneReload(pane.id, e)}
                    title="Reload pane"
                    aria-label="Reload pane"
                  >
                    <RotateCw size={12} />
                  </button>
                  <button
                    type="button"
                    className="multi-pane-tool-btn"
                    onClick={(e) => handleOpenInMainTab(pane, e)}
                    title="Open in primary browser tab"
                    aria-label="Open in primary browser tab"
                  >
                    <ExternalLink size={12} />
                  </button>
                </div>
              </div>

              <div className="multi-pane-body">
                {isSearch ? (
                  <SearchResultsView key={`${pane.id}-${pane.refreshKey}`} url={pane.url} />
                ) : embedBlocked ? (
                  <div className="multi-embed-fallback">
                    <div className="multi-data-box">
                      <div className="multi-card-header">
                        <div className="flex items-center gap-2">
                          <Globe size={16} className="text-[var(--text-2)]" />
                          <h3 className="text-sm font-semibold text-[var(--text)]">{pane.url}</h3>
                        </div>
                        <p className="text-xs text-[var(--text-2)] mt-2">
                          This site blocks embedded preview frames (`X-Frame-Options`). Open it in a native Chromium tab to browse directly.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="multi-sync-agent-btn mt-4"
                        onClick={(e) => handleOpenInMainTab(pane, e)}
                      >
                        <span>Open in Browser Tab</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <iframe
                    key={`${pane.id}-${pane.refreshKey}`}
                    src={pane.url}
                    className="w-full h-full border-none"
                    title={pane.title}
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default MultiBrowserPage;
