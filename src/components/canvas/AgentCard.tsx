import React, { useEffect, useRef, useState } from 'react';
import {
  Eye,
  MoreHorizontal,
  Play,
  Square,
  ListChecks,
  Coins,
  Film,
  Terminal,
  GitBranch,
} from 'lucide-react';
import type { SubTask, TaskPhase } from '../../types/agent';

export type NodeMenuSection = 'plan' | 'tokens' | 'recording' | 'logs';

interface AgentCardProps {
  subTask: SubTask;
  isWatching: boolean;
  onWatch: (subTaskId: string) => void;
  onToggleStartStop: (subTask: SubTask) => void;
  onInspectSection: (subTaskId: string, section: NodeMenuSection) => void;
  compact?: boolean;
}

const getDisplayState = (sub: SubTask): { label: string; tone: string } => {
  const phase: TaskPhase = sub.phase;
  if (phase === 'waiting_hitl') return { label: 'Waiting', tone: 'waiting' };
  if (phase === 'paused') {
    if (sub.currentAction.toLowerCase().includes('queued')) {
      return { label: 'Waiting', tone: 'waiting' };
    }
    return { label: 'Resume', tone: 'resume' };
  }
  if (phase === 'completed') return { label: 'Done', tone: 'done' };
  if (phase === 'failed' || phase === 'cancelled') return { label: 'Stopped', tone: 'stopped' };

  const isSearch =
    sub.targetUrl.includes('search') ||
    sub.targetApp.toLowerCase().includes('wikipedia') ||
    sub.currentAction.toLowerCase().includes('search') ||
    sub.currentAction.toLowerCase().includes('query');
  if (isSearch) return { label: 'Searching', tone: 'searching' };
  return { label: 'Processing', tone: 'processing' };
};

export const AgentCard: React.FC<AgentCardProps> = ({
  subTask,
  isWatching,
  onWatch,
  onToggleStartStop,
  onInspectSection,
  compact = false,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [menuOpen]);

  const { label: stateLabel, tone } = getDisplayState(subTask);
  const isRunning =
    subTask.phase === 'planner' ||
    subTask.phase === 'browser' ||
    subTask.phase === 'critique' ||
    subTask.phase === 'recovery';

  const shortHost = (() => {
    try {
      if (subTask.targetUrl.startsWith('carule://')) {
        return subTask.targetApp || 'Search';
      }
      return new URL(subTask.targetUrl).hostname.replace(/^www\./, '');
    } catch {
      return subTask.targetApp;
    }
  })();

  const lastStep = subTask.steps[subTask.steps.length - 1];

  return (
    <article
      className={`ex-agent-card ${isWatching ? 'is-watching' : ''} ${compact ? 'is-compact' : ''}`}
      aria-label={`${subTask.targetApp} worker card`}
    >
      {/* Top State Pill */}
      <div className="ex-card-top-row">
        <span className={`ex-state-pill tone-${tone}`}>
          <span className="ex-state-dot" aria-hidden="true" />
          <span>{stateLabel}</span>
        </span>
        <span className="ex-ctx-tag">
          {subTask.contextId}
          {subTask.stage ? ` · S${subTask.stage}` : ''}
        </span>
      </div>

      {/* Center Mini-Browser Preview Box */}
      <div className="ex-mini-browser">
        <div className="ex-mini-url-bar">
          <span className="ex-mini-chrome-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="ex-mini-url-text" title={subTask.targetUrl}>
            {shortHost}
          </span>
        </div>

        <div className="ex-mini-viewport">
          {subTask.handoffFrom && subTask.handoffFrom.length > 0 && (
            <div className="ex-mini-handoff">
              <GitBranch size={10} />
              <span>Handoff: {subTask.handoffFrom.join(', ')}</span>
            </div>
          )}
          <div className="ex-mini-activity">
            {subTask.phase === 'completed' && subTask.extractedSummary
              ? subTask.extractedSummary
              : subTask.currentAction}
          </div>
          {lastStep?.mmid && (
            <code className="ex-mini-mmid">target {lastStep.mmid}</code>
          )}
        </div>

        <div className="ex-mini-status-row">
          <div className="ex-mini-progress-track">
            <div
              className="ex-mini-progress-fill"
              style={{ width: `${Math.max(6, subTask.progress)}%` }}
            />
          </div>
          <span className={`ex-mini-live-dot tone-${tone}`} aria-hidden="true" />
        </div>
      </div>

      {/* Bottom Prompting Pill */}
      <div className="ex-prompting-pill" title={subTask.title}>
        {subTask.title}
      </div>

      {/* Card Footer: watch + ... Menu */}
      <div className="ex-card-actions" ref={menuRef}>
        <button
          type="button"
          className={`ex-watch-btn ${isWatching ? 'active' : ''}`}
          aria-pressed={isWatching}
          onClick={() => onWatch(subTask.id)}
        >
          <Eye size={13} />
          <span>watch</span>
        </button>

        <button
          type="button"
          className={`ex-menu-btn ${menuOpen ? 'active' : ''}`}
          aria-label="Agent options menu"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          onClick={() => setMenuOpen((v) => !v)}
        >
          <MoreHorizontal size={14} />
        </button>

        {menuOpen && (
          <div className="ex-node-menu" role="menu" aria-label="Worker menu">
            <button
              type="button"
              role="menuitem"
              className="ex-node-menu-item"
              onClick={() => {
                onToggleStartStop(subTask);
                setMenuOpen(false);
              }}
            >
              {isRunning ? <Square size={13} /> : <Play size={13} />}
              <span>Stop / Start</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="ex-node-menu-item"
              onClick={() => {
                onInspectSection(subTask.id, 'plan');
                setMenuOpen(false);
              }}
            >
              <ListChecks size={13} />
              <span>Plan of action</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="ex-node-menu-item"
              onClick={() => {
                onInspectSection(subTask.id, 'tokens');
                setMenuOpen(false);
              }}
            >
              <Coins size={13} />
              <span>Tokens used</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="ex-node-menu-item"
              onClick={() => {
                onInspectSection(subTask.id, 'recording');
                setMenuOpen(false);
              }}
            >
              <Film size={13} />
              <span>Recording</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="ex-node-menu-item"
              onClick={() => {
                onInspectSection(subTask.id, 'logs');
                setMenuOpen(false);
              }}
            >
              <Terminal size={13} />
              <span>Logs</span>
            </button>
          </div>
        )}
      </div>
    </article>
  );
};

export default AgentCard;
