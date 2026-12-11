import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Folder,
  Globe,
  Mic,
  Monitor,
  Plus,
  Shield,
  Workflow,
} from 'lucide-react';
import { useBrowserStore } from '../../store/useBrowserStore';
import { useAgentStore } from '../../store/useAgentStore';
import { useVoiceDictation } from '../../hooks/useVoiceDictation';
import { SaaSComposer } from '../common/SaaSComposer';
import { ModelSelector } from '../common/ModelSelector';
import type { ExecutionMode, SecurityPolicySettings } from '../../types/agent';

interface AntigravityPromptBarProps {
  onSubmitGoal: (goal: string) => void;
  compact?: boolean;
}

type PaletteMode = 'closed' | 'mention' | 'workflow';

interface PaletteItem {
  id: string;
  kind: 'site' | 'workflow';
  title: string;
  subtitle: string;
  insertText: string;
}

const GUARDRAIL_CHOICES: Array<{
  id: SecurityPolicySettings['hitlMode'];
  label: string;
}> = [
  { id: 'always_mutations', label: 'Strict' },
  { id: 'payments_and_submits', label: 'Guarded' },
  { id: 'minimal', label: 'Turbo' },
];

const RUNTIME_CHOICES: Array<{ id: ExecutionMode; label: string }> = [
  { id: 'simulation', label: 'Simulated Browser' },
  { id: 'live', label: 'Live Chromium' },
];

const SITE_MENTIONS: PaletteItem[] = [
  { id: 'site-github', kind: 'site', title: 'GitHub', subtitle: 'github.com issues & PRs', insertText: 'GitHub ' },
  { id: 'site-linear', kind: 'site', title: 'Linear', subtitle: 'linear.app sprint blockers', insertText: 'Linear ' },
  { id: 'site-notion', kind: 'site', title: 'Notion', subtitle: 'notion.so workspace notes', insertText: 'Notion ' },
  { id: 'site-gmail', kind: 'site', title: 'Gmail', subtitle: 'mail.google.com threads', insertText: 'Gmail ' },
  { id: 'site-sheets', kind: 'site', title: 'Google Sheets', subtitle: 'sheets.google.com tables', insertText: 'Google Sheets ' },
  { id: 'site-docs', kind: 'site', title: 'Google Docs', subtitle: 'docs.google.com briefs', insertText: 'Google Docs ' },
  { id: 'site-wiki', kind: 'site', title: 'Wikipedia', subtitle: 'Encyclopedic search', insertText: 'Wikipedia ' },
];

const WORKFLOW_ACTIONS: PaletteItem[] = [
  {
    id: 'wf-linear-github-notion',
    kind: 'workflow',
    title: 'Linear + GitHub → Notion',
    subtitle: 'Inspect Linear blockers and GitHub PRs, then summarize in Notion',
    insertText: 'Inspect Linear blockers and GitHub pull requests concurrently, then summarize in Notion',
  },
  {
    id: 'wf-github-gmail-sheets',
    kind: 'workflow',
    title: 'GitHub + Gmail → Sheets',
    subtitle: 'Check GitHub issues and Gmail deadlines, then update Google Sheets',
    insertText: 'Check GitHub open issues and Gmail deadlines in parallel, then update Google Sheets',
  },
  {
    id: 'wf-wiki-github-docs',
    kind: 'workflow',
    title: 'Wikipedia + GitHub → Docs',
    subtitle: 'Research Playwright isolation across Wikipedia and GitHub, then draft Docs',
    insertText: 'Research Playwright isolation on Wikipedia and GitHub, then draft a comparison in Google Docs',
  },
];

export const AntigravityPromptBar: React.FC<AntigravityPromptBarProps> = ({
  onSubmitGoal,
  compact = false,
}) => {
  const { selectedModel, setSelectedModel } = useBrowserStore();
  const {
    spaces,
    activeSpaceId,
    setActiveSpace,
    executionMode,
    setExecutionMode,
    securityPolicy,
    updateSecurityPolicy,
  } = useAgentStore();

  const [value, setValue] = useState('');
  const [paletteMode, setPaletteMode] = useState<PaletteMode>('closed');
  const [paletteIndex, setPaletteIndex] = useState(0);

  const shellRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const { isListening, isSupported: speechSupported, toggleListening } = useVoiceDictation({
    onTranscript: (transcript) =>
      setValue((prev) => `${prev ? `${prev} ` : ''}${transcript}`),
  });

  const activeSpace = spaces.find((s) => s.id === activeSpaceId) || spaces[0];
  const activeRuntimeLabel =
    RUNTIME_CHOICES.find((r) => r.id === executionMode)?.label || 'Simulated Browser';
  const activeGuardrailLabel =
    GUARDRAIL_CHOICES.find((g) => g.id === securityPolicy.hitlMode)?.label || 'Guarded';

  const paletteItems = useMemo(() => {
    if (paletteMode === 'workflow') return WORKFLOW_ACTIONS;
    if (paletteMode === 'mention') {
      const m = value.match(/(?:^|\s)@([^\s]*)$/);
      const query = (m?.[1] || '').toLowerCase();
      if (!query) return SITE_MENTIONS;
      return SITE_MENTIONS.filter(
        (item) =>
          item.title.toLowerCase().includes(query) ||
          item.subtitle.toLowerCase().includes(query)
      );
    }
    return [];
  }, [paletteMode, value]);

  useEffect(() => {
    if (paletteMode === 'closed') return;
    const onOutside = (e: MouseEvent) => {
      if (shellRef.current && !shellRef.current.contains(e.target as Node)) {
        setPaletteMode('closed');
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [paletteMode]);

  const handleInputChange = (next: string, el: HTMLTextAreaElement) => {
    setValue(next);
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;

    if (/(?:^|\s)@[^\s]*$/.test(next)) {
      setPaletteMode('mention');
      setPaletteIndex(0);
    } else if (/^\/[^\s]*$/.test(next.trimStart())) {
      setPaletteMode('workflow');
      setPaletteIndex(0);
    } else if (paletteMode !== 'closed') {
      setPaletteMode('closed');
    }
  };

  const selectPaletteItem = (item: PaletteItem) => {
    if (item.kind === 'workflow') {
      setPaletteMode('closed');
      setValue('');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      onSubmitGoal(item.insertText);
      return;
    }

    const updated = /(?:^|\s)@[^\s]*$/.test(value)
      ? value.replace(/@[^\s]*$/, item.insertText)
      : `${value}${value && !value.endsWith(' ') ? ' ' : ''}${item.insertText}`;
    setValue(updated);
    setPaletteMode('closed');
    textareaRef.current?.focus();
  };

  const handleSend = () => {
    const clean = value.trim();
    if (!clean) return;
    setValue('');
    setPaletteMode('closed');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    onSubmitGoal(clean);
  };

  const paletteNode =
    paletteMode !== 'closed' && paletteItems.length > 0 ? (
      <div
        className="ag-palette"
        role="listbox"
        aria-label={paletteMode === 'workflow' ? 'Workflow presets' : 'Target websites'}
      >
        <div className="ag-palette-label">
          {paletteMode === 'workflow' ? 'Multi-Website Workflows' : 'Target Website'}
        </div>
        {paletteItems.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={idx === paletteIndex}
            className={`ag-palette-item ${idx === paletteIndex ? 'is-active' : ''}`}
            onMouseEnter={() => setPaletteIndex(idx)}
            onClick={() => selectPaletteItem(item)}
          >
            {item.kind === 'workflow' ? (
              <Workflow size={13} className="shrink-0 text-[var(--text-2)]" />
            ) : (
              <Globe size={13} className="shrink-0 text-[var(--text-2)]" />
            )}
            <span className="ag-palette-title">{item.title}</span>
            <span className="ag-palette-sub">{item.subtitle}</span>
          </button>
        ))}
      </div>
    ) : null;

  const topTrayNode = (
    <>
      <label className="saas-select-wrap is-tray" title="Execution Environment">
        <Monitor size={12} className="text-[var(--text-3)]" />
        <span className="saas-select-display">{activeRuntimeLabel}</span>
        <ChevronDown size={11} className="saas-select-chevron" aria-hidden="true" />
        <select
          aria-label="Execution environment"
          className="saas-native-select-overlay"
          value={executionMode}
          onChange={(e) => setExecutionMode(e.target.value as ExecutionMode)}
        >
          {RUNTIME_CHOICES.map((rt) => (
            <option key={rt.id} value={rt.id}>
              {rt.label}
            </option>
          ))}
        </select>
      </label>

      <label className="saas-select-wrap is-tray" title="Workspace Space Partition">
        <Folder size={12} className="text-[var(--text-3)]" />
        <span className="saas-select-display">{activeSpace.name}</span>
        <ChevronDown size={11} className="saas-select-chevron" aria-hidden="true" />
        <select
          aria-label="Workspace space"
          className="saas-native-select-overlay"
          value={activeSpace.id}
          onChange={(e) => setActiveSpace(e.target.value)}
        >
          {spaces.map((sp) => (
            <option key={sp.id} value={sp.id}>
              {sp.name}
            </option>
          ))}
        </select>
      </label>
    </>
  );

  return (
    <div ref={shellRef} className="ag-dock-root">
      <SaaSComposer
        value={value}
        onChange={handleInputChange}
        onSubmit={handleSend}
        textareaRef={textareaRef}
        compact={compact}
        placeholder="Assign anything, @ to target a site, / for workflows"
        ariaLabel="Orchestrate prompt"
        submitLabel="Execute goal"
        popover={paletteNode}
        topTray={topTrayNode}
        onKeyDown={(e) => {
          if (paletteMode !== 'closed' && paletteItems.length > 0) {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setPaletteIndex((i) => (i + 1) % paletteItems.length);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setPaletteIndex((i) => (i - 1 + paletteItems.length) % paletteItems.length);
            } else if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              selectPaletteItem(paletteItems[paletteIndex] || paletteItems[0]);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setPaletteMode('closed');
            }
          }
        }}
        leftTools={
          <>
            <button
              type="button"
              className={`saas-ghost-icon-btn ${paletteMode !== 'closed' ? 'is-active' : ''}`}
              aria-label="Target a site or workflow"
              aria-expanded={paletteMode !== 'closed'}
              title="Target website (@) or run workflow (/)"
              onClick={() => {
                setPaletteIndex(0);
                setPaletteMode((m) =>
                  m === 'closed' ? 'workflow' : m === 'workflow' ? 'mention' : 'closed'
                );
              }}
            >
              <Plus size={14} />
            </button>

            <ModelSelector value={selectedModel} onChange={setSelectedModel} />
          </>
        }
        rightTools={
          <>
            <label className="saas-select-wrap" title="Approval Guardrail Policy">
              <Shield size={12} className="text-[var(--text-2)]" />
              <span className="saas-select-display">{activeGuardrailLabel}</span>
              <ChevronDown size={11} className="saas-select-chevron" aria-hidden="true" />
              <select
                aria-label="Guardrail policy"
                className="saas-native-select-overlay"
                value={securityPolicy.hitlMode}
                onChange={(e) =>
                  updateSecurityPolicy({
                    hitlMode: e.target.value as SecurityPolicySettings['hitlMode'],
                  })
                }
              >
                {GUARDRAIL_CHOICES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>

            {speechSupported && (
              <button
                type="button"
                className={`saas-ghost-icon-btn ${isListening ? 'is-listening' : ''}`}
                aria-label="Voice prompt"
                aria-pressed={isListening}
                title="Dictate goal"
                onClick={toggleListening}
              >
                <Mic size={13} />
              </button>
            )}
          </>
        }
      />
    </div>
  );
};

export default AntigravityPromptBar;
