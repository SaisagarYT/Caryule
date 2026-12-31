import React, { useState } from 'react';
import { Crosshair, X, Check } from '../common/AppPixelIcon';
import type { AgentTargetElement } from '../../types/agent';

export interface TargetScopePickerProps {
  activeUrl: string;
  activeTitle: string;
  currentTarget: AgentTargetElement | null;
  onSelectTarget: (target: AgentTargetElement) => void;
  onClose: () => void;
}

interface PresetScope {
  mmid: string;
  tag: string;
  selector: string;
  label: string;
}

const SCOPE_PRESETS: PresetScope[] = [
  { mmid: '#main-body', tag: 'main', selector: 'main, article, [role="main"]', label: 'Main Content' },
  { mmid: '#data-table', tag: 'table', selector: 'table, [role="grid"]', label: 'Data / Pricing Table' },
  { mmid: '#form-root', tag: 'form', selector: 'form, input, textarea', label: 'Form & Inputs' },
  { mmid: '#primary-h1', tag: 'h1', selector: 'h1, header h2', label: 'Primary Heading (H1)' },
];

/**
 * Honest inline page-scope & selector grounding picker triggered by [Edit].
 * Lets users scope agent execution to a semantic page area or explicit CSS/#mmid target
 * without faking live cross-origin BrowserView DOM overlays.
 */
export const TargetScopePicker: React.FC<TargetScopePickerProps> = ({
  activeUrl,
  activeTitle,
  currentTarget,
  onSelectTarget,
  onClose,
}) => {
  const [customSelector, setCustomSelector] = useState(currentTarget?.selector || '');
  const [customLabel, setCustomLabel] = useState(currentTarget?.label || '');

  const hostLabel = (() => {
    try {
      return activeUrl ? new URL(activeUrl).hostname.replace(/^www\./, '') : activeTitle || 'Active Tab';
    } catch {
      return activeTitle || 'Active Tab';
    }
  })();

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customSelector.trim();
    if (!cleaned) return;
    const tagGuess = cleaned.match(/^[a-z0-9]+/i)?.[0] || 'element';
    const mmid = cleaned.startsWith('#') ? cleaned : `#${cleaned.replace(/[^a-z0-9_-]/gi, '').slice(0, 14) || 'target'}`;
    onSelectTarget({
      mmid,
      tag: tagGuess,
      selector: cleaned,
      label: customLabel.trim() || cleaned,
      url: activeUrl || 'active-tab',
    });
    onClose();
  };

  return (
    <div className="target-scope-popover" role="region" aria-label="Target page scope selector">
      <div className="target-scope-header">
        <div className="target-scope-title-row">
          <Crosshair size={12} />
          <span>Target Scope · {hostLabel}</span>
        </div>
        <button
          type="button"
          className="target-scope-close-btn"
          onClick={onClose}
          aria-label="Close target scope picker"
        >
          <X size={12} />
        </button>
      </div>

      <p className="target-scope-hint">
        Scope the agent to a specific section or enter a CSS / <code>#mmid</code> selector.
      </p>

      <div className="target-scope-presets">
        {SCOPE_PRESETS.map((preset) => {
          const isSelected = currentTarget?.mmid === preset.mmid;
          return (
            <button
              key={preset.mmid}
              type="button"
              className={`target-scope-preset-btn ${isSelected ? 'is-selected' : ''}`}
              onClick={() => {
                onSelectTarget({
                  ...preset,
                  url: activeUrl || 'active-tab',
                });
                onClose();
              }}
            >
              <span className="target-scope-preset-label">{preset.label}</span>
              <code className="target-scope-preset-mmid">{preset.mmid}</code>
            </button>
          );
        })}
      </div>

      <form className="target-scope-custom-form" onSubmit={handleApplyCustom}>
        <input
          type="text"
          className="target-scope-input"
          value={customSelector}
          onChange={(e) => setCustomSelector(e.target.value)}
          placeholder="CSS selector or #mmid (e.g. .checkout-btn)"
          aria-label="Custom CSS selector or mmid"
        />
        <input
          type="text"
          className="target-scope-input"
          value={customLabel}
          onChange={(e) => setCustomLabel(e.target.value)}
          placeholder="Label (optional, e.g. Submit Button)"
          aria-label="Optional element label"
        />
        <button
          type="submit"
          className="target-scope-apply-btn"
          disabled={!customSelector.trim()}
        >
          <Check size={12} />
          <span>Attach Scope</span>
        </button>
      </form>
    </div>
  );
};

export default TargetScopePicker;
