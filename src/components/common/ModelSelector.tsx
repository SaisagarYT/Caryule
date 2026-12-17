import React from 'react';
import { CaruleMark } from './CaruleMark';
import { SaaSSelect } from './SaaSSelect';
import type { AgentModel } from '../../types';

/** Official Anthropic Claude starburst mark (monochrome currentColor). */
const ClaudeBrandIcon: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2c.6 0 1.05.42 1.12 1l.52 5.02 3.92-3.16a1.12 1.12 0 0 1 1.56 1.56l-3.16 3.92 5.02.52a1.12 1.12 0 0 1 0 2.24l-5.02.52 3.16 3.92a1.12 1.12 0 0 1-1.56 1.56l-3.92-3.16-.52 5.02a1.12 1.12 0 0 1-2.24 0l-.52-5.02-3.92 3.16a1.12 1.12 0 0 1-1.56-1.56l3.16-3.92-5.02-.52a1.12 1.12 0 0 1 0-2.24l5.02-.52-3.16-3.92a1.12 1.12 0 0 1 1.56-1.56l3.92 3.16.52-5.02c.07-.58.52-1 1.12-1Z" />
  </svg>
);

/** Official OpenAI hexagonal blossom mark (monochrome currentColor). */
const OpenAIBrandIcon: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 3.2a4.3 4.3 0 0 1 3.72 2.15l3.9 2.25a4.3 4.3 0 0 1 1.58 5.87l-1.56 2.7a4.3 4.3 0 0 1-3.72 2.15H8.08a4.3 4.3 0 0 1-3.72-2.15l-1.56-2.7a4.3 4.3 0 0 1 1.58-5.87l3.9-2.25A4.3 4.3 0 0 1 12 3.2Z" />
    <circle cx="12" cy="12" r="2.6" />
  </svg>
);

export interface AgentModelMeta {
  id: AgentModel;
  name: string;
  shortLabel: string;
  icon: React.ReactNode;
}

export const AGENT_MODEL_OPTIONS: AgentModelMeta[] = [
  {
    id: 'magic',
    name: 'Auto',
    shortLabel: 'Auto',
    icon: <CaruleMark size={13} />,
  },
  {
    id: 'in-depth',
    name: 'Claude 3.5 Sonnet',
    shortLabel: 'Sonnet 3.5',
    icon: <ClaudeBrandIcon size={13} />,
  },
  {
    id: 'holistic',
    name: 'GPT-4o',
    shortLabel: 'GPT-4o',
    icon: <OpenAIBrandIcon size={13} />,
  },
  {
    id: 'fast',
    name: 'Claude 3.5 Haiku',
    shortLabel: 'Haiku 3.5',
    icon: <ClaudeBrandIcon size={13} />,
  },
];

interface ModelSelectorProps {
  value: AgentModel;
  onChange: (model: AgentModel) => void;
  variant?: 'inline' | 'pills' | 'radix';
  ariaLabel?: string;
}

/** Shared AI model selector reused across Orchestrator, Chat Sidebar, and Profile. */
export const ModelSelector: React.FC<ModelSelectorProps> = ({
  value,
  onChange,
  variant = 'inline',
  ariaLabel = 'Reasoning model',
}) => {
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

  return (
    <SaaSSelect
      value={value}
      onChange={(next) => onChange(next as AgentModel)}
      ariaLabel={ariaLabel}
      variant="pill"
      options={AGENT_MODEL_OPTIONS.map((m) => ({
        value: m.id,
        label: m.name,
        triggerLabel: m.shortLabel,
        icon: m.icon,
      }))}
    />
  );
};

export default ModelSelector;
