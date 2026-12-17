import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface SaaSTooltipProps {
  label: string;
  shortcut?: string;
  delayMs?: number;
  side?: 'right' | 'bottom' | 'top';
  children: React.ReactElement<React.HTMLAttributes<HTMLElement>>;
}

/**
 * Portal-rendered monochrome tooltip with intentional hover-hold delay.
 * Escapes sidebar/chrome stacking contexts so it never clips behind tabs or web content.
 */
export const SaaSTooltip: React.FC<SaaSTooltipProps> = ({
  label,
  shortcut,
  delayMs = 450,
  side = 'right',
  children,
}) => {
  const triggerRef = useRef<HTMLElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const computeCoords = () => {
    const el = triggerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (side === 'right') {
      return {
        top: rect.top + rect.height / 2,
        left: rect.right + 10,
      };
    }
    if (side === 'top') {
      return {
        top: rect.top - 8,
        left: rect.left + rect.width / 2,
      };
    }
    return {
      top: rect.bottom + 8,
      left: rect.left + rect.width / 2,
    };
  };

  const scheduleShow = (immediate = false) => {
    clearTimer();
    if (immediate) {
      const next = computeCoords();
      if (next) setCoords(next);
      return;
    }
    timerRef.current = window.setTimeout(() => {
      const next = computeCoords();
      if (next) setCoords(next);
    }, delayMs);
  };

  const hide = () => {
    clearTimer();
    setCoords(null);
  };

  useEffect(() => () => clearTimer(), []);

  const childProps = children.props;

  return (
    <>
      {React.cloneElement(children, {
        ref: (node: HTMLElement | null) => {
          triggerRef.current = node;
          const childRef = (children as unknown as { ref?: React.Ref<HTMLElement> }).ref;
          if (typeof childRef === 'function') childRef(node);
          else if (childRef && typeof childRef === 'object') {
            (childRef as React.MutableRefObject<HTMLElement | null>).current = node;
          }
        },
        onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
          childProps.onMouseEnter?.(e);
          scheduleShow(false);
        },
        onMouseLeave: (e: React.MouseEvent<HTMLElement>) => {
          childProps.onMouseLeave?.(e);
          hide();
        },
        onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
          childProps.onPointerDown?.(e);
          hide();
        },
        onFocus: (e: React.FocusEvent<HTMLElement>) => {
          childProps.onFocus?.(e);
          if (e.currentTarget.matches(':focus-visible')) {
            scheduleShow(true);
          }
        },
        onBlur: (e: React.FocusEvent<HTMLElement>) => {
          childProps.onBlur?.(e);
          hide();
        },
      } as React.HTMLAttributes<HTMLElement>)}

      {coords &&
        createPortal(
          <span
            className={`saas-tooltip is-${side}`}
            role="tooltip"
            style={{ top: coords.top, left: coords.left }}
          >
            <span>{label}</span>
            {shortcut && <kbd className="saas-tooltip-kbd">{shortcut}</kbd>}
          </span>,
          document.body
        )}
    </>
  );
};

export default SaaSTooltip;
