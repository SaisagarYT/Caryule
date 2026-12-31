import React, { useEffect, useRef, useState } from 'react';
import {
  Video,
  MoreHorizontal,
  Play,
  Square,
  ListChecks,
  Film,
  Terminal,
} from '../common/AppPixelIcon';
import { PixelMatrix } from '../common/PixelMatrix';
import { WorkerPagePreview } from './WorkerPagePreview';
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
  if ((sub.stage || 1) > 1 && sub.progress === 0 && phase !== 'completed' && phase !== 'failed' && phase !== 'cancelled') {
    return { label: 'Waiting', tone: 'waiting' };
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
        const q = new URL(subTask.targetUrl.replace('carule://', 'https://carule.local/')).searchParams.get('q');
        return q ? `search · ${q}` : subTask.targetApp || 'search';
      }
      return new URL(subTask.targetUrl).hostname.replace(/^www\./, '');
    } catch {
      return subTask.targetApp;
    }
  })();

  const isQueuedStage2 =
    (subTask.stage || 1) > 1 &&
    subTask.progress === 0 &&
    subTask.phase !== 'completed' &&
    subTask.phase !== 'failed' &&
    subTask.phase !== 'cancelled';

  const rawSummaryText = isQueuedStage2
    ? 'Waiting for Stage 1 handoff'
    : subTask.phase === 'completed' && subTask.extractedSummary
    ? subTask.extractedSummary
    : subTask.currentAction;

  const summaryText = rawSummaryText
    .replace(/`+/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  return (
    <div
      data-worker-id={subTask.id}
      className={`ex-worker-node ${isWatching ? 'is-watching' : ''} ${
        isRunning ? 'is-running' : subTask.phase === 'completed' ? 'is-done' : ''
      } ${compact ? 'is-compact' : ''}`}
    >
      {/* Floating State Pill + Stem (Excalidraw-aligned) */}
      <div className="ex-worker-state-wrap">
        <div className={`ex-worker-state-pill tone-${tone}`}>
          <span className="ex-worker-status-dot" aria-hidden="true" />
          <span>{stateLabel}</span>
          {((subTask.stage && subTask.stage > 1) ||
            (subTask.handoffFrom && subTask.handoffFrom.length > 0)) && (
            <span className="ex-stage-pill">
              Stage {subTask.stage || 2}
              {subTask.handoffFrom && subTask.handoffFrom.length > 0 ? ' · Handoff' : ''}
            </span>
          )}
        </div>
        <span className="ex-worker-state-stem" aria-hidden="true" />
      </div>

      <article
        className={`saas-tray ex-worker-tray ${isWatching ? 'is-watching' : ''} ${
          isRunning ? 'is-running' : subTask.phase === 'completed' ? 'is-done' : ''
        } ${compact ? 'is-compact' : ''}`}
        aria-label={`${subTask.targetApp} worker card`}
      >
        {/* Top Tray Header Strip: ctx-N · APP */}
        <div className="saas-tray-header ex-worker-tray-head">
          <span className="saas-kicker saas-metric-num ex-worker-kicker" title={`${subTask.contextId} · ${subTask.targetApp}`}>
            {subTask.contextId} · {subTask.targetApp.toUpperCase()}
          </span>
        </div>

      {/* Crisp Elevated Inner Card */}
      <div className="saas-tray-card ex-worker-card-body">
        <WorkerPagePreview subTask={subTask} isRunning={isRunning} onWatch={onWatch} />

        <div className="ex-worker-main-row">
          <div className="ex-worker-copy">
            <div className="ex-worker-host" title={subTask.targetUrl}>
              {shortHost}
            </div>
            <p
              className={`ex-worker-summary ${isRunning && !isQueuedStage2 ? 'ex-shimmer-text' : ''}`.trim()}
              title={summaryText}
            >
              {summaryText}
            </p>
          </div>

          {/* Monochrome 6x6 Pixel-Matrix Equalizer & Mode Symbols */}
          <PixelMatrix
            seed={subTask.contextId}
            progress={subTask.progress}
            completed={subTask.phase === 'completed'}
            phase={isQueuedStage2 ? 'waiting_hitl' : subTask.phase}
            label={subTask.targetApp}
          />
        </div>

        {/* Bottom Card Controls: watch + ... Menu */}
        <div className="ex-card-actions" ref={menuRef}>
          <button
            type="button"
            className={`ex-watch-pill ${isWatching ? 'active' : ''}`}
            aria-pressed={isWatching}
            onClick={() => onWatch(subTask.id)}
          >
            <Video size={13} strokeWidth={1.85} />
            <span>Watch</span>
          </button>

          <button
            type="button"
            className={`ex-dots-btn ${menuOpen ? 'active' : ''}`}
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
                <span>
                  {isRunning
                    ? 'Pause'
                    : subTask.phase === 'paused'
                    ? 'Resume'
                    : subTask.phase === 'waiting_hitl'
                    ? 'Cancel'
                    : 'Retry'}
                </span>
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
      </div>
      </article>
    </div>
  );
};

export default AgentCard;
