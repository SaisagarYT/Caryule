import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronDown,
  SquarePen,
  X,
  ArrowUpRight,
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
  Cpu,
  FileText,
  Mic,
  Pause,
  Play,
  Plus,
  Pencil,
  Trash2,
} from '../common/AppPixelIcon';
import { useBrowserStore } from '../../store/useBrowserStore';
import { useAgentStore } from '../../store/useAgentStore';
import { useVoiceDictation } from '../../hooks/useVoiceDictation';
import { ModelSelector } from '../common/ModelSelector';
import { PixelIcon } from '../common/PixelIcon';
import { SaaSComposer } from '../common/SaaSComposer';
import {
  cancelRun,
  executeGoal,
  pauseRun,
  resumeRun,
} from '../../services/agentApi';
import type { TabChatMessage, TaskRun } from '../../types/agent';
import { ConcurrentRunView } from './ConcurrentRunView';
import { MarkdownView } from '../common/MarkdownView';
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
  const [composerMode, setComposerMode] = useState<'ask' | 'think' | 'act'>('ask');
  const [sessions, setSessions] = useState<ChatSessionRecord[]>([]);
  const [sessionSearch, setSessionSearch] = useState('');
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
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
  const [attachedFiles, setAttachedFiles] = useState<Array<{ name: string; content: string }>>([]);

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

  // Refocus textarea cleanly when an active run finishes so the user never has to re-click
  useEffect(() => {
    if (
      activeRun &&
      (activeRun.status === 'completed' ||
        activeRun.status === 'failed' ||
        activeRun.status === 'cancelled')
    ) {
      setActiveRunningPrompt('');
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [activeRun]);

  const launchGoalRun = async (
    query: string,
    effectiveContext: string,
    forceBrowserExecution = false
  ) => {
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const attachedContext =
      attachedFiles.length > 0
        ? attachedFiles
            .map((f) => `### Attached File: ${f.name}\n${f.content}`)
            .join('\n\n')
        : undefined;

    const runSources = buildSourcesFromTabs(effectiveContext);
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setActiveRunningPrompt(query);
    setAttachedFiles([]);
    setShowContextPicker(false);

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    await executeGoal(query, {
      model: selectedModel,
      forceBrowserExecution,
      reasoningMode: composerMode,
      attachedContext,
      onRunStarted: (run: TaskRun) => {
        setActiveSidebarRunId(run.id);
        const isMulti = run.intent === 'multi_task_web';
        const nextMsg: ChatMessage = {
          id: `assistant-${run.id}`,
          role: 'assistant',
          runId: run.id,
          thoughtTime: isMulti
            ? `Decomposed into ${run.subTasks.length} isolated ${run.subTasks.length === 1 ? 'context' : 'contexts'}`
            : undefined,
          thoughtDetails: isMulti ? run.intentReason : undefined,
          sources: isMulti ? runSources : [],
          timestamp: run.createdAt,
        };
        setMessages((prev) => {
          const existingIdx = prev.findIndex(
            (m) => m.id === nextMsg.id || (m.role === 'assistant' && m.runId === run.id)
          );
          if (existingIdx !== -1) {
            const copy = [...prev];
            copy[existingIdx] = { ...copy[existingIdx], ...nextMsg };
            return copy;
          }
          return [...prev, nextMsg];
        });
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

    void launchGoalRun(query, effectiveContext, composerMode === 'act');
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  // Cancel all remaining subtasks or active single-tab run
  const handleStop = () => {
    if (activeRun) {
      cancelRun(activeRun.id);
    }
    setActiveRunningPrompt('');
  };

  // Pause / Resume active run (works for both multi-worker and single-tab action loops)
  const togglePause = () => {
    if (!activeRun) return;
    if (agentStatus === 'running') {
      pauseRun(activeRun.id);
    } else if (agentStatus === 'paused') {
      resumeRun(activeRun.id);
    }
  };

  const handleInputChange = (nextValue: string, target: HTMLTextAreaElement) => {
    setInput(nextValue);
    target.style.height = 'auto';
    target.style.height = `${Math.min(target.scrollHeight, 120)}px`;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (e.repeat || e.nativeEvent.isComposing) return;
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
    setSessionSearch('');
  };

  const handleDeleteSession = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    if (renamingSessionId === sessionId) {
      setRenamingSessionId(null);
      setRenameDraft('');
    }
    if (activeSessionId === sessionId) {
      handleNewChat();
    }
  };

  const handleStartRename = (e: React.MouseEvent, sessionId: string, currentTitle: string) => {
    e.stopPropagation();
    setRenamingSessionId(sessionId);
    setRenameDraft(currentTitle);
  };

  const handleCommitRename = (sessionId: string) => {
    const clean = renameDraft.trim();
    if (clean) {
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, title: clean } : s))
      );
    }
    setRenamingSessionId(null);
    setRenameDraft('');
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
            ? `${run.subTasks.length} isolated ${run.subTasks.length === 1 ? 'context' : 'contexts'}`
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

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const parsed: Array<{ name: string; content: string }> = [];
    for (const file of Array.from(files)) {
      const isTextLike =
        file.type.startsWith('text/') ||
        /\.(txt|md|markdown|json|csv|tsv|xml|yaml|yml|log|js|mjs|cjs|ts|tsx|jsx|py|html|css|sql)$/i.test(
          file.name
        );
      if (isTextLike) {
        try {
          const raw = await file.text();
          parsed.push({
            name: file.name,
            content: raw.slice(0, 12000),
          });
        } catch {
          parsed.push({
            name: file.name,
            content: `[Unable to read file text: ${file.name}]`,
          });
        }
      } else {
        const kb = Math.max(1, Math.round(file.size / 1024));
        parsed.push({
          name: file.name,
          content: `[Binary attachment: ${file.name} (${file.type || 'unknown'}, ${kb} KB)]`,
        });
      }
    }

    setAttachedFiles((prev) => [...prev, ...parsed]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Quick prompt recommendations showcasing Page Summary + Concurrent Multi-App Execution + Guardrails
  const quickPrompts: Array<{ label: string; query: string; context?: string }> = [
    {
      label: `Summarize ${contextName}`,
      query: `Provide a concise summary of ${contextName} and highlight key takeaways.`,
      context: contextName,
    },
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

  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('carule-sidechat-width'));
      if (Number.isFinite(saved) && saved >= 280 && saved <= 680) return saved;
    } catch {
      // ignore storage errors
    }
    return 340;
  });
  const [isResizing, setIsResizing] = useState(false);

  const clampSidebarWidth = (next: number) => {
    const maxAllowed = Math.min(
      680,
      typeof window !== 'undefined' ? Math.max(320, window.innerWidth - 340) : 680
    );
    return Math.round(Math.max(280, Math.min(maxAllowed, next)));
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    setIsResizing(true);
    let latestWidth = startWidth;

    const onPointerMove = (moveEv: PointerEvent) => {
      latestWidth = clampSidebarWidth(startWidth + (startX - moveEv.clientX));
      setSidebarWidth(latestWidth);
    };

    const finishResize = () => {
      setIsResizing(false);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishResize);
      window.removeEventListener('pointercancel', finishResize);
      try {
        localStorage.setItem('carule-sidechat-width', String(latestWidth));
      } catch {
        // ignore storage errors
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishResize);
    window.addEventListener('pointercancel', finishResize);
  };

  return (
    <motion.aside
      className="ai-chat-sidebar-wrapper"
      initial={{ width: 0, opacity: 0 }}
      animate={{ width: sidebarWidth + 12, opacity: 1 }}
      exit={{ width: 0, opacity: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      aria-label="Agentic Chat Drawer"
    >
      {isResizing && <div className="ai-sidebar-drag-overlay" aria-hidden="true" />}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidechat width"
        aria-valuenow={sidebarWidth}
        aria-valuemin={280}
        aria-valuemax={680}
        tabIndex={0}
        title="Drag to resize · Double-click to reset"
        className={`ai-sidebar-resize-handle ${isResizing ? 'is-dragging' : ''}`}
        onPointerDown={handleResizePointerDown}
        onDoubleClick={() => {
          setSidebarWidth(340);
          try {
            localStorage.setItem('carule-sidechat-width', '340');
          } catch {
            // ignore
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            const next = clampSidebarWidth(sidebarWidth + 24);
            setSidebarWidth(next);
            localStorage.setItem('carule-sidechat-width', String(next));
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            const next = clampSidebarWidth(sidebarWidth - 24);
            setSidebarWidth(next);
            localStorage.setItem('carule-sidechat-width', String(next));
          }
        }}
      />
      <motion.div
        className="ai-chat-sidebar-card clean-chat-theme"
        style={{ width: sidebarWidth, minWidth: sidebarWidth }}
        initial={{ x: 24, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 24, opacity: 0 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* 1. Header Bar: Session Switcher dropdown + Right Actions */}
        <div className="clean-chat-header">
          <div className="clean-header-session-wrap">
            <button
              type="button"
              className="clean-chat-title-btn"
              onClick={() => {
                setShowSessionsMenu((prev) => {
                  const next = !prev;
                  if (!next) {
                    setSessionSearch('');
                    setRenamingSessionId(null);
                  }
                  return next;
                });
              }}
              aria-expanded={showSessionsMenu}
              aria-haspopup="menu"
              title={activeSpace ? `Switch chat session · Space: ${activeSpace.name}` : 'Switch chat session'}
              aria-label="Chat Sessions"
            >
              <span className="clean-title-text">{activeSessionTitle}</span>
              <ChevronDown size={12} strokeWidth={2.4} className="clean-chevron-down" />
            </button>

            <AnimatePresence>
              {showSessionsMenu && (() => {
                const q = sessionSearch.trim().toLowerCase();
                const otherSessions = sessions.filter(
                  (s) => s.id !== activeSessionId && (!q || s.title.toLowerCase().includes(q))
                );
                const matchesActive = !q || activeSessionTitle.toLowerCase().includes(q);

                return (
                  <motion.div
                    ref={sessionsMenuRef}
                    className="clean-sessions-dropdown"
                    role="menu"
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -5, scale: 0.98 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <div className="clean-session-search-wrap">
                      <Search size={12} className="clean-session-search-icon" aria-hidden="true" />
                      <input
                        type="text"
                        className="clean-session-search-input"
                        placeholder="Search chats…"
                        aria-label="Search chats"
                        value={sessionSearch}
                        onChange={(e) => setSessionSearch(e.target.value)}
                      />
                    </div>

                    <div className="clean-sessions-scroll">
                      {matchesActive && (
                        <div className="clean-session-row is-active">
                          <button
                            type="button"
                            role="menuitem"
                            className="clean-session-item is-active"
                            onClick={() => setShowSessionsMenu(false)}
                          >
                            <Check size={12} strokeWidth={2.4} className="clean-session-check" aria-hidden="true" />
                            <span className="clean-session-item-title">{activeSessionTitle}</span>
                          </button>
                        </div>
                      )}

                      {otherSessions.map((s) => (
                        <div key={s.id} className="clean-session-row">
                          {renamingSessionId === s.id ? (
                            <input
                              type="text"
                              className="clean-session-rename-input"
                              value={renameDraft}
                              autoFocus
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleCommitRename(s.id);
                                if (e.key === 'Escape') {
                                  setRenamingSessionId(null);
                                  setRenameDraft('');
                                }
                              }}
                              onBlur={() => handleCommitRename(s.id)}
                            />
                          ) : (
                            <>
                              <button
                                type="button"
                                role="menuitem"
                                className="clean-session-item"
                                onClick={() => handleSelectSession(s)}
                              >
                                <span className="clean-session-item-title">{s.title}</span>
                              </button>
                              <div className="clean-session-row-actions">
                                <button
                                  type="button"
                                  className="clean-session-action-btn"
                                  title="Rename chat"
                                  aria-label={`Rename ${s.title}`}
                                  onClick={(e) => handleStartRename(e, s.id, s.title)}
                                >
                                  <Pencil size={11} />
                                </button>
                                <button
                                  type="button"
                                  className="clean-session-action-btn is-danger"
                                  title="Delete chat"
                                  aria-label={`Delete ${s.title}`}
                                  onClick={(e) => handleDeleteSession(e, s.id)}
                                >
                                  <Trash2 size={11} />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      ))}

                      {!matchesActive && otherSessions.length === 0 && (
                        <div className="clean-session-empty">No matching chats</div>
                      )}
                    </div>

                    <div className="clean-session-footer">
                      <button
                        type="button"
                        role="menuitem"
                        className="clean-session-new-btn"
                        onClick={handleNewChat}
                      >
                        <Plus size={13} strokeWidth={2.2} aria-hidden="true" />
                        <span>New session</span>
                      </button>
                    </div>
                  </motion.div>
                );
              })()}
            </AnimatePresence>
          </div>

          <div className="clean-header-actions">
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
              <div className="clean-empty-icon-wrap" aria-hidden="true">
                <PixelIcon name="spark" size={22} active />
              </div>
              <h2 className="clean-empty-title">What would you like to explore?</h2>
              <p className="clean-empty-subtitle">
                Linked to <strong>{contextName}</strong>
              </p>

              <div className="clean-empty-prompt-chips">
                {quickPrompts.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="clean-empty-chip-btn"
                    onClick={() => handleSend(item.query, item.context)}
                  >
                    <span className="clean-empty-chip-label">{item.label}</span>
                    <ArrowUpRight size={13} strokeWidth={1.8} className="clean-empty-chip-arrow" aria-hidden="true" />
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
                          <span className="clean-meta-label">
                            {sources.length} {sources.length === 1 ? 'source' : 'sources'}
                          </span>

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
                    onVerifyLive={(goal) =>
                      void launchGoalRun(goal, contextName || 'Live Browser Verification', true)
                    }
                  />
                )}

                {/* Legacy Assistant Prose */}
                {m.text && <MarkdownView content={m.text} />}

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

        {/* 3. Unified 2.5D SaaS Composer */}
        <div className="clean-composer-wrapper">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            style={{ display: 'none' }}
            onChange={handleFileSelect}
          />

          <SaaSComposer
            className={`sidebar-saas-composer ${agentStatus !== 'idle' ? `is-${agentStatus}-composer` : ''}`}
            rows={2}
            orbSize="sm"
            textareaRef={textareaRef}
            value={input}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            onSubmit={() => {
              if (input.trim()) handleSend();
            }}
            isRunning={agentStatus !== 'idle'}
            onStop={handleStop}
            disableSend={agentStatus === 'idle' && !input.trim()}
            placeholder={
              attachedFiles.length > 0
                ? 'Write a message from attached documents...'
                : composerMode === 'act'
                ? 'Describe an action to run on this tab...'
                : composerMode === 'think'
                ? 'Ask a deep question to reason through...'
                : 'Ask anything or summarize this tab...'
            }
            ariaLabel="AI Sidebar Prompt"
            popover={
              <AnimatePresence>
                {showContextPicker && tabs.length > 1 && (
                  <motion.div
                    ref={contextPickerRef}
                    className="prompt-context-dropdown"
                    initial={{ opacity: 0, y: 4, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    transition={{ duration: 0.15 }}
                  >
                    <div className="prompt-dropdown-header">Switch Tab Context</div>
                    {tabs.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        className={`prompt-dropdown-item ${contextName === (tab.title || 'Active Tab') ? 'is-active' : ''}`}
                        onClick={() => {
                          setContextName(tab.title || tab.url || 'Active Tab');
                          setIsCustomContext(tab.id !== activeTabId);
                          setShowContextPicker(false);
                        }}
                      >
                        {tab.favicon ? (
                          <img src={tab.favicon} alt="" className="w-3.5 h-3.5 rounded-sm shrink-0" />
                        ) : (
                          <Globe size={13} className="text-[var(--text-2)] shrink-0" />
                        )}
                        <span>{tab.title || tab.url || 'New Tab'}</span>
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            }
            topTray={
              agentStatus !== 'idle' ? (
                <div className={`prompt-status-banner ${agentStatus === 'paused' ? 'is-paused' : 'is-running'}`}>
                  <div className="prompt-status-left">
                    <BotStateIcon isRunning={agentStatus === 'running'} isPaused={agentStatus === 'paused'} />
                    <span className="prompt-status-text">
                      {activeRun?.status === 'waiting_hitl'
                        ? 'Waiting guardrail approval...'
                        : agentStatus === 'paused'
                        ? 'Paused'
                        : runningSubTasksCount > 1
                        ? `Running ${runningSubTasksCount} contexts...`
                        : 'Thinking...'}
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
                </div>
              ) : (
                <div className="prompt-bezel-chips-strip">
                  <button
                    type="button"
                    className="prompt-ref-chip"
                    onClick={() => {
                      if (tabs.length > 1) setShowContextPicker((prev) => !prev);
                    }}
                    title={tabs.length > 1 ? `Switch tab context (${contextName})` : `Linked tab: ${contextName}`}
                    style={tabs.length <= 1 ? { cursor: 'default' } : undefined}
                  >
                    <Globe size={12} className="shrink-0" strokeWidth={1.75} />
                    <span className="prompt-ref-chip-label">{contextName}</span>
                  </button>

                  {attachedFiles.map((file, fidx) => (
                    <span key={`${file.name}-${fidx}`} className="prompt-ref-chip">
                      <FileText size={12} className="shrink-0" strokeWidth={1.75} />
                      <span className="prompt-ref-chip-label">{file.name}</span>
                      <button
                        type="button"
                        className="prompt-ref-chip-remove"
                        aria-label={`Remove ${file.name}`}
                        onClick={() => setAttachedFiles((prev) => prev.filter((_, idx) => idx !== fidx))}
                      >
                        <X size={11} strokeWidth={2} />
                      </button>
                    </span>
                  ))}
                </div>
              )
            }
            leftTools={
              <>
                <button
                  type="button"
                  className="prompt-ref-attach-btn"
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach documents"
                  aria-label="Attach documents"
                >
                  <Paperclip size={13.5} strokeWidth={1.8} />
                </button>

                <div className="prompt-ref-mode-group" role="tablist" aria-label="Prompt mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={composerMode === 'ask'}
                    className={`prompt-ref-mode-btn ${composerMode === 'ask' ? 'is-active' : ''}`}
                    onClick={() => setComposerMode('ask')}
                    title="Ask / Write"
                    aria-label="Ask mode"
                  >
                    <Pencil size={13} strokeWidth={1.8} />
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={composerMode === 'think'}
                    className={`prompt-ref-mode-btn ${composerMode === 'think' ? 'is-active' : ''}`}
                    onClick={() => setComposerMode('think')}
                    title="Deep Think"
                    aria-label="Think mode"
                  >
                    <Lightbulb size={13} strokeWidth={1.8} />
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={composerMode === 'act'}
                    className={`prompt-ref-mode-btn ${composerMode === 'act' ? 'is-active' : ''}`}
                    onClick={() => setComposerMode('act')}
                    title="Browser Action"
                    aria-label="Action mode"
                  >
                    <Play size={12.5} strokeWidth={1.8} />
                  </button>
                </div>

                <div className="prompt-ref-model-wrap">
                  <ModelSelector
                    variant="radix"
                    value={selectedModel}
                    onChange={setSelectedModel}
                    ariaLabel="Select Intelligence Model"
                  />
                </div>
              </>
            }
            rightTools={
              <button
                type="button"
                className={`saas-ghost-icon-btn ${isListening ? 'is-listening' : ''}`}
                onClick={toggleVoiceInput}
                title={isListening ? 'Listening... click to stop' : 'Voice input'}
                aria-label="Voice input"
              >
                <Mic size={14} strokeWidth={1.8} />
              </button>
            }
          />
        </div>
      </motion.div>
    </motion.aside>
  );
};

export default AIChatSidebar;
