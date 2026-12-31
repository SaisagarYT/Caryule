import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  FlaskConical,
  Folder,
  Globe,
  Layers,
  Mic,
  Plus,
  Shield,
  ShieldAlert,
  Square,
  User,
  Workflow,
  Zap,
} from '../common/AppPixelIcon';
import { useBrowserStore } from '../../store/useBrowserStore';
import { useAgentStore } from '../../store/useAgentStore';
import { cancelSubTask } from '../../services/agentApi';
import { useVoiceDictation } from '../../hooks/useVoiceDictation';
import { SaaSComposer } from '../common/SaaSComposer';
import {
  SaaSCommandPopover,
  type CommandPopoverSection,
} from '../common/SaaSCommandPopover';
import { ModelSelector } from '../common/ModelSelector';
import { SaaSSelect } from '../common/SaaSSelect';
import type { SecurityPolicySettings } from '../../types/agent';

interface AntigravityPromptBarProps {
  onSubmitGoal: (goal: string) => void;
  compact?: boolean;
  autoFocus?: boolean;
}

type PaletteMode = 'closed' | 'menu' | 'mention' | 'workflow';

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
  icon: React.ReactNode;
}> = [
  { id: 'always_mutations', label: 'Strict', icon: <ShieldAlert size={12} /> },
  { id: 'payments_and_submits', label: 'Guarded', icon: <Shield size={12} /> },
  { id: 'minimal', label: 'Turbo', icon: <Zap size={12} /> },
];

/** Single minimal fallback domain shown only when no open tabs or saved skills exist. */
const FALLBACK_SITE_MENTION: PaletteItem = {
  id: 'site-github',
  kind: 'site',
  title: 'GitHub',
  subtitle: 'github.com',
  insertText: 'GitHub ',
};

function extractDomainLabel(rawUrl: string): { host: string; label: string } | null {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const host = u.hostname.replace(/^www\./, '');
    if (!host) return null;
    const base = host.split('.')[0] || host;
    const label = base.charAt(0).toUpperCase() + base.slice(1);
    return { host, label };
  } catch {
    return null;
  }
}

export const AntigravityPromptBar: React.FC<AntigravityPromptBarProps> = ({
  onSubmitGoal,
  compact = false,
  autoFocus = false,
}) => {
  const { selectedModel, setSelectedModel, tabs } = useBrowserStore();
  const {
    spaces,
    activeSpaceId,
    setActiveSpace,
    securityPolicy,
    updateSecurityPolicy,
    savedSkills,
    runs,
    activeRunId,
    updateRun,
  } = useAgentStore();

  const activeRun = useMemo(
    () => (activeRunId ? runs.find((r) => r.id === activeRunId) || null : null),
    [runs, activeRunId]
  );
  const isRunActive = activeRun?.status === 'running';

  const handleStopRun = () => {
    if (!activeRun) return;
    for (const st of activeRun.subTasks) {
      if (st.phase !== 'completed' && st.phase !== 'failed' && st.phase !== 'cancelled') {
        cancelSubTask(activeRun.id, st.id);
      }
    }
    updateRun(activeRun.id, (r) => ({
      ...r,
      status: 'cancelled',
      finishedAt: Date.now(),
      subTasks: r.subTasks.map((st) =>
        st.phase === 'completed' || st.phase === 'failed' || st.phase === 'cancelled'
          ? st
          : { ...st, phase: 'cancelled', currentAction: 'Cancelled by user' }
      ),
    }));
  };

  const [value, setValue] = useState('');
  const [paletteMode, setPaletteMode] = useState<PaletteMode>('closed');
  const [paletteIndex, setPaletteIndex] = useState(0);

  const shellRef = useRef<HTMLDivElement>(null);
  const paletteRef = useRef<HTMLDivElement>(null);
  const plusBtnRef = useRef<HTMLButtonElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!autoFocus) return;
    const raf = requestAnimationFrame(() => textareaRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [autoFocus, compact]);

  const {
    isListening,
    isSupported: speechSupported,
    interimTranscript,
    error: voiceError,
    toggleListening,
    stopListening,
    dismissError,
  } = useVoiceDictation({
    onTranscript: (transcript) =>
      setValue((prev) => `${prev ? `${prev} ` : ''}${transcript}`),
  });

  const activeSpace = spaces.find((s) => s.id === activeSpaceId) || spaces[0];

  /** Workflows come strictly from saved SQLite Skills via useAgentStore.savedSkills. */
  const workflowItems = useMemo<PaletteItem[]>(() => {
    return savedSkills.map((skill) => ({
      id: `skill-${skill.id}`,
      kind: 'workflow',
      title: skill.name,
      subtitle: `${skill.domain} · ${skill.stepsCount} steps`,
      insertText: skill.goalTemplate,
    }));
  }, [savedSkills]);

  /** Target websites come dynamically from open browser tabs and saved skill domains. */
  const siteItems = useMemo<PaletteItem[]>(() => {
    const byHost = new Map<string, PaletteItem>();

    for (const tab of tabs) {
      if (!tab.url) continue;
      const parsed = extractDomainLabel(tab.url);
      if (!parsed || byHost.has(parsed.host)) continue;
      byHost.set(parsed.host, {
        id: `tab-${parsed.host}`,
        kind: 'site',
        title: parsed.label,
        subtitle: `${parsed.host} (open tab)`,
        insertText: `${parsed.label} `,
      });
    }

    for (const skill of savedSkills) {
      const parsed = extractDomainLabel(skill.targetUrl || `https://${skill.domain}`);
      const host = parsed?.host || skill.domain;
      if (!host || byHost.has(host)) continue;
      const label = parsed?.label || host;
      byHost.set(host, {
        id: `skill-site-${host}`,
        kind: 'site',
        title: label,
        subtitle: host,
        insertText: `${label} `,
      });
    }

    if (byHost.size === 0) {
      return [FALLBACK_SITE_MENTION];
    }

    return Array.from(byHost.values());
  }, [tabs, savedSkills]);

  const mentionQuery = useMemo(() => {
    if (paletteMode !== 'mention') return '';
    const m = value.match(/(?:^|\s)@([^\s]*)$/);
    return (m?.[1] || '').toLowerCase();
  }, [paletteMode, value]);

  const workflowQuery = useMemo(() => {
    if (paletteMode !== 'workflow') return '';
    const m = value.trimStart().match(/^\/([^\s]*)$/);
    return (m?.[1] || '').toLowerCase();
  }, [paletteMode, value]);

  const visibleWorkflows = useMemo(() => {
    if (paletteMode !== 'menu' && paletteMode !== 'workflow') return [];
    if (!workflowQuery) return workflowItems;
    return workflowItems.filter(
      (item) =>
        item.title.toLowerCase().includes(workflowQuery) ||
        item.subtitle.toLowerCase().includes(workflowQuery)
    );
  }, [paletteMode, workflowItems, workflowQuery]);

  const visibleSites = useMemo(() => {
    if (paletteMode !== 'menu' && paletteMode !== 'mention') return [];
    if (!mentionQuery) return siteItems;
    return siteItems.filter(
      (item) =>
        item.title.toLowerCase().includes(mentionQuery) ||
        item.subtitle.toLowerCase().includes(mentionQuery)
    );
  }, [paletteMode, siteItems, mentionQuery]);

  const paletteItems = useMemo(
    () => [...visibleWorkflows, ...visibleSites],
    [visibleWorkflows, visibleSites]
  );

  const safePaletteIndex =
    paletteItems.length > 0 ? Math.min(paletteIndex, paletteItems.length - 1) : 0;

  useEffect(() => {
    if (paletteMode === 'closed') return;

    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (paletteRef.current?.contains(target)) return;
      if (plusBtnRef.current?.contains(target)) return;
      if (textareaRef.current?.contains(target)) return;
      setPaletteMode('closed');
    };

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPaletteMode('closed');
      }
    };

    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [paletteMode]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [value]);

  const handleInputChange = (next: string, el: HTMLTextAreaElement) => {
    setValue(next);
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;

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
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleSend = () => {
    const clean = value.trim();
    if (!clean) return;
    setValue('');
    setPaletteMode('closed');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    onSubmitGoal(clean);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const paletteSections = useMemo<CommandPopoverSection[]>(() => {
    const sections: CommandPopoverSection[] = [];

    if (paletteMode === 'menu' || paletteMode === 'workflow') {
      sections.push({
        id: 'workflows',
        label: 'Workflows',
        emptyText: 'No saved skills yet',
        items: visibleWorkflows.map((item) => {
          const [domain] = item.subtitle.split(' · ');
          return {
            id: item.id,
            title: item.title,
            badge: domain,
            icon: <Workflow size={12} />,
            onSelect: () => selectPaletteItem(item),
          };
        }),
      });
    }

    if (paletteMode === 'menu' || paletteMode === 'mention') {
      sections.push({
        id: 'sites',
        label: 'Sites',
        emptyText: 'No matching sites',
        items: visibleSites.map((item) => ({
          id: item.id,
          title: item.title,
          badge: item.subtitle.replace(' (open tab)', ''),
          icon: <Globe size={12} />,
          onSelect: () => selectPaletteItem(item),
        })),
      });
    }

    return sections;
  }, [paletteMode, visibleWorkflows, visibleSites]);

  const voiceNode =
    isListening || voiceError ? (
      <div className="saas-voice-popover" role="status" aria-live="polite">
        {isListening && (
          <span className="saas-voice-wave" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </span>
        )}
        <span className={`saas-voice-text ${!interimTranscript ? 'is-muted' : ''}`.trim()}>
          {voiceError
            ? voiceError
            : interimTranscript || 'Listening… speak into your mic'}
        </span>
        <button
          type="button"
          className="saas-voice-stop-btn"
          onClick={isListening ? stopListening : dismissError}
        >
          {isListening ? (
            <>
              <Square size={10} fill="currentColor" />
              <span>Stop</span>
            </>
          ) : (
            <span>Dismiss</span>
          )}
        </button>
      </div>
    ) : null;

  const paletteNode = (
    <>
      {voiceNode}
      <SaaSCommandPopover
      open={paletteMode !== 'closed'}
      ariaLabel={
        paletteMode === 'workflow'
          ? 'Saved workflows'
          : paletteMode === 'mention'
          ? 'Target websites'
          : 'Target a site or workflow'
      }
      sections={paletteSections}
        activeIndex={safePaletteIndex}
        onActiveIndexChange={setPaletteIndex}
        popoverRef={paletteRef}
      />
    </>
  );

  const getSpaceIcon = (spaceId: string) => {
    if (spaceId.includes('work')) return <Briefcase size={12} />;
    if (spaceId.includes('personal')) return <User size={12} />;
    if (spaceId.includes('research')) return <FlaskConical size={12} />;
    if (spaceId.includes('default')) return <Layers size={12} />;
    return <Folder size={12} />;
  };

  const topTrayNode = (
    <SaaSSelect
      variant="tray"
      ariaLabel="Workspace space"
      title="Workspace Space Partition"
      value={activeSpace.id}
      onChange={setActiveSpace}
      options={spaces.map((sp) => ({
        value: sp.id,
        label: sp.name,
        icon: getSpaceIcon(sp.id),
      }))}
    />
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
        isRunning={isRunActive}
        onStop={handleStopRun}
        popover={paletteNode}
        topTray={topTrayNode}
        onKeyDown={(e) => {
          if (paletteMode !== 'closed') {
            if (e.key === 'Escape') {
              e.preventDefault();
              setPaletteMode('closed');
              return;
            }
            if (paletteItems.length > 0) {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setPaletteIndex((i) => (i + 1) % paletteItems.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setPaletteIndex((i) => (i - 1 + paletteItems.length) % paletteItems.length);
              } else if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault();
                selectPaletteItem(paletteItems[safePaletteIndex] || paletteItems[0]);
              }
            }
          }
        }}
        leftTools={
          <>
            <button
              ref={plusBtnRef}
              type="button"
              className={`saas-ghost-icon-btn ${paletteMode !== 'closed' ? 'is-active' : ''}`}
              aria-label="Target a site or workflow"
              aria-expanded={paletteMode !== 'closed'}
              title="Target website (@) or run saved workflow (/)"
              onClick={() => {
                setPaletteIndex(0);
                setPaletteMode((m) => (m === 'closed' ? 'menu' : 'closed'));
              }}
            >
              <Plus size={14} />
            </button>

            <ModelSelector value={selectedModel} onChange={setSelectedModel} />
          </>
        }
        rightTools={
          <>
            <SaaSSelect
              variant="pill"
              align="end"
              ariaLabel="Guardrail policy"
              title="Approval Guardrail Policy"
              value={securityPolicy.hitlMode}
              onChange={(v) =>
                updateSecurityPolicy({
                  hitlMode: v as SecurityPolicySettings['hitlMode'],
                })
              }
              options={GUARDRAIL_CHOICES.map((g) => ({
                value: g.id,
                label: g.label,
                icon: g.icon,
              }))}
            />

            {speechSupported && (
              <button
                type="button"
                className={`saas-ghost-icon-btn ${isListening ? 'is-listening' : ''}`}
                aria-label={isListening ? 'Stop voice recording' : 'Voice prompt'}
                aria-pressed={isListening}
                title={isListening ? 'Stop recording' : 'Dictate goal'}
                onClick={toggleListening}
              >
                {isListening ? <Square size={11} fill="currentColor" /> : <Mic size={13} />}
              </button>
            )}
          </>
        }
      />
    </div>
  );
};

export default AntigravityPromptBar;
