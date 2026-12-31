import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Plus, Clock, Globe } from '../common/AppPixelIcon';
import { useBrowserStore } from '../../store/useBrowserStore';
import type { Tab } from '../../types';
import './TopTabsBar.css';

export const TopTabsBar: React.FC = () => {
  const {
    tabs,
    activeTabId,
    setActiveTab,
    closeTab,
    openTab,
    toggleHibernateTab,
  } = useBrowserStore();

  const [popoverTabId, setPopoverTabId] = useState<string | null>(null);
  const [popoverLeft, setPopoverLeft] = useState<number>(12);
  const popoverRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Close popover on outside click or Escape key
  useEffect(() => {
    if (!popoverTabId) return;

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        !target.closest('.tab-status-btn')
      ) {
        setPopoverTabId(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopoverTabId(null);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [popoverTabId]);

  const handleWakeUp = (tabId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    toggleHibernateTab?.(tabId);
    setPopoverTabId(null);
  };

  const handleTogglePopover = (tabId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (popoverTabId === tabId) {
      setPopoverTabId(null);
      return;
    }

    const containerRect = containerRef.current?.getBoundingClientRect();
    const triggerRect = e.currentTarget.getBoundingClientRect();
    if (containerRect) {
      const calculatedLeft = Math.max(
        10,
        Math.min(triggerRect.left - containerRect.left, containerRect.width - 270)
      );
      setPopoverLeft(calculatedLeft);
    }
    setPopoverTabId(tabId);
  };

  const getTabFaviconUrl = (tab: Tab): string | null => {
    if (tab.favicon) return tab.favicon;
    if (!tab.url) return null;
    try {
      const parsed = new URL(tab.url);
      const host = parsed.hostname.replace(/^www\./, '');
      if (host) {
        return `https://www.google.com/s2/favicons?domain=${host}&sz=32`;
      }
    } catch {
      // not a full url
    }
    return null;
  };

  const renderTabFavicon = (tab: Tab) => {
    const faviconUrl = getTabFaviconUrl(tab);
    if (!faviconUrl) {
      return (
        <span className="tab-favicon-container">
          <span className="tab-newtab-dot" />
        </span>
      );
    }
    return (
      <span className="tab-favicon-container">
        <img
          src={faviconUrl}
          alt=""
          className="tab-favicon-img"
          loading="eager"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
            const fallback = e.currentTarget.parentElement?.querySelector('.tab-favicon-fallback') as HTMLElement;
            if (fallback) fallback.style.display = 'flex';
          }}
        />
        <span className="tab-favicon-fallback" style={{ display: 'none' }}>
          <Globe size={13} className="text-[var(--text-3)]" />
        </span>
      </span>
    );
  };

  const getCleanTitle = (tab: Tab) => {
    if (!tab.url) return tab.title || 'New Tab';
    try {
      const parsed = new URL(tab.url);
      const host = parsed.hostname.replace(/^www\./, '');
      if (host.includes('google')) return 'Google';
      if (host.includes('youtube')) return 'YouTube';
      if (host.includes('github')) return 'GitHub';
      if (host.includes('wikipedia')) return 'Wikipedia';
      if (host.includes('reddit')) return 'Reddit';
      if (host.includes('chatgpt')) return 'ChatGPT';
      if (host.includes('x.com') || host.includes('twitter')) return 'X / Twitter';
      return host;
    } catch {
      return tab.title || 'New Tab';
    }
  };

  // Native non-passive horizontal mouse wheel listener
  useEffect(() => {
    const container = containerRef.current;
    const strip = stripRef.current;
    if (!container || !strip) return;

    const onWheel = (e: WheelEvent) => {
      if (strip.scrollWidth > strip.clientWidth) {
        e.preventDefault();
        e.stopPropagation();
        const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        strip.scrollLeft += delta;
      }
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, []);

  // Automatically scroll active or new tab into view
  useEffect(() => {
    const activeEl = tabRefs.current[activeTabId];
    activeEl?.closest('.browser-tab-item')?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [activeTabId, tabs.length]);

  const handleContainerDoubleClick = (e: React.MouseEvent) => {
    if (
      e.target === e.currentTarget ||
      (e.target as HTMLElement).classList.contains('top-tabs-strip') ||
      (e.target as HTMLElement).classList.contains('top-tabs-container')
    ) {
      openTab('', 'New Tab');
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, index: number, tabId: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setActiveTab(tabId);
      return;
    }

    let nextIndex = -1;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = tabs.length - 1;

    if (nextIndex >= 0) {
      e.preventDefault();
      const targetTab = tabs[nextIndex];
      setActiveTab(targetTab.id);
      tabRefs.current[targetTab.id]?.focus();
    }
  };

  const popoverTab = popoverTabId ? tabs.find((t) => t.id === popoverTabId) : null;

  return (
    <div
      ref={containerRef}
      className="top-tabs-container"
      onDoubleClick={handleContainerDoubleClick}
    >
      <div className="top-tabs-cluster" role="tablist" aria-label="Open tabs">
        <div ref={stripRef} className="top-tabs-strip">
          <AnimatePresence initial={false}>
            {tabs.map((tab, index) => {
              const isActive = tab.id === activeTabId;
              const isHibernated = Boolean(tab.isHibernated);
              const title = getCleanTitle(tab);
              const isPopoverOpen = popoverTabId === tab.id;

              return (
                <motion.div
                  layout
                  key={tab.id}
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ duration: 0.16 }}
                  className={`browser-tab-item ${isActive ? 'is-active' : 'is-inactive'}`}
                >
                  {/* Tab Status / Favicon Trigger Button (Sibling, non-nested) */}
                  <button
                    type="button"
                    className={`tab-status-btn ${isHibernated ? 'is-hibernated' : ''}`}
                    onClick={(e) => handleTogglePopover(tab.id, e)}
                    aria-expanded={isPopoverOpen}
                    aria-haspopup="dialog"
                    aria-label={isHibernated ? 'Tab hibernating status' : `${title} status`}
                    title={isHibernated ? 'Environment hibernating (click for details)' : 'View tab status'}
                  >
                    {isHibernated ? (
                      <span className="tab-hibernation-pill">
                        <Clock size={9} strokeWidth={2.4} className="tab-clock-icon" />
                        <span className="tab-z-glyph">z</span>
                      </span>
                    ) : (
                      renderTabFavicon(tab)
                    )}
                  </button>

                  {/* Native Tab Switcher Button */}
                  <button
                    ref={(el) => {
                      tabRefs.current[tab.id] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    tabIndex={isActive ? 0 : -1}
                    className="browser-tab-main-btn"
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, index, tab.id)}
                    title={tab.title || tab.url || 'New Tab'}
                  >
                    <span className="browser-tab-title">
                      {isHibernated ? 'Hibernating' : title}
                    </span>
                  </button>

                  {/* Close Tab Button (Sibling, WCAG >= 24x24 target) */}
                  {tabs.length > 1 && (
                    <button
                      type="button"
                      className="browser-tab-close"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeTab(tab.id);
                      }}
                      title={`Close ${title}`}
                      aria-label={`Close ${title}`}
                    >
                      <X size={12} strokeWidth={2.2} />
                    </button>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>

        {/* New Tab Button (+) */}
        <button
          type="button"
          className="browser-add-tab-btn"
          onClick={() => openTab('', 'New Tab')}
          title="Open New Tab (Ctrl+T)"
          aria-label="Open New Tab"
        >
          <Plus size={14} strokeWidth={2.2} />
        </button>
      </div>

      {/* Empty window drag space to the right of tabs & new-tab button */}
      <div className="top-tabs-drag-spacer" onDoubleClick={handleContainerDoubleClick} aria-hidden="true" />

      {/* Non-clipped Tab Status Popover anchored directly beneath the clicked tab */}
      <AnimatePresence>
        {popoverTab && (
          <motion.div
            ref={popoverRef}
            className="tab-status-popover"
            role="dialog"
            aria-label="Tab Environment Status"
            style={{ left: `${popoverLeft}px` }}
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => e.stopPropagation()}
          >
            <p className="tab-popover-text">
              {popoverTab.isHibernated ? (
                <>
                  This tab environment has been sleeping for{' '}
                  <strong>{popoverTab.hibernatedDuration || '26hrs 32mins'}</strong> to save memory.
                </>
              ) : (
                <>
                  <strong>{getCleanTitle(popoverTab)}</strong> is active and running with low latency.
                </>
              )}
            </p>

            <div className="tab-popover-actions">
              <button
                type="button"
                className="tab-popover-action-btn"
                onClick={(e) => handleWakeUp(popoverTab.id, e)}
              >
                {popoverTab.isHibernated ? 'Wake up tab' : 'Hibernate to save memory'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default TopTabsBar;
