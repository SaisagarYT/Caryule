import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Globe,
  Hand,
  Lock,
  Play,
  RotateCw,
} from 'lucide-react';
import { isSearchQueryUrl } from '../../services/searchEngine';
import { useAgentStore } from '../../store/useAgentStore';
import { PixelMatrix } from '../common/PixelMatrix';
import SearchResultsView from '../browser/SearchResultsView';
import type { SubTask } from '../../types/agent';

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
  onOpenInMainTab: (url: string, title: string) => void;
  onTakeOver?: () => void;
  onResumeAgent?: () => void;
}

export const BrowserWatchPanel: React.FC<BrowserWatchPanelProps> = ({
  subTask,
  onOpenInMainTab,
  onTakeOver,
  onResumeAgent,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const lastNavigatedRef = useRef<string>('');
  const pendingHitlCount = useAgentStore((s) => s.pendingHitl.length);
  const showWorkingBanner = useAgentStore((s) => s.securityPolicy.showWorkingBanner);

  const [refreshTick, setRefreshTick] = useState(0);
  const [navState, setNavState] = useState<{
    url: string;
    canGoBack: boolean;
    canGoForward: boolean;
    isLoading: boolean;
    favicon?: string;
  }>({
    url: subTask.targetUrl,
    canGoBack: false,
    canGoForward: false,
    isLoading: false,
  });

  const isElectron = typeof window !== 'undefined' && Boolean(window.electronAPI);
  const isSearch = isSearchQueryUrl(subTask.targetUrl);
  const useNativeBrowser = isElectron && !isSearch;
  const blocked = !useNativeBrowser && isLikelyEmbedBlocked(subTask.targetUrl);
  const watchTabId = `watch-${subTask.id}`;

  const isRunning =
    subTask.phase === 'planner' ||
    subTask.phase === 'browser' ||
    subTask.phase === 'critique' ||
    subTask.phase === 'recovery';

  // Reset live nav state when switching workers
  useEffect(() => {
    setNavState({
      url: subTask.targetUrl,
      canGoBack: false,
      canGoForward: false,
      isLoading: false,
    });
  }, [subTask.id, subTask.targetUrl]);

  // Wire Electron native Chromium BrowserView directly into viewportRef
  useEffect(() => {
    const api = window.electronAPI;
    if (!useNativeBrowser || !api) return;

    const syncBounds = () => {
      if (!viewportRef.current) return;
      const rect = viewportRef.current.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      api.updateBounds({
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      });
    };

    const unsubscribe = api.onNavigationState((state) => {
      if (state.tabId !== watchTabId) return;
      setNavState({
        url: state.url || subTask.targetUrl,
        canGoBack: state.canGoBack,
        canGoForward: state.canGoForward,
        isLoading: state.isLoading,
        favicon: state.favicon,
      });
    });

    let showTimer: ReturnType<typeof setTimeout> | null = null;
    if (pendingHitlCount === 0) {
      showTimer = setTimeout(() => {
        syncBounds();
        const targetKey = `${watchTabId}::${subTask.targetUrl}`;
        if (lastNavigatedRef.current !== targetKey) {
          lastNavigatedRef.current = targetKey;
          api.navigate(watchTabId, subTask.targetUrl);
        } else {
          api.showWebview(watchTabId);
        }
      }, 220);
    } else {
      api.hideWebview();
    }

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && viewportRef.current) {
      observer = new ResizeObserver(syncBounds);
      observer.observe(viewportRef.current);
    }
    window.addEventListener('resize', syncBounds);

    return () => {
      if (showTimer) clearTimeout(showTimer);
      window.removeEventListener('resize', syncBounds);
      observer?.disconnect();
      unsubscribe();
      api.hideWebview();
    };
  }, [useNativeBrowser, watchTabId, subTask.targetUrl, pendingHitlCount]);

  const activeUrl = useNativeBrowser ? navState.url || subTask.targetUrl : subTask.targetUrl;

  const displayUrl = (() => {
    if (isSearch) {
      try {
        const q = new URL(subTask.targetUrl.replace('carule://', 'https://carule.local/')).searchParams.get('q');
        return q ? `Search · ${q}` : subTask.targetApp;
      } catch {
        return subTask.targetApp;
      }
    }
    return activeUrl;
  })();

  const recentSteps = subTask.steps.slice(-4);
  const showToolbarActions = useNativeBrowser || !blocked;
  const showLoadingLine = navState.isLoading || isRunning;
  const isPaused = subTask.phase === 'paused';
  const showWorkingOverlay = (isRunning && showWorkingBanner) || isPaused;
  const workingStepCaption =
    subTask.steps[subTask.steps.length - 1]?.humanCaption ||
    subTask.currentAction ||
    `Working on ${subTask.targetApp}`;

  return (
    <div className="ex-watch-full-stage">
      <section
        className={`saas-tray ex-browser-frame-tray ${
          isRunning && showWorkingBanner ? 'is-agent-working' : ''
        } ${isPaused ? 'is-agent-paused' : ''}`}
        aria-label={`Watching ${subTask.targetApp}`}
      >
        {/* Top Browser Chrome Tray Strip */}
        <div className={`saas-tray-header ex-browser-chrome-bar ${showLoadingLine ? 'is-loading' : ''}`}>
          {useNativeBrowser && (
            <div className="ex-watch-browser-controls">
              <button
                type="button"
                className="ex-icon-btn"
                title="Back"
                aria-label="Back"
                disabled={!navState.canGoBack}
                onClick={() => window.electronAPI?.goBack(watchTabId)}
              >
                <ArrowLeft size={13} />
              </button>
              <button
                type="button"
                className="ex-icon-btn"
                title="Forward"
                aria-label="Forward"
                disabled={!navState.canGoForward}
                onClick={() => window.electronAPI?.goForward(watchTabId)}
              >
                <ArrowRight size={13} />
              </button>
            </div>
          )}

          <div className="saas-tray-card ex-watch-omnibox">
            {useNativeBrowser && navState.favicon ? (
              <img src={navState.favicon} alt="" className="ex-watch-favicon" aria-hidden="true" />
            ) : (
              <Lock size={11} className="ex-watch-lock" aria-hidden="true" />
            )}
            <span className="ex-ctx-tag">{subTask.contextId}</span>
            <span className="ex-watch-url" title={activeUrl}>
              {displayUrl}
            </span>
            {isRunning && (
              <span className="ex-watch-live-step" title={subTask.currentAction}>
                {subTask.currentAction}
              </span>
            )}
          </div>

          {useNativeBrowser && showWorkingOverlay && (
            <button
              type="button"
              className={`ex-takeover-chrome-btn ${isPaused ? 'is-paused' : ''}`}
              onClick={isPaused ? onResumeAgent : onTakeOver}
            >
              {isPaused ? <Play size={12} /> : <Hand size={12} />}
              <span>{isPaused ? 'Resume Carule' : 'Take over'}</span>
            </button>
          )}

          {showToolbarActions && (
            <div className="ex-watch-browser-controls">
              <button
                type="button"
                className="ex-icon-btn"
                title="Reload view"
                aria-label="Reload view"
                onClick={() => {
                  if (useNativeBrowser) {
                    window.electronAPI?.reload(watchTabId);
                  } else {
                    setRefreshTick((t) => t + 1);
                  }
                }}
              >
                <RotateCw size={13} className={navState.isLoading ? 'animate-spin' : ''} />
              </button>
              <button
                type="button"
                className="ex-icon-btn"
                title="Open in native Chromium tab"
                aria-label="Open in native Chromium tab"
                onClick={() => onOpenInMainTab(activeUrl, subTask.targetApp)}
              >
                <ExternalLink size={13} />
              </button>
            </div>
          )}

          {showLoadingLine && <span className="ex-watch-loading-line" aria-hidden="true" />}
        </div>

        {/* Full-Width Elevated Browser Viewport */}
        <div ref={viewportRef} className="saas-tray-card ex-browser-viewport-card">
          {useNativeBrowser ? (
            <div className="ex-watch-native-backdrop">
              <span className="ex-ctx-tag">{subTask.contextId}</span>
              <span className="ex-watch-native-label">
                {pendingHitlCount > 0
                  ? 'Paused for guardrail approval'
                  : `Rendering ${subTask.targetApp} in native Chromium view...`}
              </span>
            </div>
          ) : isSearch ? (
            <SearchResultsView key={`${subTask.id}-${refreshTick}`} url={subTask.targetUrl} />
          ) : blocked ? (
            <div className="ex-watch-session-stage">
              <div className="saas-tray ex-watch-session-tray">
                <div className="saas-tray-header">
                  <span className="saas-kicker saas-metric-num">
                    {subTask.contextId} · {subTask.targetApp.toUpperCase()} SESSION
                  </span>
                  {subTask.stage ? (
                    <span className="ex-stage-pill">Stage {subTask.stage}</span>
                  ) : null}
                </div>

                <div className="saas-tray-card ex-watch-session-card">
                  <div className="ex-watch-session-top">
                    <div className="ex-watch-session-copy">
                      <div className="ex-watch-session-host">
                        <Globe size={15} className="shrink-0 text-[var(--text-2)]" aria-hidden="true" />
                        <span className="ex-watch-session-url">{subTask.targetUrl}</span>
                      </div>
                      <p className="ex-watch-session-summary">
                        {subTask.extractedSummary ||
                          subTask.currentAction ||
                          `${subTask.targetApp} restricts embedded iframe views.`}
                      </p>
                    </div>
                    <PixelMatrix
                      seed={subTask.contextId}
                      progress={subTask.progress}
                      completed={subTask.phase === 'completed'}
                      label={subTask.targetApp}
                    />
                  </div>

                  {recentSteps.length > 0 && (
                    <div className="ex-watch-session-steps" aria-label="Captured worker steps">
                      {recentSteps.map((step) => (
                        <div key={step.id} className="ex-watch-step-row">
                          <span className="ex-watch-step-phase">{step.phase}</span>
                          <span className="ex-watch-step-action">{step.action}</span>
                          {step.mmid && <code className="ex-mini-mmid">{step.mmid}</code>}
                          <span className="ex-watch-step-ms">{step.durationMs}ms</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="ex-watch-session-footer">
                    <span className="ex-watch-session-note">
                      Web preview blocks third-party iframes · Desktop Electron renders inline
                    </span>
                    <button
                      type="button"
                      className="ex-open-tab-cta"
                      onClick={() => onOpenInMainTab(subTask.targetUrl, subTask.targetApp)}
                    >
                      <ExternalLink size={13} />
                      <span>Open Live in Browser Tab</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <iframe
              key={`${subTask.id}-${refreshTick}`}
              src={subTask.targetUrl}
              className="ex-watch-iframe"
              title={subTask.targetApp}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            />
          )}

          {!useNativeBrowser && showWorkingOverlay && (onTakeOver || onResumeAgent) && (
            <div
              className={`ex-takeover-pill-wrap ${isPaused ? 'is-paused' : ''}`}
              role="status"
              aria-live="polite"
            >
              <div className="ex-takeover-pill-status">
                <span className="ex-takeover-dot" aria-hidden="true" />
                <div className="ex-takeover-copy">
                  <span className="ex-takeover-title">
                    {isPaused ? 'Paused — you have control' : 'Carule is working on this page'}
                  </span>
                  {!isPaused && (
                    <span className="ex-takeover-sub" title={workingStepCaption}>
                      {workingStepCaption}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="ex-takeover-cta"
                onClick={isPaused ? onResumeAgent : onTakeOver}
              >
                {isPaused ? <Play size={12} /> : <Hand size={12} />}
                <span>{isPaused ? 'Resume Carule' : 'Take over'}</span>
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

export default BrowserWatchPanel;
