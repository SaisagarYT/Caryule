import React from 'react';
import { ArrowUp, Square } from './AppPixelIcon';

interface OrbActionButtonProps {
  mode?: 'send' | 'stop';
  size?: 'sm' | 'md';
  disabled?: boolean;
  ariaLabel?: string;
  title?: string;
  type?: 'button' | 'submit';
  onClick?: () => void;
  className?: string;
}

/** Shared high-contrast 2.5D circular CTA button for Send / Stop actions. */
export const OrbActionButton: React.FC<OrbActionButtonProps> = ({
  mode = 'send',
  size = 'md',
  disabled = false,
  ariaLabel,
  title,
  type = 'submit',
  onClick,
  className = '',
}) => {
  const isStop = mode === 'stop';
  return (
    <button
      type={type}
      className={`saas-orb-btn ${size === 'sm' ? 'is-sm' : ''} ${isStop ? 'is-stop' : ''} ${className}`.trim()}
      disabled={disabled}
      aria-label={ariaLabel || (isStop ? 'Stop execution' : 'Send')}
      title={title || (isStop ? 'Stop execution' : 'Send')}
      onClick={onClick}
    >
      {isStop ? (
        <Square size={10} fill="currentColor" />
      ) : (
        <ArrowUp size={size === 'sm' ? 14 : 15} strokeWidth={2.3} />
      )}
    </button>
  );
};

export default OrbActionButton;
