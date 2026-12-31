import React from 'react';
import * as Select from '@radix-ui/react-select';
import { Check, ChevronDown } from './AppPixelIcon';

export interface SaaSSelectOption {
  value: string;
  label: string;
  triggerLabel?: string;
  icon?: React.ReactNode;
}

interface SaaSSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SaaSSelectOption[];
  ariaLabel: string;
  title?: string;
  icon?: React.ReactNode;
  variant?: 'pill' | 'tray' | 'field';
  align?: 'start' | 'center' | 'end';
  sideOffset?: number;
}

/** Reusable custom monochrome Radix dropdown replacing native OS <select> controls across Caryule. */
export const SaaSSelect: React.FC<SaaSSelectProps> = ({
  id,
  value,
  onChange,
  options,
  ariaLabel,
  title,
  icon,
  variant = 'pill',
  align = 'start',
  sideOffset = 6,
}) => {
  const active = options.find((opt) => opt.value === value) || options[0];

  const triggerClass =
    variant === 'field'
      ? 'saas-field-select-trigger'
      : variant === 'tray'
      ? 'saas-select-wrap is-tray'
      : 'saas-select-wrap';

  return (
    <Select.Root value={value} onValueChange={onChange}>
      <Select.Trigger
        id={id}
        className={triggerClass}
        aria-label={ariaLabel}
        title={title || ariaLabel}
      >
        <span className="saas-select-trigger-left">
          {(icon ?? active?.icon) && (
            <span className="saas-select-trigger-icon" aria-hidden="true">
              {icon ?? active?.icon}
            </span>
          )}
          <Select.Value>
            <span className="saas-select-display">
              {active?.triggerLabel ?? active?.label}
            </span>
          </Select.Value>
        </span>
        <Select.Icon className="saas-select-chevron">
          <ChevronDown size={11} strokeWidth={2} />
        </Select.Icon>
      </Select.Trigger>

      <Select.Portal>
        <Select.Content
          className="saas-select-content"
          position="popper"
          sideOffset={sideOffset}
          align={align}
        >
          <Select.Viewport className="saas-select-viewport">
            {options.map((opt) => (
              <Select.Item
                key={opt.value}
                value={opt.value}
                className="saas-select-item"
              >
                <span className="saas-select-item-left">
                  {opt.icon && (
                    <span className="saas-select-item-icon" aria-hidden="true">
                      {opt.icon}
                    </span>
                  )}
                  <Select.ItemText>{opt.label}</Select.ItemText>
                </span>
                <Select.ItemIndicator className="saas-select-indicator">
                  <Check size={12} strokeWidth={2.4} />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
};

export default SaaSSelect;
