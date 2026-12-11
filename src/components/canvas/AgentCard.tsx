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

const MATRIX_COLS = 6;
const MATRIX_ROWS = 6;
const COLUMN_PROFILES = [
  [2, 4, 3, 5, 2, 4],
  [3, 2, 5, 3, 4, 3],
  [2, 3, 2, 4, 5, 3],
];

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

  const profileIdx =
    subTask.contextId
      .split('')
      .reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % COLUMN_PROFILES.length;
  const colHeights = COLUMN_PROFILES[profileIdx];
  const progressRatio = Math.max(0, Math.min(1, subTask.progress / 100));
  const activeCols = Math.ceil(progressRatio * MATRIX_COLS);

  const summaryText =
    subTask.phase === 'completed' && subTask.extractedSummary
      ? subTask.extractedSummary
      : subTask.currentAction;

  return (
    <article
      className={`saas-tray ex-worker-tray ${isWatching ? 'is-watching' : ''} ${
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
          <div
            className="ex-pixel-matrix"
            role="progressbar"
            aria-valuenow={subTask.progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${subTask.targetApp} progress ${subTask.progress}%`}
            title={`${subTask.progress}%`}
          >
            {Array.from({ length: MATRIX_COLS }).map((_, colIdx) => {
              const targetH = colHeights[colIdx];
              const isColReached = colIdx < activeCols;
              const filledRows = isColReached
                ? subTask.phase === 'completed'
                  ? targetH
                  : Math.max(1, Math.round(targetH * progressRatio))
                : 0;

              return (
                <div key={colIdx} className="ex-pixel-col">
                  {Array.from({ length: MATRIX_ROWS }).map((__, rowIdx) => {
                    const rowFromBottom = MATRIX_ROWS - 1 - rowIdx;
                    const isActive = rowFromBottom < filledRows;
                    const isGhostBar = !isActive && rowFromBottom < targetH;
                    return (
                      <span
                        key={rowIdx}
                        className={`ex-pixel-cell ${
                          isActive ? 'is-on' : isGhostBar ? 'is-ghost' : ''
                        }`}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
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
