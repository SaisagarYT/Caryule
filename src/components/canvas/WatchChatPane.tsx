import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Play,
  RotateCw,
  Square,
} from 'lucide-react';
import { CaruleMark } from '../common/CaruleMark';
import { SaaSComposer } from '../common/SaaSComposer';
import { useAgentStore } from '../../store/useAgentStore';
import { pauseSubTask, resumeSubTask, retrySubTask } from '../../services/agentApi';
import type { SubTask, TabChatMessage, TaskRun } from '../../types/agent';

interface WatchChatPaneProps {
  run: TaskRun;
  subTask: SubTask;
  onBackToCanvas: () => void;
  onOpenInMainTab: (url: string, title: string) => void;
}

const getPhaseDisplay = (sub: SubTask): { label: string; isActive: boolean } => {
  if (sub.phase === 'completed') return { label: 'Done', isActive: false };
  if (sub.phase === 'paused') return { label: 'Paused', isActive: false };
  if (sub.phase === 'waiting_hitl') return { label: 'Needs approval', isActive: true };
  if (sub.phase === 'failed' || sub.phase === 'cancelled') return { label: 'Stopped', isActive: false };
  return { label: 'Active', isActive: true };
};

const buildWorkerReply = (prompt: string, runGoal: string, subTask: SubTask): string => {
  const lower = prompt.toLowerCase();
  const stepsCount = subTask.steps.length;
  const targets = subTask.steps
    .map((s) => s.mmid)
    .filter((m): m is string => Boolean(m));

  if (/\b(steps?|trace|logs?|actions?|how|what did)\b/i.test(lower)) {
    if (stepsCount === 0) {
      return `${subTask.targetApp} (${subTask.contextId}) is currently queued at "${subTask.currentAction}".`;
    }
    const summaryLines = subTask.steps
      .map((st, idx) => `${idx + 1}. [${st.phase}] ${st.action} (${st.durationMs}ms)`)
      .join('\n');
    return `Completed ${stepsCount} isolated actions in ${subTask.contextId} for ${subTask.targetApp}:\n${summaryLines}`;
  }

  if (/\b(summar\w*|findings?|results?|extract\w*|report|explain)\b/i.test(lower)) {
    const base = subTask.extractedSummary || subTask.currentAction;
    const handoffNote =
      subTask.handoffFrom && subTask.handoffFrom.length > 0
        ? ` Built using handoff data from ${subTask.handoffFrom.join(', ')}.`
        : '';
    return `${base}${handoffNote}`;
  }

  const mmidNote = targets.length > 0 ? ` Interacted with DOM targets ${targets.join(', ')}.` : '';
  const stateText = (subTask.extractedSummary || subTask.currentAction).replace(/\.+$/, '');
  return `Context ${subTask.contextId} (${subTask.targetApp}) is aligned to "${runGoal}". Current state: ${stateText}.${mmidNote} Use "Re-run worker" or open the live browser tab on the right to inspect directly.`;
};

export const WatchChatPane: React.FC<WatchChatPaneProps> = ({
  run,
  subTask,
  onBackToCanvas,
  onOpenInMainTab,
}) => {
  const threadKey = `watch:${run.id}:${subTask.id}`;
  const thread = useAgentStore((s) => s.tabChats[threadKey]);
  const setTabChatThread = useAgentStore((s) => s.setTabChatThread);

  const [draft, setDraft] = useState('');
  const [traceExpanded, setTraceExpanded] = useState(false);
  const [isReplying, setIsReplying] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const phaseInfo = useMemo(() => getPhaseDisplay(subTask), [subTask]);
  const extraMessages = thread?.messages || [];

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [extraMessages.length, subTask.phase, subTask.steps.length, traceExpanded]);

  const handleToggleWorkerRun = () => {
    if (phaseInfo.isActive && subTask.phase !== 'waiting_hitl') {
      pauseSubTask(run.id, subTask.id);
    } else if (subTask.phase === 'paused') {
      resumeSubTask(run.id, subTask.id);
    } else {
      retrySubTask(run.id, subTask.id);
    }
  };

  const handleSend = (rawText?: string) => {
    const text = (rawText ?? draft).trim();
    if (!text || isReplying) return;
    if (!rawText) setDraft('');

    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: TabChatMessage = {
      id: `wmsg-u-${Date.now().toString(36)}`,
      role: 'user',
      text,
      timestamp: nowLabel,
    };

    setTabChatThread(threadKey, (prev) => ({
      ...prev,
      contextName: `${subTask.contextId} · ${subTask.targetApp}`,
      activeRunId: run.id,
      messages: [...prev.messages, userMsg],
      updatedAt: nowLabel,
    }));

    if (/\b(re-?run|retry|refresh|recheck|restart)\b/i.test(text)) {
      retrySubTask(run.id, subTask.id);
      const rerunReply: TabChatMessage = {
        id: `wmsg-a-${Date.now().toString(36)}`,
        role: 'assistant',
        text: `Restarted ${subTask.targetApp} (${subTask.contextId}) cleanly in its isolated session. Watch live updates on the right.`,
        timestamp: nowLabel,
      };
      setTabChatThread(threadKey, (prev) => ({
        ...prev,
        messages: [...prev.messages, rerunReply],
        updatedAt: nowLabel,
      }));
      return;
    }

    setIsReplying(true);
    window.setTimeout(() => {
      const replyText = buildWorkerReply(text, run.goal, subTask);
      const replyMsg: TabChatMessage = {
        id: `wmsg-a-${Date.now().toString(36)}`,
        role: 'assistant',
        text: replyText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setTabChatThread(threadKey, (prev) => ({
        ...prev,
        messages: [...prev.messages, replyMsg],
        updatedAt: replyMsg.timestamp || nowLabel,
      }));
      setIsReplying(false);
    }, 260);
  };

  return (
    <aside className="ex-watch-chat-pane" aria-label={`${subTask.targetApp} Watch Chat`}>
      {/* Minimal Header: Back + Single Worker Context + State Control */}
      <div className="ex-watch-chat-header">
        <div className="ex-watch-chat-header-left">
          <button
            type="button"
            className="ex-watch-back-btn"
            onClick={onBackToCanvas}
            aria-label="Back to orchestrator canvas"
          >
            <ArrowLeft size={14} />
            <span>Back</span>
          </button>
          <span className="ex-watch-chat-divider" aria-hidden="true" />
          <span className="ex-watch-chat-target">{subTask.targetApp}</span>
          <span className="ex-ctx-tag">{subTask.contextId}</span>
        </div>

        <div className="ex-watch-chat-header-right">
          <span className={`ex-watch-status-pill ${phaseInfo.isActive ? 'is-live' : ''}`}>
            <span className="ex-state-dot" aria-hidden="true" />
            <span>{phaseInfo.label}</span>
          </span>
          <button
            type="button"
            className="ex-icon-btn"
            title={
              phaseInfo.isActive && subTask.phase !== 'waiting_hitl'
                ? 'Pause worker'
                : subTask.phase === 'paused'
                ? 'Resume worker'
                : 'Re-run worker'
            }
            aria-label={
              phaseInfo.isActive && subTask.phase !== 'waiting_hitl'
                ? 'Pause worker'
                : subTask.phase === 'paused'
                ? 'Resume worker'
                : 'Re-run worker'
            }
            onClick={handleToggleWorkerRun}
          >
            {phaseInfo.isActive && subTask.phase !== 'waiting_hitl' ? (
              <Square size={12} />
            ) : subTask.phase === 'paused' ? (
              <Play size={12} />
            ) : (
              <RotateCw size={12} />
            )}
          </button>
        </div>
      </div>

      {/* Scrollable Conversational Stream */}
      <div className="ex-watch-chat-stream">
        {/* Initial User Prompt Turn */}
        <div className="ex-chat-turn is-user">
          <div className="ex-chat-user-bubble">{run.goal}</div>
        </div>

        {/* Initial Worker Assistant Response */}
        <div className="ex-chat-turn is-assistant">
          <div className="ex-chat-assistant-head">
            <span className="ex-chat-avatar" aria-hidden="true">
              <CaruleMark size={13} />
            </span>
            <span className="ex-chat-sender">{subTask.targetApp} Worker</span>
            {subTask.stage ? (
              <span className="ex-chat-meta">Stage {subTask.stage}</span>
            ) : null}
          </div>

          <div className="ex-chat-assistant-body">
            {subTask.handoffFrom && subTask.handoffFrom.length > 0 && (
              <div className="ex-chat-handoff-note">
                <GitBranch size={11} />
                <span>Received context from {subTask.handoffFrom.join(', ')}</span>
              </div>
            )}

            {/* Collapsible Reasoning / Actions Trace */}
            <button
              type="button"
              className="ex-chat-trace-toggle"
              aria-expanded={traceExpanded}
              onClick={() => setTraceExpanded((v) => !v)}
            >
              {traceExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <span>
                {subTask.steps.length > 0
                  ? `${subTask.steps.length} isolated step${subTask.steps.length === 1 ? '' : 's'} executed`
                  : 'Preparing execution plan'}
              </span>
            </button>

            {traceExpanded && subTask.steps.length > 0 && (
              <div className="ex-chat-trace-list">
                {subTask.steps.map((st) => (
                  <div key={st.id} className="ex-chat-trace-row">
                    <span className="ex-chat-trace-phase">{st.phase}</span>
                    <span className="ex-chat-trace-action">{st.action}</span>
                    {st.mmid && <code className="ex-mini-mmid">{st.mmid}</code>}
                    <span className="ex-chat-trace-ms">{st.durationMs}ms</span>
                  </div>
                ))}
              </div>
            )}

            {phaseInfo.isActive && (
              <div className="ex-chat-live-bar">
                <div className="ex-chat-live-track">
                  <div
                    className="ex-chat-live-fill"
                    style={{ width: `${Math.max(8, subTask.progress)}%` }}
                  />
                </div>
                <span className="ex-chat-live-action">{subTask.currentAction}</span>
              </div>
            )}

            <p className="ex-chat-answer">
              {subTask.phase === 'completed' && subTask.extractedSummary
                ? subTask.extractedSummary
                : subTask.title}
            </p>
          </div>
        </div>

        {/* Interactive Follow-Up Conversation Turns */}
        {extraMessages.map((msg) =>
          msg.role === 'user' ? (
            <div key={msg.id} className="ex-chat-turn is-user">
              <div className="ex-chat-user-bubble">{msg.text}</div>
            </div>
          ) : (
            <div key={msg.id} className="ex-chat-turn is-assistant">
              <div className="ex-chat-assistant-head">
                <span className="ex-chat-avatar" aria-hidden="true">
                  <CaruleMark size={13} />
                </span>
                <span className="ex-chat-sender">{subTask.targetApp} Worker</span>
                {msg.timestamp && <span className="ex-chat-meta">{msg.timestamp}</span>}
              </div>
              <div className="ex-chat-assistant-body">
                <p className="ex-chat-answer whitespace-pre-line">{msg.text}</p>
              </div>
            </div>
          )
        )}

        {isReplying && (
          <div className="ex-chat-turn is-assistant">
            <div className="ex-chat-assistant-head">
              <span className="ex-chat-avatar" aria-hidden="true">
                <CaruleMark size={13} />
              </span>
              <span className="ex-chat-sender">{subTask.targetApp} Worker</span>
              <span className="ex-chat-meta">Thinking…</span>
            </div>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Minimal Bottom Composer */}
      <div className="ex-watch-chat-footer">
        {extraMessages.length === 0 && (
          <div className="ex-watch-quick-row">
            <button
              type="button"
              className="saas-chip"
              onClick={() => handleSend('Summarize findings')}
            >
              Summarize findings
            </button>
            <button
              type="button"
              className="saas-chip"
              onClick={() => handleSend('Show executed steps')}
            >
              Inspect steps
            </button>
            <button
              type="button"
              className="saas-chip"
              onClick={() => onOpenInMainTab(subTask.targetUrl, subTask.targetApp)}
            >
              Open tab
            </button>
          </div>
        )}

        <SaaSComposer
          compact
          orbSize="sm"
          textareaRef={textareaRef}
          value={draft}
          onChange={(next, el) => {
            setDraft(next);
            el.style.height = 'auto';
            el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
          }}
          onSubmit={() => {
            handleSend();
            if (textareaRef.current) textareaRef.current.style.height = 'auto';
          }}
          disableSend={!draft.trim() || isReplying}
          placeholder={`Ask ${subTask.targetApp} worker or give a follow-up...`}
          ariaLabel={`Message ${subTask.targetApp} worker`}
          submitLabel="Send message"
        />
      </div>
    </aside>
  );
};

export default WatchChatPane;
