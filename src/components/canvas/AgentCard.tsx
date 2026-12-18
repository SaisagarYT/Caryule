import React, { useEffect, useRef, useState } from 'react';
import {
  Video,
  MoreHorizontal,
  Play,
  Square,
  ListChecks,
  Coins,
  Film,
  Terminal,
} from 'lucide-react';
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

  const summaryText =
    subTask.phase === 'completed' && subTask.extractedSummary
      ? subTask.extractedSummary
      : subTask.currentAction;

  return (
    <article
      data-worker-id={subTask.id}
      className={`saas-tray ex-worker-tray ${isWatching ? 'is-watching' : ''} ${
        isRunning ? 'is-running' : subTask.phase === 'completed' ? 'is-done' : ''
      } ${
        compact ? 'is-compact' : ''
      }`}
      aria-label={`${subTask.targetApp} worker card`}
    >
      {/* Top Tray Header Strip: ctx-N · APP   [Stage badge] • Status */}
      <div className="saas-tray-header ex-worker-tray-head">
        <span className="saas-kicker saas-metric-num ex-worker-kicker" title={`${subTask.contextId} · ${subTask.targetApp}`}>
          {subTask.contextId} · {subTask.targetApp.toUpperCase()}
        </span>

        <div className="ex-worker-head-right">
          {((subTask.stage && subTask.stage > 1) ||
            (subTask.handoffFrom && subTask.handoffFrom.length > 0)) && (
            <span className="ex-stage-pill">
              Stage {subTask.stage || 2}
              {subTask.handoffFrom && subTask.handoffFrom.length > 0 ? ' · Handoff' : ''}
            </span>
          )}
          <span className={`ex-worker-status tone-${tone}`}>
            <span className="ex-worker-status-dot" aria-hidden="true" />
            <span>{stateLabel}</span>
          </span>
        </div>
      </div>

      {/* Crisp Elevated Inner Card */}
      <div className="saas-tray-card ex-worker-card-body">
        <WorkerPagePreview subTask={subTask} isRunning={isRunning} onWatch={onWatch} />

        <div className="ex-worker-main-row">
          <div className="ex-worker-copy">
            <div className="ex-worker-host" title={subTask.targetUrl}>
              {shortHost}
            </div>
            <p className="ex-worker-summary" title={summaryText}>
              {summaryText}
            </p>
          </div>

          {/* Monochrome 6x6 Pixel-Matrix Progress Grid */}
          <PixelMatrix
            seed={subTask.contextId}
            progress={subTask.progress}
            completed={subTask.phase === 'completed'}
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
            <span>watch</span>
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
      </div>
    </article>
  );
};

export default AgentCard;
