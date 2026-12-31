import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Minus, Square, Copy, X } from '../common/AppPixelIcon';
import './SlidingTitleBar.css';

export const SlidingTitleBar: React.FC = () => {
  const [isVisible, setIsVisible] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const isVisibleRef = useRef(false);
  isVisibleRef.current = isVisible;
  const openTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasNativeTopHover =
    typeof window !== 'undefined' && Boolean(window.electronAPI?.onTopBarVisibility);

  // Reflect titlebar open state on <html> so underlying window drag spacers disable -webkit-app-region: drag
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.toggleAttribute('data-titlebar-open', isVisible);
    return () => {
      document.documentElement.removeAttribute('data-titlebar-open');
    };
  }, [isVisible]);

  // Sync maximized state & OS-level top-edge cursor visibility with Electron
  useEffect(() => {
    if (typeof window === 'undefined' || !window.electronAPI) return;

    window.electronAPI.isMaximized?.().then((max) => {
      setIsMaximized(Boolean(max));
    });

    const unsubMax = window.electronAPI.onMaximizeChange?.((max) => {
      setIsMaximized(max);
    });

    const unsubTopHover = window.electronAPI.onTopBarVisibility?.((visible) => {
      setIsVisible(visible);
    });

    return () => {
      if (unsubMax) unsubMax();
      if (unsubTopHover) unsubTopHover();
    };
  }, []);

  const OPEN_DELAY_MS = 90;
  const CLOSE_DELAY_MS = 320;

  const clearOpenTimeout = () => {
    if (openTimeoutRef.current) {
      clearTimeout(openTimeoutRef.current);
      openTimeoutRef.current = null;
    }
  };

  const clearCloseTimeout = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  };

  const isPointInsideTopBarBand = (clientX: number, clientY: number) =>
    clientY >= 0 &&
    clientY <= 44 &&
    clientX > 0 &&
    clientX < window.innerWidth - 1;

  const scheduleOpen = () => {
    if (hasNativeTopHover) return;
    clearCloseTimeout();
    if (isVisibleRef.current) return;
    if (!openTimeoutRef.current) {
      openTimeoutRef.current = setTimeout(() => {
        setIsVisible(true);
        openTimeoutRef.current = null;
      }, OPEN_DELAY_MS);
    }
  };

  const scheduleClose = () => {
    if (hasNativeTopHover) return;
    clearOpenTimeout();
    if (!isVisibleRef.current) return;
    if (!closeTimeoutRef.current) {
      closeTimeoutRef.current = setTimeout(() => {
        setIsVisible(false);
        closeTimeoutRef.current = null;
      }, CLOSE_DELAY_MS);
    }
  };

  const handleBarMouseEnter = () => {
    if (hasNativeTopHover) return;
    clearOpenTimeout();
    clearCloseTimeout();
    setIsVisible(true);
  };

  const handleBarMouseLeave = (e: React.MouseEvent) => {
    if (hasNativeTopHover) return;
    if (isPointInsideTopBarBand(e.clientX, e.clientY)) return;
    scheduleClose();
  };

  // Web browser / fallback top-edge tracker (skipped when Electron native OS cursor tracking is active)
  useEffect(() => {
    if (hasNativeTopHover) return;

    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (e.clientY <= 10) {
        scheduleOpen();
      } else if (e.clientY <= 44 && isVisibleRef.current) {
        clearCloseTimeout();
        clearOpenTimeout();
      } else if (e.clientY > 48) {
        clearOpenTimeout();
        if (isVisibleRef.current) {
          scheduleClose();
        }
      }
    };

    const handleDocMouseLeave = (e: MouseEvent) => {
      if (isPointInsideTopBarBand(e.clientX, e.clientY)) return;
      clearOpenTimeout();
      if (isVisibleRef.current) {
        scheduleClose();
      }
    };

    window.addEventListener('mousemove', handleGlobalMouseMove, { passive: true });
    document.addEventListener('mouseleave', handleDocMouseLeave);
    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove);
      document.removeEventListener('mouseleave', handleDocMouseLeave);
      clearOpenTimeout();
      clearCloseTimeout();
    };
  }, [hasNativeTopHover]);

  const stopMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
  };

  const handleMinimize = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    window.electronAPI?.minimizeWindow?.();
  };

  const handleMaximize = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (window.electronAPI?.maximizeWindow) {
      window.electronAPI.maximizeWindow();
    } else {
      setIsMaximized((prev) => !prev);
    }
  };

  const handleClose = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    window.electronAPI?.closeWindow?.();
  };

  return (
    <>
      {!hasNativeTopHover && (
        <div
          className="sliding-titlebar-trigger-zone"
          onMouseEnter={scheduleOpen}
          onMouseMove={scheduleOpen}
          aria-hidden="true"
        />
      )}

      {/* Full-Width Sliding Titlebar matching previous 3-button layout (animates top so Electron updates no-drag hitboxes cleanly) */}
      <AnimatePresence>
        {isVisible && (
          <motion.header
            className="sliding-titlebar"
            initial={{ top: -38, opacity: 0 }}
            animate={{ top: 0, opacity: 1 }}
            exit={{ top: -38, opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onMouseEnter={handleBarMouseEnter}
            onMouseLeave={handleBarMouseLeave}
            aria-label="Window Titlebar"
          >
            <div className="sliding-titlebar-drag-region" onDoubleClick={handleMaximize}>
              <span className="sliding-titlebar-app-name">Caryule</span>
            </div>

            <div className="sliding-titlebar-controls" aria-label="Window Controls">
              <button
                type="button"
                className="sliding-control-btn btn-minimize"
                onMouseDown={stopMouseDown}
                onClick={handleMinimize}
                title="Minimize Window"
                aria-label="Minimize Window"
              >
                <Minus size={13} strokeWidth={2.2} />
              </button>

              <button
                type="button"
                className="sliding-control-btn btn-maximize"
                onMouseDown={stopMouseDown}
                onClick={handleMaximize}
                title={isMaximized ? 'Restore Window' : 'Maximize Window'}
                aria-label={isMaximized ? 'Restore Window' : 'Maximize Window'}
              >
                {isMaximized ? (
                  <Copy size={11} strokeWidth={2.2} className="rotate-180" />
                ) : (
                  <Square size={11} strokeWidth={2.2} />
                )}
              </button>

              <button
                type="button"
                className="sliding-control-btn btn-close"
                onMouseDown={stopMouseDown}
                onClick={handleClose}
                title="Close Window"
                aria-label="Close Window"
              >
                <X size={13} strokeWidth={2.2} />
              </button>
            </div>
          </motion.header>
        )}
      </AnimatePresence>
    </>
  );
};

export default SlidingTitleBar;
