import React from 'react';
import { OrbActionButton } from './OrbActionButton';

interface SaaSComposerProps {
  value: string;
  onChange: (nextValue: string, target: HTMLTextAreaElement) => void;
  onSubmit: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  ariaLabel?: string;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  compact?: boolean;
  topTray?: React.ReactNode;
  leftTools?: React.ReactNode;
  rightTools?: React.ReactNode;
  popover?: React.ReactNode;
  isRunning?: boolean;
  onStop?: () => void;
  disableSend?: boolean;
  submitLabel?: string;
  orbSize?: 'sm' | 'md';
  rows?: number;
  className?: string;
  bodyContent?: React.ReactNode;
}

/**
 * Reusable 2.5D two-tier SaaS composer (extruded outer bezel + crisp inner card + circular orb CTA).
 * Shared across Multi-Agent Orchestrator, Home Search/Prompt, Watch Chat, AI Chat Sidebar, and Console.
 */
export const SaaSComposer: React.FC<SaaSComposerProps> = ({
  value,
  onChange,
  onSubmit,
  onKeyDown,
  placeholder = 'Assign a task or ask anything...',
  ariaLabel = 'Prompt input',
  textareaRef,
  compact = false,
  topTray,
  leftTools,
  rightTools,
  popover,
  isRunning = false,
  onStop,
  disableSend,
  submitLabel = 'Send',
  orbSize = 'md',
  rows = 1,
  className = '',
  bodyContent,
}) => {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (onKeyDown) {
      onKeyDown(e);
      if (e.defaultPrevented) return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isRunning && value.trim()) {
        onSubmit();
      }
    }
  };

  return (
    <div className={`saas-composer-root ${className}`.trim()}>
      <form
        className={`saas-bezel ${compact || !topTray ? 'is-compact' : ''}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (isRunning && onStop) {
            onStop();
          } else if (value.trim()) {
            onSubmit();
          }
        }}
      >
        {!compact && topTray && <div className="saas-bezel-top">{topTray}</div>}

        <div className="saas-composer-card">
          {popover}
          {bodyContent ?? (
            <textarea
              ref={textareaRef}
              rows={rows}
              className="saas-composer-textarea"
              placeholder={placeholder}
              aria-label={ariaLabel}
              value={value}
              onChange={(e) => onChange(e.target.value, e.target)}
              onKeyDown={handleKeyDown}
            />
          )}

          <div className="saas-composer-toolbar">
            <div className="saas-composer-tools-left">{leftTools}</div>
            <div className="saas-composer-tools-right">
              {rightTools}
              <OrbActionButton
                mode={isRunning ? 'stop' : 'send'}
                size={orbSize}
                type={isRunning ? 'button' : 'submit'}
                onClick={isRunning ? onStop : undefined}
                disabled={!isRunning && (disableSend ?? !value.trim())}
                ariaLabel={isRunning ? 'Stop execution' : submitLabel}
                title={isRunning ? 'Stop execution' : submitLabel}
              />
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};

export default SaaSComposer;
