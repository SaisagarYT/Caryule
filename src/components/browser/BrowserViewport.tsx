import React, { Suspense, lazy, useEffect, useRef } from 'react';
import type { BrowserViewportProps } from '../../types';
import { TopNavBar } from './TopNavBar';
import { ZenCenter } from './ZenCenter';
import { WebCanvas } from './WebCanvas';
import { AnimatePresence } from 'framer-motion';
import { AIChatSidebar } from './AIChatSidebar';
import { useBrowserStore } from '../../store/useBrowserStore';
import { useAgentStore } from '../../store/useAgentStore';
import { isSearchQueryUrl } from '../../services/searchEngine';
import './BrowserViewport.css';

const SearchResultsView = lazy(() => import('./SearchResultsView'));
const MultiBrowserPage = lazy(() => import('../pages/MultiBrowserPage'));
const ProfilePage = lazy(() => import('../pages/ProfilePage'));

export const BrowserViewport: React.FC<BrowserViewportProps> = ({
  className = '',
  children,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const { tabs, activeTabId, updateTab, openTab, activePage, isAIChatSidebarOpen } = useBrowserStore();
  const pendingHitlCount = useAgentStore((s) => s.pendingHitl.length);
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const isElectron = typeof window !== 'undefined' && Boolean(window.electronAPI);

  // Sync stage dimensions with Electron WebContentsView / BrowserView ONLY on Single Browser page
  useEffect(() => {
    if (!isElectron || !window.electronAPI || activePage !== 'single-browser') return;

    const syncBounds = () => {
      if (!stageRef.current || !window.electronAPI) return;
      const rect = stageRef.current.getBoundingClientRect();
      window.electronAPI.updateBounds({
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      });
    };

    syncBounds();
    window.addEventListener('resize', syncBounds);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && stageRef.current) {
      resizeObserver = new ResizeObserver(() => syncBounds());
      resizeObserver.observe(stageRef.current);
    }

    const unsubscribe = window.electronAPI.onNavigationState((state) => {
      if (state.tabId && state.url && !state.tabId.startsWith('watch-')) {
        updateTab(state.tabId, {
          url: state.url,
          title: state.title || state.url,
          canGoBack: state.canGoBack,
          canGoForward: state.canGoForward,
          isLoading: state.isLoading,
          favicon: state.favicon,
        });
      }
    });

    const unsubscribeOpen = window.electronAPI.onOpenNewTab?.((url) => {
      openTab(url);
    });

    return () => {
      window.removeEventListener('resize', syncBounds);
      if (resizeObserver) resizeObserver.disconnect();
      unsubscribe();
      if (unsubscribeOpen) unsubscribeOpen();
    };
  }, [isElectron, activePage, updateTab, openTab]);

  // Handle showing/hiding native Chromium webview based on activePage, url, and HITL modal state
  useEffect(() => {
    if (!isElectron || !window.electronAPI) return;

    if (activePage === 'single-browser') {
      if (activeTab?.url && pendingHitlCount === 0) {
        window.electronAPI.showWebview(activeTabId);
      } else {
        window.electronAPI.hideWebview();
      }
    } else if (activePage !== 'multi-browser') {
      window.electronAPI.hideWebview();
    }
  }, [isElectron, activePage, activeTabId, activeTab?.url, pendingHitlCount]);

  const renderActiveCanvas = () => {
    if (children) return children;

    switch (activePage) {
      case 'multi-browser':
        return <MultiBrowserPage />;
      case 'profile':
        return <ProfilePage />;
      case 'single-browser':
      default:
        if (!activeTab?.url) {
          return <ZenCenter />;
        }
        if (isElectron) {
          // Native Chromium BrowserView renders the real page in this viewport
          return null;
        }
        // In web preview mode outside Electron:
        if (isSearchQueryUrl(activeTab.url)) {
          return <SearchResultsView url={activeTab.url} />;
        }
        return <WebCanvas url={activeTab.url} />;
    }
  };

  const showChatSidebar = activePage === 'single-browser' && isAIChatSidebarOpen;

  return (
    <section
      className={`browser-frame ${showChatSidebar ? 'has-chat-open' : ''} ${className}`.trim()}
      aria-label="Browser Viewport Frame"
    >
      <div className="browser-canvas">
        {/* Top Chrome Zone: Browser Tabs, Navigation Pods & Omnibar (Browser view only) */}
        {activePage === 'single-browser' && (
          <div className="browser-top-zone">
            <TopNavBar />
          </div>
        )}

        {/* Web Content Stage: Native Chromium webview attaches ONLY here */}
        <div ref={stageRef} className="browser-web-stage">
          <Suspense fallback={<div className="p-6 text-xs text-[var(--text-3)]">Loading workspace view...</div>}>
            {renderActiveCanvas()}
          </Suspense>
        </div>
      </div>

      {/* Sliding Right-side Agentic Chat Sidebar (Single Browser only) */}
      <AnimatePresence>
        {showChatSidebar && <AIChatSidebar />}
      </AnimatePresence>
    </section>
  );
};

export default BrowserViewport;
