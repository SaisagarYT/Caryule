import React from 'react';
import * as Select from '@radix-ui/react-select';
import { Bot, Check, ChevronDown, Cpu, Sparkles, Zap } from 'lucide-react';
import type { AgentModel } from '../../types';

export interface AgentModelMeta {
  id: AgentModel;
  name: string;
  shortLabel: string;
  badge: string;
  badgeColor: string;
  description: string;
  icon: React.FC<{ size?: number; className?: string }>;
}

export const AGENT_MODEL_OPTIONS: AgentModelMeta[] = [
  {
    id: 'magic',
    name: 'Auto (Magic)',
    shortLabel: 'Auto',
    badge: 'Default',
    badgeColor: 'badge-neutral',
    description: 'Dynamic intelligence, auto-selects optimal model',
    icon: Sparkles,
  },
  {
    id: 'in-depth',
    name: 'Claude 3.5 Sonnet',
    shortLabel: 'Sonnet 3.5',
    badge: 'Reasoning',
    badgeColor: 'badge-neutral',
    description: 'Advanced deep research, web analysis & synthesis',
    icon: Cpu,
  },
  {
    id: 'holistic',
    name: 'GPT-4o Omniscient',
    shortLabel: 'GPT-4o',
    badge: 'Multimodal',
    badgeColor: 'badge-neutral',
    description: 'Full workspace context, speed & vision reasoning',
    icon: Bot,
  },
  {
    id: 'fast',
    name: 'Claude 3.5 Haiku',
    shortLabel: 'Haiku 3.5',
    badge: 'Ultra Fast',
    badgeColor: 'badge-neutral',
    description: 'Instant responses, lightweight page summaries',
    icon: Zap,
  },
];

interface ModelSelectorProps {
  value: AgentModel;
  onChange: (model: AgentModel) => void;
  variant?: 'inline' | 'pills' | 'radix';
  ariaLabel?: string;
}

/** Shared AI model selector reused across Orchestrator, Chat Sidebar, Console, and Profile. */
export const ModelSelector: React.FC<ModelSelectorProps> = ({
  value,
  onChange,
  variant = 'inline',
  ariaLabel = 'Reasoning model',
}) => {
  const active = AGENT_MODEL_OPTIONS.find((m) => m.id === value) || AGENT_MODEL_OPTIONS[0];

  if (variant === 'pills') {
    return (
      <div className="saas-segmented" role="group" aria-label={ariaLabel}>
        {AGENT_MODEL_OPTIONS.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`saas-segmented-btn ${value === m.id ? 'is-active' : ''}`}
            aria-pressed={value === m.id}
            onClick={() => onChange(m.id)}
          >
            {m.shortLabel}
          </button>
        ))}
      </div>
    );
  }

  if (variant === 'radix') {
    return (
      <Select.Root value={value} onValueChange={(v) => onChange(v as AgentModel)}>
        <Select.Trigger
          className="saas-select-wrap"
          aria-label={ariaLabel}
          title={active.description}
        >
          <Sparkles size={12} className="text-[var(--text-2)] shrink-0" />
          <Select.Value>
            <span className="saas-select-display">{active.shortLabel}</span>
          </Select.Value>
          <Select.Icon className="saas-select-chevron">
            <ChevronDown size={11} strokeWidth={2} />
          </Select.Icon>
        </Select.Trigger>

        <Select.Portal>
          <Select.Content
            className="prompt-model-select-content"
            position="popper"
            sideOffset={8}
            align="start"
          >
            <div className="prompt-model-menu-header">
              <span className="prompt-model-menu-title">Select Intelligence Model</span>
              <span className="prompt-model-menu-badge">Carule</span>
            </div>

            <Select.Viewport className="prompt-model-select-viewport">
              {AGENT_MODEL_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                return (
                  <Select.Item
                    key={opt.id}
                    value={opt.id}
                    className="prompt-model-select-item"
                  >
                    <div className="prompt-model-item-left">
                      <div className="prompt-model-icon-box">
                        <Icon size={14} />
                      </div>
                      <div className="prompt-model-text-stack">
                        <div className="prompt-model-name-row">
                          <span className="prompt-model-item-title">
                            <Select.ItemText>{opt.name}</Select.ItemText>
                          </span>
                          <span className={`prompt-model-item-badge ${opt.badgeColor}`}>
                            {opt.badge}
                          </span>
                        </div>
                        <span className="prompt-model-item-desc">{opt.description}</span>
                      </div>
                    </div>

                    <Select.ItemIndicator className="prompt-model-indicator">
                      <Check size={13} className="text-[var(--attention)] stroke-[2.5]" />
                    </Select.ItemIndicator>
                  </Select.Item>
                );
              })}
            </Select.Viewport>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
    );
  }

  return (
    <label className="saas-select-wrap" title={ariaLabel}>
      <Sparkles size={12} className="text-[var(--text-2)]" />
      <span className="saas-select-display">{active.shortLabel}</span>
      <ChevronDown size={11} className="saas-select-chevron" aria-hidden="true" />
      <select
        aria-label={ariaLabel}
        className="saas-native-select-overlay"
        value={value}
        onChange={(e) => onChange(e.target.value as AgentModel)}
      >
        {AGENT_MODEL_OPTIONS.map((m) => (
          <option key={m.id} value={m.id}>
            {m.shortLabel}
          </option>
        ))}
      </select>
    </label>
  );
};

export default ModelSelector;
