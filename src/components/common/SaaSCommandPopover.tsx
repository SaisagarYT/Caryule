import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CornerDownLeft } from './AppPixelIcon';

export interface CommandPopoverItem {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  icon?: React.ReactNode;
  onSelect: () => void;
}

export interface CommandPopoverSection {
  id: string;
  label: string;
  items: CommandPopoverItem[];
  emptyText?: string;
}

interface SaaSCommandPopoverProps {
  open: boolean;
  ariaLabel: string;
  sections: CommandPopoverSection[];
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  popoverRef?: React.RefObject<HTMLDivElement | null>;
  showFooterHints?: boolean;
}

/**
 * Reusable monochrome command-palette popover (Linear / Raycast quality).
 * Designed for reuse across all Caryule composers (Multi-Agent, Single Browser, Watch, Home).
 * Scrollbars are hidden cleanly while preserving smooth wheel & keyboard scrolling.
 */
export const SaaSCommandPopover: React.FC<SaaSCommandPopoverProps> = ({
  open,
  ariaLabel,
  sections,
  activeIndex,
  onActiveIndexChange,
  popoverRef,
  showFooterHints = false,
}) => {
  const activeElRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open || !activeElRef.current) return;
    activeElRef.current.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  let runningIdx = 0;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={popoverRef}
          className="saas-cmd-popover"
          role="listbox"
          aria-label={ariaLabel}
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.985 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: 'bottom center' }}
        >
          <div className="saas-cmd-scroll">
            {sections.map((section, sIdx) => (
              <div key={section.id} className="saas-cmd-section">
                {sIdx > 0 && <div className="saas-cmd-divider" aria-hidden="true" />}

                <div className="saas-cmd-header">
                  <span className="saas-cmd-label">{section.label}</span>
                </div>

                {section.items.length > 0 ? (
                  section.items.map((item) => {
                    const idx = runningIdx++;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        ref={isActive ? activeElRef : undefined}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        className={`saas-cmd-item ${isActive ? 'is-active' : ''}`}
                        onMouseEnter={() => onActiveIndexChange(idx)}
                        onClick={item.onSelect}
                      >
                        {item.icon && (
                          <span className="saas-cmd-icon" aria-hidden="true">
                            {item.icon}
                          </span>
                        )}

                        <span className="saas-cmd-title">{item.title}</span>

                        {item.badge && (
                          <span className="saas-cmd-meta">{item.badge}</span>
                        )}

                        {isActive && (
                          <span className="saas-cmd-enter" aria-hidden="true">
                            <CornerDownLeft size={10} />
                          </span>
                        )}
                      </button>
                    );
                  })
                ) : (
                  section.emptyText && (
                    <div className="saas-cmd-empty">{section.emptyText}</div>
                  )
                )}
              </div>
            ))}
          </div>

          {showFooterHints && (
            <div className="saas-cmd-footer" aria-hidden="true">
              <span>
                <kbd>↑</kbd> <kbd>↓</kbd> navigate
              </span>
              <span>
                <kbd>↵</kbd> select
              </span>
              <span>
                <kbd>esc</kbd> close
              </span>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default SaaSCommandPopover;
