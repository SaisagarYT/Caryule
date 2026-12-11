import React, { Suspense, lazy, useState } from 'react';
import { ExternalLink, Globe, RotateCw, X } from 'lucide-react';
import { isSearchQueryUrl } from '../../services/searchEngine';
import type { SubTask } from '../../types/agent';

const SearchResultsView = lazy(() => import('../browser/SearchResultsView'));

const BLOCKED_EMBED_HOSTS = [
  'github.com',
  'google.com',
  'mail.google.com',
  'docs.google.com',
  'sheets.google.com',
  'slides.google.com',
  'x.com',
  'twitter.com',
  'reddit.com',
  'chatgpt.com',
  'notion.so',
  'linear.app',
];

const isLikelyEmbedBlocked = (url: string): boolean => {
  if (!url || isSearchQueryUrl(url)) return false;
  try {
    const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    return BLOCKED_EMBED_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
  } catch {
    return false;
  }
};

interface BrowserWatchPanelProps {
  subTask: SubTask;
  onClose: () => void;
  onOpenInMainTab: (url: string, title: string) => void;
}

export const BrowserWatchPanel: React.FC<BrowserWatchPanelProps> = ({
  subTask,
  onClose,
  onOpenInMainTab,
}) => {
  const [refreshTick, setRefreshTick] = useState(0);
  const isSearch = isSearchQueryUrl(subTask.targetUrl);
  const blocked = isLikelyEmbedBlocked(subTask.targetUrl);
  const displayUrl = (() => {
    if (isSearch) {
      try {
        const q = new URL(subTask.targetUrl.replace('carule://', 'https://carule.local/')).searchParams.get('q');
        return q ? `Search: ${q}` : subTask.targetApp;
      } catch {
        return subTask.targetApp;
      }
    }
    return subTask.targetUrl;
  })();

  return (
    <section className="ex-watch-browser-panel" aria-label={`Watching ${subTask.targetApp}`}>
      <div className="ex-watch-browser-header">
        <div className="ex-watch-browser-title">
          <span className="ex-ctx-tag">{subTask.contextId}</span>
          <span className="ex-watch-app-name">{subTask.targetApp}</span>
          <span className="ex-watch-url" title={subTask.targetUrl}>
            {displayUrl}
          </span>
        </div>

        <div className="ex-watch-browser-controls">
          <button
            type="button"
            className="ex-icon-btn"
            title="Reload view"
            aria-label="Reload view"
            onClick={() => setRefreshTick((t) => t + 1)}
          >
            <RotateCw size={13} />
          </button>
          <button
            type="button"
            className="ex-icon-btn"
            title="Open in native Chromium tab"
            aria-label="Open in native Chromium tab"
            onClick={() => onOpenInMainTab(subTask.targetUrl, subTask.targetApp)}
          >
            <ExternalLink size={13} />
          </button>
          <button
            type="button"
            className="ex-icon-btn"
            title="Close watch panel"
            aria-label="Close watch panel"
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="ex-watch-browser-stage">
        {isSearch ? (
          <Suspense fallback={<div className="p-4 text-xs text-[var(--text-3)]">Loading view...</div>}>
            <SearchResultsView key={`${subTask.id}-${refreshTick}`} url={subTask.targetUrl} />
          </Suspense>
        ) : blocked ? (
          <div className="ex-watch-blocked">
            <div className="ex-watch-blocked-card">
              <div className="flex items-center gap-2">
                <Globe size={16} className="text-[var(--text-2)] shrink-0" />
                <strong className="text-sm text-[var(--text)] break-all">{subTask.targetUrl}</strong>
              </div>
              <p className="text-xs text-[var(--text-2)] mt-2 leading-relaxed">
                {subTask.extractedSummary ||
                  `${subTask.targetApp} blocks embedded iframe previews. Open directly in a native Carule Chromium tab to watch or intervene live.`}
              </p>
              <button
                type="button"
                className="ex-open-tab-cta mt-4"
                onClick={() => onOpenInMainTab(subTask.targetUrl, subTask.targetApp)}
              >
                <ExternalLink size={13} />
                <span>Open Live in Browser Tab</span>
              </button>
            </div>
          </div>
        ) : (
          <iframe
            key={`${subTask.id}-${refreshTick}`}
            src={subTask.targetUrl}
            className="w-full h-full border-none"
            title={subTask.targetApp}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          />
        )}
      </div>
    </section>
  );
};

export default BrowserWatchPanel;
