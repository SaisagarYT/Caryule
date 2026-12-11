import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronDown,
  SquarePen,
  Columns2,
  X,
  Lightbulb,
  Search,
  ChevronRight,
  Copy,
  ThumbsUp,
  ThumbsDown,
  RotateCw,
  Paperclip,
  Check,
  Globe,
  Sparkles,
  FileText,
  Table2,
  Plus,
  Mic,
  Pause,
  Play,
  Crosshair,
} from 'lucide-react';
import { useBrowserStore } from '../../store/useBrowserStore';
import { useAgentStore } from '../../store/useAgentStore';
import { useVoiceDictation } from '../../hooks/useVoiceDictation';
import { ModelSelector } from '../common/ModelSelector';
import { OrbActionButton } from '../common/OrbActionButton';
import {
  cancelSubTask,
  executeGoal,
  pauseSubTask,
  resumeSubTask,
} from '../../services/agentApi';
import type { TabChatMessage, TaskRun } from '../../types/agent';
import { ConcurrentRunView } from './ConcurrentRunView';
import { TargetScopePicker } from './TargetScopePicker';
import './AIChatSidebar.css';

interface SourceItem {
  id: string;
  title: string;
  url?: string;
  favicon?: string;
  domain?: string;
}

interface MessageSection {
  title?: string;
  bullets?: string[];
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text?: string;
  runId?: string;
  targetLabel?: string;
  thoughtTime?: string;
  thoughtDetails?: string;
  sources?: SourceItem[];
  sections?: MessageSection[];
  timestamp?: string;
}

interface ChatSessionRecord {
  id: string;
  title: string;
  messages: ChatMessage[];
}

// Stylized bot state animation icon matching reference prompt diagram with subtle ambient aura
const BotStateIcon: React.FC<{ isRunning: boolean; isPaused: boolean }> = ({ isRunning }) => {
  return (
    <div className={`bot-state-icon-container ${isRunning ? 'is-running' : ''}`}>
      {/* Soft ambient breathing aura behind icon - zero harsh glow or drop-shadow filters */}
      <span className="bot-state-aura" aria-hidden="true" />
      <svg
        width="20"
        height="15"
        viewBox="0 0 24 18"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="bot-state-svg"
      >
        {/* Outer stylized eye contour */}
        <path
          d="M2 9C4.5 4.5 8 2 12 2C16 2 19.5 4.5 22 9C19.5 13.5 16 16 12 16C8 16 4.5 13.5 2 9Z"
          stroke="var(--attention)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Inner pupil circle with subtle organic breathing */}
        <circle cx="12" cy="9" r="3" fill="var(--attention)" className="bot-state-pupil" />
        {/* Top-right sparkle star */}
        <path
          d="M19 1.5L19.6 3.4L21.5 4L19.6 4.6L19 6.5L18.4 4.6L16.5 4L18.4 3.4L19 1.5Z"
          fill="var(--attention)"
          className="bot-state-sparkle"
        />
      </svg>
    </div>
  );
};

export const AIChatSidebar: React.FC = () => {
  const {
    tabs,
    activeTabId,
    openTab,
    toggleAIChatSidebar,
    setActivePage,
    selectedModel,
    setSelectedModel,
  } = useBrowserStore();
  const {
    runs,
    spaces,
    activeSpaceId,
    selectedElementTarget,
    setSelectedElementTarget,
    setActiveRunId,
    tabChats,
    setTabChatThread,
  } = useAgentStore();
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const currentTabId = activeTab?.id || 'tab-1';
  const tabThread = tabChats[currentTabId];
  const activeSpace = spaces.find((sp) => sp.id === activeSpaceId) || spaces[0];

  const [input, setInput] = useState('');
  const [activeRunningPrompt, setActiveRunningPrompt] = useState<string>('');
  const [showContextPicker, setShowContextPicker] = useState(false);
  const [showSessionsMenu, setShowSessionsMenu] = useState(false);
  const [sessions, setSessions] = useState<ChatSessionRecord[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => `session-${Date.now()}`);
  const [expandedThoughtId, setExpandedThoughtId] = useState<string | null>(null);

  const defaultTabContext =
    activeTab?.title && activeTab.title !== 'New Tab' ? activeTab.title : 'Active Tab';
  const isCustomContext = tabThread?.isCustomContext ?? false;
  const contextName = isCustomContext ? tabThread?.contextName || defaultTabContext : defaultTabContext;
  const activeSidebarRunId = tabThread?.activeRunId ?? null;
  const messages: ChatMessage[] = (tabThread?.messages as ChatMessage[]) || [];

  const setIsCustomContext = (val: boolean) => {
    setTabChatThread(currentTabId, (prev) => ({
      ...prev,
      isCustomContext: val,
      updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }));
  };

  const setContextName = (name: string) => {
    setTabChatThread(currentTabId, (prev) => ({
      ...prev,
      contextName: name,
      updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }));
  };

  const setActiveSidebarRunId = (runId: string | null) => {
    setTabChatThread(currentTabId, (prev) => ({
      ...prev,
      activeRunId: runId,
      updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }));
  };

  const setMessages = (updater: ChatMessage[] | ((prev: ChatMessage[]) => ChatMessage[])) => {
    setTabChatThread(currentTabId, (prev) => {
      const prevMsgs = (prev.messages as ChatMessage[]) || [];
      const nextMsgs = typeof updater === 'function' ? updater(prevMsgs) : updater;
      return {
        ...prev,
        messages: nextMsgs as TabChatMessage[],
        updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
    });
  };
  const [expandedResultsId, setExpandedResultsId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, 'up' | 'down'>>({});
  const [hoveredThumbsUp, setHoveredThumbsUp] = useState<string | null>(null);
  const [attachedFiles, setAttachedFiles] = useState<string[]>([]);
  const [isSelectingElement, setIsSelectingElement] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const contextPickerRef = useRef<HTMLDivElement>(null);
  const sessionsMenuRef = useRef<HTMLDivElement>(null);

  const { isListening, toggleListening: toggleVoiceInput } = useVoiceDictation({
    onTranscript: (transcript) =>
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript)),
    fallbackText: "Show me who's using the keyword in H1, and sort by page load time descending",
  });

  const activeRun = runs.find((r) => r.id === activeSidebarRunId) || null;
  const isRunBusy =
    activeRun?.status === 'running' ||
    activeRun?.status === 'planning' ||
    activeRun?.status === 'waiting_hitl';
  const agentStatus: 'idle' | 'running' | 'paused' =
    activeRun?.status === 'paused' ? 'paused' : isRunBusy ? 'running' : 'idle';
  const runningSubTasksCount =
    activeRun?.subTasks.filter(
      (s) => s.phase === 'planner' || s.phase === 'browser' || s.phase === 'critique' || s.phase === 'recovery'
    ).length || 0;

  // Auto-scroll on new messages or run updates
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeRun?.status]);

  useEffect(() => {
    const timer = setTimeout(() => textareaRef.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, []);

  // Sync active tab into context name when not manually overridden (and clear running indicator on tab switch)
  useEffect(() => {
    setActiveRunningPrompt('');
    if (!isCustomContext && activeTab?.title && activeTab.title !== 'New Tab') {
      setTabChatThread(currentTabId, (prev) =>
        prev.contextName === activeTab.title
          ? prev
          : { ...prev, contextName: activeTab.title }
      );
    }
  }, [currentTabId, activeTab?.title, isCustomContext]);

  // Close context picker & sessions dropdown on outside click or Escape
  useEffect(() => {
    if (!showContextPicker && !showSessionsMenu) return;

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        showContextPicker &&
        contextPickerRef.current &&
        !contextPickerRef.current.contains(target) &&
        !target.closest('.prompt-context-row')
      ) {
        setShowContextPicker(false);
      }
      if (
        showSessionsMenu &&
        sessionsMenuRef.current &&
        !sessionsMenuRef.current.contains(target) &&
        !target.closest('.clean-chat-title-btn')
      ) {
        setShowSessionsMenu(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowContextPicker(false);
        setShowSessionsMenu(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showContextPicker, showSessionsMenu]);

  const buildSourcesFromTabs = (effectiveContext: string): SourceItem[] => {
    const realSources: SourceItem[] = tabs
      .filter((t) => Boolean(t.url || t.title))
      .map((t) => {
        let domain = '';
        try {
          if (t.url) domain = new URL(t.url).hostname.replace(/^www\./, '');
        } catch {
          // ignore
        }
        return {
          id: t.id,
          title: t.title || t.url || 'Tab',
          url: t.url,
          favicon: t.favicon,
          domain: domain || 'workspace',
        };
      });

    if (realSources.length === 0) {
      realSources.push({
        id: 'workspace-ctx',
        title: activeTab?.title || effectiveContext || 'Active Session',
        domain: 'carule',
      });
    }
    return realSources;
  };

  // Clear activeRunningPrompt when active run completes
  useEffect(() => {
    if (
      activeRun &&
      (activeRun.status === 'completed' ||
        activeRun.status === 'failed' ||
        activeRun.status === 'cancelled')
    ) {
      setActiveRunningPrompt('');
    }
  }, [activeRun]);

  const launchGoalRun = async (
    query: string,
    effectiveContext: string,
    forceBrowserExecution = false
  ) => {
    const targetSummary = selectedElementTarget
      ? `${selectedElementTarget.label} (${selectedElementTarget.mmid})`
      : undefined;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: query,
      targetLabel: targetSummary,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const runSources = buildSourcesFromTabs(effectiveContext);
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setActiveRunningPrompt(query);
    setAttachedFiles([]);
    setShowContextPicker(false);
    setIsSelectingElement(false);

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    const goalWithTarget = selectedElementTarget
      ? `${query} [Target: ${selectedElementTarget.label} ${selectedElementTarget.selector}]`
      : query;

    await executeGoal(goalWithTarget, {
      model: selectedModel,
      forceBrowserExecution,
      onRunStarted: (run: TaskRun) => {
        setActiveSidebarRunId(run.id);
        setMessages((prev) => [
          ...prev,
          {
            id: `assistant-${run.id}`,
            role: 'assistant',
            runId: run.id,
            thoughtTime:
              run.intent === 'fast_qa'
                ? 'Fast Q&A route'
                : run.intent === 'navigate'
                ? 'Direct URL route'
                : `Decomposed into ${run.subTasks.length} isolated contexts`,
            thoughtDetails: run.intentReason,
            sources: runSources,
            timestamp: run.createdAt,
          },
        ]);
      },
    });
  };

  const handleSend = (textOverride?: string, customContextOverride?: string) => {
    const query = (textOverride || input).trim();
    if (!query) return;

    const effectiveContext = customContextOverride || contextName || activeTab?.title || 'Active Tab';
    if (customContextOverride) {
      setContextName(customContextOverride);
      setIsCustomContext(true);
    }

    void launchGoalRun(query, effectiveContext, false);
  };

  // Cancel all remaining subtasks in the current run
  const handleStop = () => {
    if (activeRun) {
      activeRun.subTasks
        .filter(
          (s) =>
            s.phase === 'planner' ||
            s.phase === 'browser' ||
            s.phase === 'critique' ||
            s.phase === 'recovery' ||
            s.phase === 'paused' ||
            s.phase === 'waiting_hitl'
        )
        .forEach((s) => cancelSubTask(activeRun.id, s.id));
    }
    setActiveRunningPrompt('');
  };

  // Pause / Resume all active subtasks of the current run
  const togglePause = () => {
    if (!activeRun) return;
    if (agentStatus === 'running') {
      activeRun.subTasks
        .filter(
          (s) =>
            s.phase === 'planner' ||
            s.phase === 'browser' ||
            s.phase === 'critique' ||
            s.phase === 'recovery'
        )
        .forEach((s) => pauseSubTask(activeRun.id, s.id));
    } else if (agentStatus === 'paused') {
      activeRun.subTasks
        .filter((s) => s.phase === 'paused')
        .forEach((s) => resumeSubTask(activeRun.id, s.id));
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleCopy = (msgId: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(msgId);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleFeedback = (msgId: string, type: 'up' | 'down') => {
    setFeedback((prev) => ({
      ...prev,
      [msgId]: prev[msgId] === type ? undefined! : type,
    }));
  };

  const saveCurrentSessionSnapshot = (msgs: ChatMessage[]) => {
    if (msgs.length === 0) return;
    const firstUser = msgs.find((m) => m.role === 'user')?.text || 'Conversation';
    const title = firstUser.length > 28 ? `${firstUser.slice(0, 26)}...` : firstUser;
    setSessions((prev) => {
      const filtered = prev.filter((s) => s.id !== activeSessionId);
      return [{ id: activeSessionId, title, messages: msgs }, ...filtered].slice(0, 12);
    });
  };

  const handleNewChat = () => {
    saveCurrentSessionSnapshot(messages);
    handleStop();
    setActiveSessionId(`session-${Date.now()}`);
    setActiveSidebarRunId(null);
    setMessages([]);
    setInput('');
    setActiveRunningPrompt('');
    setAttachedFiles([]);
    setExpandedThoughtId(null);
    setExpandedResultsId(null);
    setShowSessionsMenu(false);
    setIsCustomContext(false);
    setContextName(activeTab?.title && activeTab.title !== 'New Tab' ? activeTab.title : 'Active Tab');
  };

  const handleSelectSession = (session: ChatSessionRecord) => {
    saveCurrentSessionSnapshot(messages);
    handleStop();
    setActiveSessionId(session.id);
    setActiveSidebarRunId(null);
    setMessages(session.messages);
    setShowSessionsMenu(false);
  };

  const handleSelectSyncedRun = (run: TaskRun) => {
    saveCurrentSessionSnapshot(messages);
    setActiveRunId(run.id);
    setActiveSidebarRunId(run.id);
    setActiveSessionId(`run-view-${run.id}`);
    setMessages([
      {
        id: `user-${run.id}`,
        role: 'user',
        text: run.goal,
        timestamp: run.createdAt,
      },
      {
        id: `assistant-${run.id}`,
        role: 'assistant',
        runId: run.id,
        thoughtTime:
          run.intent === 'multi_task_web'
            ? `${run.subTasks.length} isolated contexts`
            : run.intent === 'navigate'
            ? 'Direct URL route'
            : 'Fast Q&A route',
        thoughtDetails: run.intentReason,
        sources: run.aggregatedResult?.citations.map((c, idx) => ({
          id: `${run.id}-cit-${idx}`,
          title: c.label,
          url: c.url,
          domain: (() => {
            try {
              return new URL(c.url).hostname.replace(/^www\./, '');
            } catch {
              return 'web';
            }
          })(),
        })),
        timestamp: run.createdAt,
      },
    ]);
    setShowSessionsMenu(false);
  };

  const handleOpenSubTaskUrl = (url: string, title?: string) => {
    openTab(url, title);
    setActivePage('single-browser');
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const names = Array.from(files).map((f) => f.name);
      setAttachedFiles((prev) => [...prev, ...names]);
    }
  };

  // Quick prompt recommendations showcasing Fast Q&A + Concurrent Multi-App Execution + Guardrails
  const quickPrompts: Array<{ label: string; query: string; context?: string }> = [
    {
      label: 'Multi-App: GitHub issues & Mail deadlines',
      query: 'Check GitHub issues and inspect Gmail inbox deadlines concurrently',
      context: 'Concurrent Workspace',
    },
    {
      label: 'Guardrail Demo: Submit form approval check',
      query: 'Update Google Sheets milestone row and submit form',
      context: 'Workspace HITL',
    },
    {
      label: `Summarize ${contextName}`,
      query: `Provide a detailed summary of ${contextName} and highlight core takeaways.`,
      context: contextName,
    },
    {
      label: 'Fast Q&A: What is HTTP 429?',
      query: 'What does HTTP 429 Too Many Requests mean and how should clients retry?',
      context: 'Fast Knowledge',
    },
  ];

  // Highlight parameter tokens (e.g. "descending", "ascending") inside the prompt matching the reference design
  const renderHighlightedPrompt = (text: string) => {
    if (!text) return null;
    const targetTokens = ['descending', 'ascending'];
    const regex = new RegExp(`(\\b(?:${targetTokens.join('|')})\\b)`, 'gi');
    const parts = text.split(regex);
    return parts.map((part, index) => {
      if (targetTokens.some((t) => t.toLowerCase() === part.toLowerCase())) {
        return (
          <span key={index} className="prompt-token-pill">
            {part}
          </span>
        );
      }
      return <React.Fragment key={index}>{part}</React.Fragment>;
    });
  };

  const activeSessionTitle =
    messages.find((m) => m.role === 'user')?.text?.slice(0, 22) || 'New AI Chat';

  return (
    <motion.aside
      className="ai-chat-sidebar-wrapper"
      initial={{ width: 0, opacity: 0 }}
      animate={{ width: 'auto', opacity: 1 }}
      exit={{ width: 0, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 30 }}
      aria-label="Agentic Chat Drawer"
    >
      <motion.div
        className="ai-chat-sidebar-card clean-chat-theme"
        initial={{ x: 60, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 60, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 30 }}
      >
        {/* 1. Header Bar: Session Switcher dropdown + Right Actions */}
        <div className="clean-chat-header">
          <div className="clean-header-session-wrap">
            <button
              type="button"
              className="clean-chat-title-btn"
              onClick={() => setShowSessionsMenu((prev) => !prev)}
              aria-expanded={showSessionsMenu}
              aria-haspopup="menu"
              title="Switch chat session"
              aria-label="Chat Sessions"
            >
              <span className="clean-title-text">{activeSessionTitle}</span>
              <ChevronDown size={12} strokeWidth={2.4} className="clean-chevron-down" />
            </button>

            <AnimatePresence>
              {showSessionsMenu && (
                <motion.div
                  ref={sessionsMenuRef}
                  className="clean-sessions-dropdown"
                  role="menu"
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="clean-session-item is-active"
                    onClick={() => setShowSessionsMenu(false)}
                  >
                    <span className="clean-session-item-title">{activeSessionTitle}</span>
                    <span className="clean-session-item-count">{messages.length} msgs</span>
                  </button>
                  {sessions
                    .filter((s) => s.id !== activeSessionId)
                    .map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        role="menuitem"
                        className="clean-session-item"
                        onClick={() => handleSelectSession(s)}
                      >
                        <span className="clean-session-item-title">{s.title}</span>
                        <span className="clean-session-item-count">{s.messages.length} msgs</span>
                      </button>
                    ))}
                  {runs.length > 0 && (
                    <>
                      <div className="clean-session-divider">Synced Agent Runs</div>
                      {runs.slice(0, 6).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          role="menuitem"
                          className={`clean-session-item ${activeSidebarRunId === r.id ? 'is-active' : ''}`}
                          onClick={() => handleSelectSyncedRun(r)}
                        >
                          <span className="clean-session-item-title">{r.goal}</span>
                          <span className="clean-session-item-count">
                            {r.intent === 'multi_task_web' ? `${r.subTasks.length} ctx` : r.intent}
                          </span>
                        </button>
                      ))}
                    </>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="clean-session-item"
                    onClick={handleNewChat}
                  >
                    <span className="clean-session-item-title">+ Start new session</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="clean-header-actions">
            {activeSpace && (
              <span className="clean-space-pill" title={`Session space: ${activeSpace.partition}`}>
                {activeSpace.name}
              </span>
            )}
            <button
              type="button"
              className="clean-header-icon-btn"
              onClick={handleNewChat}
              title="New Chat"
              aria-label="New Chat"
            >
              <SquarePen size={14} strokeWidth={1.8} />
            </button>

            <button
              type="button"
              className="clean-header-icon-btn"
              onClick={() => setActivePage('multi-browser')}
              title="Open Split View"
              aria-label="Open Split View"
            >
              <Columns2 size={14} strokeWidth={1.8} />
            </button>

            <button
              type="button"
              className="clean-header-icon-btn clean-close-btn"
              onClick={toggleAIChatSidebar}
              title="Close Chat"
              aria-label="Close Chat"
            >
              <X size={14} strokeWidth={1.9} />
            </button>
          </div>
        </div>

        {/* 2. Messages Thread */}
        <div className="clean-chat-thread">
          {/* Welcome / Empty State when conversation is fresh */}
          {messages.length === 0 && (
            <div className="clean-empty-state">
              <div className="clean-empty-icon-wrap">
                <Sparkles size={18} className="text-[var(--text-2)]" />
              </div>
              <h2 className="clean-empty-title">What would you like to explore?</h2>
              <p className="clean-empty-subtitle">
                Context is linked to <strong>{contextName}</strong>. Ask anything or pick a quick prompt:
              </p>

              <div className="clean-empty-prompt-chips">
                {quickPrompts.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="clean-empty-chip-btn"
                    onClick={() => handleSend(item.query, item.context)}
                  >
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Render Active Conversation */}
          {messages.map((m) => {
            if (m.role === 'user') {
              return (
                <div key={m.id} className="clean-user-row">
                  <div className="clean-user-bubble">
                    {m.targetLabel && (
                      <div className="clean-user-target-tag">
                        <Crosshair size={10} />
                        <span>{m.targetLabel}</span>
                      </div>
                    )}
                    <p className="clean-user-text">{m.text}</p>
                  </div>
                </div>
              );
            }

            // Assistant Message
            const isThoughtOpen = expandedThoughtId === m.id;
            const isResultsOpen = expandedResultsId === m.id;
            const currentFeedback = feedback[m.id];
            const isCopied = copiedId === m.id;
            const sources = m.sources || [];
            const linkedRun = m.runId ? runs.find((r) => r.id === m.runId) : undefined;

            return (
              <div key={m.id} className="clean-assistant-block">
                {/* Header Meta Bar: Clean Horizontal Row for Thoughts & Sources */}
                {(m.thoughtTime || sources.length > 0) && (
                  <div className="clean-meta-header-row">
                    {/* Thought Accordion */}
                    {m.thoughtTime && (
                      <div className="clean-meta-accordion-wrap">
                        <button
                          type="button"
                          className="clean-thought-row"
                          onClick={() => setExpandedThoughtId(isThoughtOpen ? null : m.id)}
                        >
                          <Lightbulb size={13} strokeWidth={1.8} className="clean-meta-icon" />
                          <span className="clean-meta-label">{m.thoughtTime}</span>
                          <ChevronRight
                            size={11}
                            strokeWidth={2.2}
                            className={`clean-meta-arrow ${isThoughtOpen ? 'is-open' : ''}`}
                          />
                        </button>

                        <AnimatePresence>
                          {isThoughtOpen && m.thoughtDetails && (
                            <motion.div
                              className="clean-thought-details"
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.18 }}
                            >
                              <p>{m.thoughtDetails}</p>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}

                    {/* Results / Sources Accordion */}
                    {sources.length > 0 && (
                      <div className="clean-meta-accordion-wrap">
                        <button
                          type="button"
                          className="clean-results-row"
                          onClick={() => setExpandedResultsId(isResultsOpen ? null : m.id)}
                        >
                          <Search size={13} strokeWidth={1.8} className="clean-meta-icon" />
                          <span className="clean-meta-label">{sources.length} sources</span>

                          {/* Dynamic Source Badges */}
                          <div className="clean-source-badges">
                            {sources.slice(0, 2).map((s, idx) => (
                              <span
                                key={s.id || idx}
                                className={`clean-badge-source-chip ${idx > 0 ? 'is-stacked' : ''}`}
                                title={s.title}
                              >
                                {s.favicon ? (
                                  <img src={s.favicon} alt="" className="clean-badge-img" />
                                ) : (
                                  <Globe size={9} className="text-[var(--text-3)]" />
                                )}
                              </span>
                            ))}
                            {sources.length > 2 && (
                              <span className="clean-badge-count-pill" title={`${sources.length} sources total`}>
                                <span className="clean-badge-count-text">+{sources.length - 2}</span>
                              </span>
                            )}
                          </div>

                          <ChevronRight
                            size={11}
                            strokeWidth={2.2}
                            className={`clean-meta-arrow ${isResultsOpen ? 'is-open' : ''}`}
                          />
                        </button>

                        <AnimatePresence>
                          {isResultsOpen && (
                            <motion.div
                              className="clean-results-details"
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.18 }}
                            >
                              {sources.map((s) => (
                                <div key={s.id} className="clean-result-item" title={s.url || s.title}>
                                  <div className="clean-result-item-left">
                                    {s.favicon ? (
                                      <img src={s.favicon} alt="" className="clean-result-favicon" />
                                    ) : (
                                      <Globe size={11} className="text-[var(--text-3)] shrink-0" />
                                    )}
                                    <span className="clean-result-title">{s.title}</span>
                                  </div>
                                  <span className="clean-result-domain">{s.domain}</span>
                                </div>
                              ))}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>
                )}

                {/* Live Multi-Agent Concurrent Task View & Aggregated Synthesis */}
                {linkedRun && (
                  <ConcurrentRunView
                    run={linkedRun}
                    onOpenUrl={handleOpenSubTaskUrl}
                    onOpenSplitView={() => {
                      setActiveRunId(linkedRun.id);
                      setActivePage('multi-browser');
                    }}
                    onOpenConsole={() => {
                      setActiveRunId(linkedRun.id);
                      setActivePage('ai-chat');
                    }}
                    onVerifyLive={(goal) =>
                      void launchGoalRun(goal, contextName || 'Live Browser Verification', true)
                    }
                  />
                )}

                {/* Legacy Assistant Prose */}
                {m.text && <p className="clean-assistant-intro">{m.text}</p>}

                {/* Structured Sections */}
                {m.sections &&
                  m.sections.map((sec, secIdx) => (
                    <div key={secIdx} className="clean-section-block">
                      {sec.title && <h3 className="clean-section-title">{sec.title}</h3>}
                      {sec.bullets && (
                        <ul className="clean-section-bullets">
                          {sec.bullets.map((bText, bIdx) => (
                            <li key={bIdx} className="clean-bullet-item">
                              <span className="clean-bullet-dot">•</span>
                              <span className="clean-bullet-content">{bText}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}

                {/* Bottom Action Bar */}
                <div className="clean-action-bar">
                  <button
                    type="button"
                    className="clean-action-icon-btn"
                    onClick={() => {
                      const fullText = linkedRun?.aggregatedResult?.markdown || [
                        m.text,
                        ...(m.sections || []).map(
                          (s) => `${s.title}\n${(s.bullets || []).map((b) => `- ${b}`).join('\n')}`
                        ),
                      ]
                        .filter(Boolean)
                        .join('\n\n');
                      handleCopy(m.id, fullText);
                    }}
                    title={isCopied ? 'Copied!' : 'Copy response'}
                    aria-label={isCopied ? 'Copied' : 'Copy response'}
                  >
                    {isCopied ? <Check size={12} className="text-[var(--text)]" /> : <Copy size={12} strokeWidth={1.8} />}
                  </button>

                  {/* Thumbs Up with Floating "Share feedback" Tooltip */}
                  <div
                    className="clean-action-tooltip-anchor"
                    onMouseEnter={() => setHoveredThumbsUp(m.id)}
                    onMouseLeave={() => setHoveredThumbsUp(null)}
                  >
                    <button
                      type="button"
                      className={`clean-action-icon-btn ${currentFeedback === 'up' ? 'active-feedback' : ''}`}
                      onClick={() => handleFeedback(m.id, 'up')}
                      title="Good response"
                    >
                      <ThumbsUp size={12} strokeWidth={1.8} />
                    </button>

                    <AnimatePresence>
                      {hoveredThumbsUp === m.id && (
                        <motion.div
                          className="clean-floating-tooltip"
                          initial={{ opacity: 0, y: 4, scale: 0.95 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.95 }}
                          transition={{ duration: 0.15 }}
                        >
                          Share feedback
                          <div className="clean-tooltip-arrow" />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  <button
                    type="button"
                    className={`clean-action-icon-btn ${currentFeedback === 'down' ? 'active-feedback' : ''}`}
                    onClick={() => handleFeedback(m.id, 'down')}
                    title="Poor response"
                  >
                    <ThumbsDown size={12} strokeWidth={1.8} />
                  </button>

                  <button
                    type="button"
                    className="clean-action-icon-btn"
                    onClick={() => {
                      const userQuery =
                        linkedRun?.goal ||
                        [...messages].reverse().find((msg: ChatMessage) => msg.role === 'user')?.text ||
                        'Regenerate response';
                      handleSend(userQuery);
                    }}
                    title="Regenerate response"
                  >
                    <RotateCw size={12} strokeWidth={1.8} />
                  </button>
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        {/* 3. Floating Prompt Design Input Bar (Matching Exact Reference Layout & Architecture) */}
        <div className="clean-composer-wrapper">
          <div
            className={`prompt-design-card ${
              agentStatus === 'running'
                ? 'is-running-card'
                : agentStatus === 'paused'
                ? 'is-paused-card'
                : 'is-idle-card'
            }`}
          >
            {/* Status Header Banner: Shown only when running or paused */}
            <AnimatePresence>
              {agentStatus !== 'idle' && (
                <motion.div
                  key="prompt-status-banner"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className={`prompt-status-banner ${agentStatus === 'paused' ? 'is-paused' : 'is-running'}`}
                >
                  <div className="prompt-status-left">
                    <BotStateIcon isRunning={agentStatus === 'running'} isPaused={agentStatus === 'paused'} />
                    <span className="prompt-status-text">
                      {activeRun?.status === 'waiting_hitl'
                        ? 'Waiting guardrail approval...'
                        : agentStatus === 'paused'
                        ? 'Paused'
                        : runningSubTasksCount > 1
                        ? `Running ${runningSubTasksCount} contexts...`
                        : 'Running ...'}
                    </span>
                  </div>

                  {activeRun?.status !== 'waiting_hitl' && (
                    <button
                      type="button"
                      className={`prompt-status-right-btn ${agentStatus === 'paused' ? 'is-paused' : ''}`}
                      onClick={togglePause}
                      title={agentStatus === 'paused' ? 'Resume execution' : 'Pause execution'}
                      aria-label="Toggle pause"
                    >
                      {agentStatus === 'running' ? (
                        <>
                          <Pause size={11} strokeWidth={2.2} />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play size={11} strokeWidth={2.2} />
                          <span>Resume</span>
                        </>
                      )}
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Inner Prompt Card Body */}
            <div className="prompt-card-body">
              {/* Context Row: Context Pill + Dashed Add Button */}
              <div className="prompt-context-row">
                <button
                  type="button"
                  className="prompt-context-pill"
                  onClick={() => setShowContextPicker((prev) => !prev)}
                  title={`Active context: ${contextName}`}
                >
                  {contextName.toLowerCase().includes('competitor') || contextName.toLowerCase().includes('table') ? (
                    <Table2 size={13} className="text-[var(--text-2)] shrink-0" strokeWidth={1.8} />
                  ) : (
                    <Globe size={13} className="text-[var(--text-2)] shrink-0" strokeWidth={1.8} />
                  )}
                  <span className="prompt-context-pill-text">{contextName}</span>
                </button>

                <button
                  type="button"
                  className="prompt-add-context-btn"
                  onClick={() => setShowContextPicker((prev) => !prev)}
                  title="Add more context sources"
                  aria-label="Add context"
                >
                  <Plus size={13} strokeWidth={2.2} />
                </button>
              </div>

              {/* Context Picker Dropdown */}
              <AnimatePresence>
                {showContextPicker && (
                  <motion.div
                    ref={contextPickerRef}
                    className="prompt-context-dropdown"
                    initial={{ opacity: 0, y: -4, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.98 }}
                    transition={{ duration: 0.15 }}
                  >
                    <div className="prompt-dropdown-header">Context Sources</div>
                    <button
                      type="button"
                      className={`prompt-dropdown-item ${contextName === 'Competitor Analysis' ? 'is-active' : ''}`}
                      onClick={() => {
                        setContextName('Competitor Analysis');
                        setIsCustomContext(true);
                        setShowContextPicker(false);
                      }}
                    >
                      <Table2 size={13} className="text-[var(--text-2)] shrink-0" />
                      <span>Competitor Analysis (Page Elements)</span>
                    </button>
                    <button
                      type="button"
                      className={`prompt-dropdown-item ${contextName === (activeTab?.title || 'Active Tab') ? 'is-active' : ''}`}
                      onClick={() => {
                        setContextName(activeTab?.title || 'Active Tab');
                        setIsCustomContext(true);
                        setShowContextPicker(false);
                      }}
                    >
                      <Globe size={13} className="text-[var(--text)] shrink-0" />
                      <span>Active Tab: {activeTab?.title || 'New Tab'}</span>
                    </button>
                    {tabs
                      .filter((t) => t.id !== activeTabId)
                      .map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          className={`prompt-dropdown-item ${contextName === (tab.title || tab.url) ? 'is-active' : ''}`}
                          onClick={() => {
                            setContextName(tab.title || tab.url || 'Tab');
                            setIsCustomContext(true);
                            setShowContextPicker(false);
                          }}
                        >
                          {tab.favicon ? (
                            <img src={tab.favicon} alt="" className="w-3.5 h-3.5 rounded-sm shrink-0" />
                          ) : (
                            <Globe size={13} className="text-[var(--text-2)] shrink-0" />
                          )}
                          <span>{tab.title || tab.url || 'Tab'}</span>
                        </button>
                      ))}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Target Scope Picker ([Edit] Grounding Mode) */}
              {isSelectingElement && (
                <TargetScopePicker
                  activeUrl={activeTab?.url || ''}
                  activeTitle={activeTab?.title || contextName}
                  currentTarget={selectedElementTarget}
                  onSelectTarget={(target) => {
                    setSelectedElementTarget(target);
                    textareaRef.current?.focus();
                  }}
                  onClose={() => setIsSelectingElement(false)}
                />
              )}

              {/* Attached Files & Target Scope Chips */}
              {(attachedFiles.length > 0 || selectedElementTarget) && (
                <div className="prompt-attached-chips-row">
                  {selectedElementTarget && (
                    <span className="prompt-target-chip">
                      <Crosshair size={11} className="shrink-0" />
                      <span className="prompt-file-chip-name">{selectedElementTarget.label}</span>
                      <code>{selectedElementTarget.mmid}</code>
                      <button
                        type="button"
                        className="prompt-file-chip-remove"
                        onClick={() => setSelectedElementTarget(null)}
                        aria-label="Remove target scope"
                      >
                        <X size={10} />
                      </button>
                    </span>
                  )}
                  {attachedFiles.map((fname, fidx) => (
                    <span key={fidx} className="prompt-file-chip">
                      <FileText size={11} className="text-[var(--text-2)] shrink-0" />
                      <span className="prompt-file-chip-name">{fname}</span>
                      <button
                        type="button"
                        className="prompt-file-chip-remove"
                        onClick={() => setAttachedFiles((prev) => prev.filter((_, idx) => idx !== fidx))}
                      >
                        <X size={10} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Prompt Text Input Area (Auto-expanding multi-line) */}
              <div className="prompt-textarea-row">
                {agentStatus !== 'idle' ? (
                  <div className="prompt-running-display">
                    <span className="prompt-running-cursor" aria-hidden="true" />
                    <span className="prompt-running-text">
                      {renderHighlightedPrompt(activeRunningPrompt || input)}
                    </span>
                  </div>
                ) : (
                  <textarea
                    ref={textareaRef}
                    rows={2}
                    className="prompt-textarea"
                    placeholder={
                      isSelectingElement
                        ? 'Describe what to edit, transform, or extract from this page...'
                        : 'Ask anything, investigate, or automate with AI...'
                    }
                    value={input}
                    onChange={handleInputChange}
                    onKeyDown={handleKeyDown}
                  />
                )}
              </div>

              {/* Hidden File Input for Attach */}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                style={{ display: 'none' }}
                onChange={handleFileSelect}
              />

              {/* Bottom Toolbar: Attach + Edit + Premium Model Select Dropdown + Voice + Send/Stop */}
              <div className="prompt-bottom-toolbar">
                <div className="prompt-tools-left">
                  {/* Attach Button */}
                  <button
                    type="button"
                    className="prompt-tool-pill-btn"
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach documents"
                    aria-label="Attach documents"
                  >
                    <Paperclip size={12.5} strokeWidth={1.9} />
                    <span>Attach</span>
                  </button>

                  {/* Select element for contextual edit Button */}
                  <button
                    type="button"
                    className={`prompt-tool-pill-btn ${isSelectingElement ? 'is-active-tool' : ''}`}
                    aria-pressed={isSelectingElement}
                    onClick={() => {
                      setIsSelectingElement((prev) => !prev);
                      textareaRef.current?.focus();
                    }}
                    title="Toggle contextual page edit mode"
                    aria-label="Toggle contextual page edit mode"
                  >
                    <Crosshair size={12.5} strokeWidth={1.9} />
                    <span>Edit</span>
                  </button>

                  {/* Shared Model Selector with Radix Detail Menu */}
                  <ModelSelector
                    variant="radix"
                    value={selectedModel}
                    onChange={setSelectedModel}
                    ariaLabel="Select Intelligence Model"
                  />
                </div>

                <div className="prompt-tools-right">
                  {/* Voice Input */}
                  <button
                    type="button"
                    className={`saas-ghost-icon-btn ${isListening ? 'is-listening' : ''}`}
                    onClick={toggleVoiceInput}
                    title={isListening ? 'Listening... click to stop' : 'Voice input'}
                    aria-label="Voice input"
                  >
                    <Mic size={14} strokeWidth={1.8} />
                  </button>

                  {/* Shared 2.5D Send / Stop Orb Button */}
                  <OrbActionButton
                    mode={agentStatus !== 'idle' ? 'stop' : 'send'}
                    size="sm"
                    type="button"
                    onClick={() => {
                      if (agentStatus !== 'idle') {
                        handleStop();
                      } else if (input.trim()) {
                        handleSend();
                      }
                    }}
                    title={agentStatus !== 'idle' ? 'Stop execution' : 'Send prompt'}
                    ariaLabel={agentStatus !== 'idle' ? 'Stop execution' : 'Send prompt'}
                    disabled={agentStatus === 'idle' && !input.trim()}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.aside>
  );
};

export default AIChatSidebar;
