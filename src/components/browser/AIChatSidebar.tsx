import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import * as Select from '@radix-ui/react-select';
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
  ArrowUp,
  Check,
  Globe,
  Sparkles,
  FileText,
  Table2,
  Plus,
  Mic,
  Square,
  Pause,
  Play,
  Cpu,
  Bot,
  Zap,
  Crosshair,
} from 'lucide-react';
import { useBrowserStore } from '../../store/useBrowserStore';
import type { AgentModel } from '../../types';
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
  thoughtTime?: string;
  thoughtDetails?: string;
  sources?: SourceItem[];
  sections?: MessageSection[];
  timestamp?: string;
}

interface ModelOption {
  value: AgentModel;
  name: string;
  shortLabel: string;
  badge: string;
  badgeColor: string;
  description: string;
  icon: React.FC<{ size?: number; className?: string }>;
}

const MODEL_OPTIONS: ModelOption[] = [
  {
    value: 'magic',
    name: 'Auto (Magic)',
    shortLabel: 'Auto',
    badge: 'Default',
    badgeColor: 'badge-neutral',
    description: 'Dynamic intelligence, auto-selects optimal model',
    icon: Sparkles,
  },
  {
    value: 'in-depth',
    name: 'Claude 3.5 Sonnet',
    shortLabel: 'Sonnet 3.5',
    badge: 'Reasoning',
    badgeColor: 'badge-violet',
    description: 'Advanced deep research, web analysis & synthesis',
    icon: Cpu,
  },
  {
    value: 'holistic',
    name: 'GPT-4o Omniscient',
    shortLabel: 'GPT-4o',
    badge: 'Multimodal',
    badgeColor: 'badge-sky',
    description: 'Full workspace context, speed & vision reasoning',
    icon: Bot,
  },
  {
    value: 'fast',
    name: 'Claude 3.5 Haiku',
    shortLabel: 'Haiku 3.5',
    badge: 'Ultra Fast',
    badgeColor: 'badge-amber',
    description: 'Instant responses, lightweight page summaries',
    icon: Zap,
  },
];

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
  const { tabs, activeTabId, toggleAIChatSidebar, setActivePage, selectedModel, setSelectedModel } = useBrowserStore();
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [agentStatus, setAgentStatus] = useState<'idle' | 'running' | 'paused'>('idle');
  const [activeRunningPrompt, setActiveRunningPrompt] = useState<string>('');
  const [isListening, setIsListening] = useState(false);
  const [isCustomContext, setIsCustomContext] = useState(false);
  const [contextName, setContextName] = useState<string>(() => {
    return activeTab?.title && activeTab.title !== 'New Tab' ? activeTab.title : 'Active Tab';
  });
  const [showContextPicker, setShowContextPicker] = useState(false);
  const [showSessionsMenu, setShowSessionsMenu] = useState(false);
  const [sessions, setSessions] = useState<ChatSessionRecord[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => `session-${Date.now()}`);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [expandedThoughtId, setExpandedThoughtId] = useState<string | null>(null);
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
  const runTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRunRef = useRef<{
    query: string;
    context: string;
    startTime: number;
    sources: SourceItem[];
    isEditMode: boolean;
  } | null>(null);
  const recognitionRef = useRef<any>(null);

  // Auto-scroll on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  useEffect(() => {
    const timer = setTimeout(() => textareaRef.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, []);

  // Sync active tab into context name when not manually overridden
  useEffect(() => {
    if (!isCustomContext && activeTab?.title && activeTab.title !== 'New Tab') {
      setContextName(activeTab.title);
    }
  }, [activeTab?.title, isCustomContext]);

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

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (runTimeoutRef.current) clearTimeout(runTimeoutRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Format context label from active tab
  const activeDomain = activeTab?.url
    ? (() => {
        try {
          return new URL(activeTab.url).hostname.replace(/^www\./, '');
        } catch {
          return '';
        }
      })()
    : '';

  const contextLabel = activeTab?.title
    ? activeTab.title.length > 24
      ? `${activeTab.title.slice(0, 22)}...`
      : activeTab.title
    : activeDomain || 'New Tab';

  const completeAssistantTurn = (run: NonNullable<typeof pendingRunRef.current>) => {
    const { query, context: ctx, startTime, sources: realSources, isEditMode } = run;
    const elapsed = Math.max(1, Math.round((performance.now() - startTime) / 1000));
    const isEmailQuery = /email|draft|inbox|reply|mail/i.test(query);
    const isSummaryQuery = /summar|overview|digest|recap|tldr/i.test(query);

    let introText = '';
    let sections: MessageSection[] = [];

    if (isEditMode) {
      introText = `Contextual edit plan prepared for ${ctx}:`;
      sections = [
        {
          title: '1. Targeted element & copy adjustments',
          bullets: [
            `Evaluated "${query}" for contextual modifications on ${ctx}.`,
            'Prepared structured revision suggestions ready to apply to your target section.',
          ],
        },
      ];
    } else if (isEmailQuery) {
      introText = `Here's a synthesized overview of relevant communications and drafts based on "${query}":`;
      sections = [
        {
          title: '1. Pending correspondence & follow-up queue',
          bullets: [
            `Context analyzed from ${ctx} with prioritized reply drafts.`,
            'Outlined clear, courteous acknowledgments aligned with your current project tone and milestones.',
            'Flagged high-priority action items ready for your one-click review and dispatch.',
          ],
        },
      ];
    } else if (isSummaryQuery) {
      introText = `Here is a structured executive summary of the content in ${ctx}:`;
      sections = [
        {
          title: '1. Core takeaways & key findings',
          bullets: [
            `Primary topic: Identified central arguments and data points from ${ctx}.`,
            'Key takeaways organized for fast scanning and immediate reference.',
            'Strategic next steps prepared based on current browsing objectives.',
          ],
        },
      ];
    } else {
      introText = `Here is what I gathered regarding "${query}":`;
      sections = [
        {
          title: `1. Analysis & actionable insights`,
          bullets: [
            `Evaluated "${query}" against ${ctx} and ${tabs.length} open tab(s).`,
            'Synthesized relevant context and extracted key recommendations for your workflow.',
          ],
        },
      ];
    }

    const assistantMsg: ChatMessage = {
      id: `assistant-${Date.now()}`,
      role: 'assistant',
      thoughtTime: `Thought for ${elapsed} second${elapsed === 1 ? '' : 's'}`,
      thoughtDetails: `Scanned active context "${ctx}", parsed query intent "${query}"${isEditMode ? ' (edit mode)' : ''}, and cross-referenced with ${realSources.length} workspace source(s).`,
      sources: realSources,
      text: introText,
      sections,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    pendingRunRef.current = null;
    setMessages((prev) => [...prev, assistantMsg]);
    setIsTyping(false);
    setAgentStatus('idle');
    setActiveRunningPrompt('');
  };

  // Dynamic intelligent response generation based on actual query & active tab
  const handleSend = (textOverride?: string, customContextOverride?: string) => {
    const query = (textOverride || input).trim();
    if (!query) return;

    const effectiveContext = customContextOverride || contextName || activeTab?.title || 'Active Tab';
    if (customContextOverride) {
      setContextName(customContextOverride);
      setIsCustomContext(true);
    }

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setActiveRunningPrompt(query);
    setAttachedFiles([]);
    setShowContextPicker(false);
    setIsTyping(true);
    setAgentStatus('running');

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    const startTime = performance.now();

    // Collect real sources from open tabs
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

    // Fallback if no tabs have URLs
    if (realSources.length === 0) {
      realSources.push({
        id: 'workspace-ctx',
        title: activeTab?.title || effectiveContext || 'Active Session',
        domain: 'carule',
      });
    }

    const runPayload = {
      query,
      context: effectiveContext,
      startTime,
      sources: realSources,
      isEditMode: isSelectingElement,
    };
    pendingRunRef.current = runPayload;

    if (runTimeoutRef.current) clearTimeout(runTimeoutRef.current);

    runTimeoutRef.current = setTimeout(() => {
      completeAssistantTurn(runPayload);
    }, 1200);
  };

  // Stop process button handler
  const handleStop = () => {
    if (runTimeoutRef.current) {
      clearTimeout(runTimeoutRef.current);
      runTimeoutRef.current = null;
    }
    pendingRunRef.current = null;
    setIsTyping(false);
    setAgentStatus('idle');
    setActiveRunningPrompt('');
  };

  // Pause / Resume toggle
  const togglePause = () => {
    if (agentStatus === 'running') {
      if (runTimeoutRef.current) {
        clearTimeout(runTimeoutRef.current);
        runTimeoutRef.current = null;
      }
      setAgentStatus('paused');
    } else if (agentStatus === 'paused') {
      setAgentStatus('running');
      setIsTyping(true);
      const pending = pendingRunRef.current;
      runTimeoutRef.current = setTimeout(() => {
        if (pending) {
          completeAssistantTurn(pending);
        } else {
          setIsTyping(false);
          setAgentStatus('idle');
          setActiveRunningPrompt('');
        }
      }, 900);
    }
  };

  // Voice input speech-to-text toggle
  const toggleVoiceInput = () => {
    if (isListening) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      setIsListening(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (SpeechRecognition) {
      try {
        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = 'en-US';

        recognition.onstart = () => setIsListening(true);
        recognition.onresult = (event: any) => {
          const transcript = Array.from(event.results)
            .map((result: any) => result[0].transcript)
            .join('');
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        };
        recognition.onerror = () => setIsListening(false);
        recognition.onend = () => setIsListening(false);

        recognition.start();
        recognitionRef.current = recognition;
      } catch {
        setIsListening(false);
      }
    } else {
      // Interactive simulated voice input for dev/webview
      setIsListening(true);
      setTimeout(() => {
        setInput((prev) =>
          prev
            ? `${prev} Show me who's using the keyword in H1`
            : "Show me who's using the keyword in H1, and sort by page load time descending"
        );
        setIsListening(false);
      }, 1200);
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
    setMessages([]);
    setInput('');
    setActiveRunningPrompt('');
    setAttachedFiles([]);
    setExpandedThoughtId(null);
    setExpandedResultsId(null);
    setShowSessionsMenu(false);
    setAgentStatus('idle');
    setIsTyping(false);
    setIsCustomContext(false);
    setContextName(activeTab?.title && activeTab.title !== 'New Tab' ? activeTab.title : 'Active Tab');
  };

  const handleSelectSession = (session: ChatSessionRecord) => {
    saveCurrentSessionSnapshot(messages);
    handleStop();
    setActiveSessionId(session.id);
    setMessages(session.messages);
    setShowSessionsMenu(false);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const names = Array.from(files).map((f) => f.name);
      setAttachedFiles((prev) => [...prev, ...names]);
    }
  };

  // Quick prompt recommendations when chat is empty
  const quickPrompts: Array<{ label: string; query: string; context?: string }> = [
    {
      label: "Competitor Analysis: Keyword in H1",
      query: "Show me who's using the keyword in H1, and sort by page load time descending",
      context: "Competitor Analysis",
    },
    {
      label: `Summarize ${contextName}`,
      query: `Provide a detailed summary of ${contextName} and highlight core takeaways.`,
      context: contextName,
    },
    {
      label: 'Find key takeaways & insights',
      query: `Extract key metrics, arguments, and actionable takeaways from the current page.`,
      context: contextName,
    },
    {
      label: 'Draft follow-up email',
      query: `Draft a professional follow-up email summarizing our findings and next steps.`,
      context: contextName,
    },
  ];

  const currentModelLabel =
    MODEL_OPTIONS.find((m) => m.value === selectedModel)?.shortLabel || 'Auto';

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

                {/* Assistant Prose */}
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
                      const fullText = [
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
                      const userQuery = [...messages].reverse().find((msg: ChatMessage) => msg.role === 'user')?.text || 'Regenerate response';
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

          {isTyping && (
            <div className="clean-assistant-block">
              <div className="clean-thought-row">
                <Lightbulb size={13} strokeWidth={1.8} className="clean-meta-icon animate-pulse motion-reduce:animate-none" />
                <span className="clean-meta-label">Thinking...</span>
              </div>
            </div>
          )}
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
                      {agentStatus === 'running' ? 'Running ...' : 'Paused'}
                    </span>
                  </div>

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

              {/* Attached Files Chips */}
              {attachedFiles.length > 0 && (
                <div className="prompt-attached-chips-row">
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

                  {/* Premium Model Selection Dropdown using Radix UI Select */}
                  <Select.Root
                    value={selectedModel}
                    onValueChange={(val) => setSelectedModel(val as AgentModel)}
                  >
                    <Select.Trigger
                      className="prompt-tool-pill-btn prompt-model-select-trigger"
                      aria-label="Select Intelligence Model"
                    >
                      <Sparkles size={12} className="text-[var(--text-2)] shrink-0" />
                      <Select.Value>
                        <span>{currentModelLabel}</span>
                      </Select.Value>
                      <Select.Icon className="prompt-model-chevron">
                        <ChevronDown size={11} strokeWidth={2} />
                      </Select.Icon>
                    </Select.Trigger>

                    <Select.Portal>
                      <Select.Content
                        className="prompt-model-select-content"
                        position="popper"
                        sideOffset={8}
                        align="start"
                      >
                        <div className="prompt-model-menu-header">
                          <span className="prompt-model-menu-title">Select Intelligence Model</span>
                          <span className="prompt-model-menu-badge">Premium</span>
                        </div>

                        <Select.Viewport className="prompt-model-select-viewport">
                          {MODEL_OPTIONS.map((opt) => {
                            const Icon = opt.icon;
                            return (
                              <Select.Item
                                key={opt.value}
                                value={opt.value}
                                className="prompt-model-select-item"
                              >
                                <div className="prompt-model-item-left">
                                  <div className="prompt-model-icon-box">
                                    <Icon size={14} />
                                  </div>
                                  <div className="prompt-model-text-stack">
                                    <div className="prompt-model-name-row">
                                      <span className="prompt-model-item-title">
                                        <Select.ItemText>{opt.name}</Select.ItemText>
                                      </span>
                                      <span className={`prompt-model-item-badge ${opt.badgeColor}`}>
                                        {opt.badge}
                                      </span>
                                    </div>
                                    <span className="prompt-model-item-desc">{opt.description}</span>
                                  </div>
                                </div>

                                <Select.ItemIndicator className="prompt-model-indicator">
                                  <Check size={13} className="text-[var(--attention)] stroke-[2.5]" />
                                </Select.ItemIndicator>
                              </Select.Item>
                            );
                          })}
                        </Select.Viewport>
                      </Select.Content>
                    </Select.Portal>
                  </Select.Root>
                </div>

                <div className="prompt-tools-right">
                  {/* Voice Input */}
                  <button
                    type="button"
                    className={`prompt-voice-btn ${isListening ? 'is-listening' : ''}`}
                    onClick={toggleVoiceInput}
                    title={isListening ? 'Listening... click to stop' : 'Voice input'}
                    aria-label="Voice input"
                  >
                    <Mic size={15} strokeWidth={1.8} />
                  </button>

                  {/* Send Prompt / Stop Process Circle Button */}
                  <button
                    type="button"
                    className={`prompt-send-stop-circle-btn ${
                      agentStatus !== 'idle'
                        ? 'is-running'
                        : input.trim()
                        ? 'can-send'
                        : 'is-idle'
                    }`}
                    onClick={() => {
                      if (agentStatus !== 'idle') {
                        handleStop();
                      } else if (input.trim()) {
                        handleSend();
                      }
                    }}
                    title={agentStatus !== 'idle' ? 'Stop execution' : 'Send prompt'}
                    aria-label={agentStatus !== 'idle' ? 'Stop execution' : 'Send prompt'}
                    disabled={agentStatus === 'idle' && !input.trim()}
                  >
                    {agentStatus !== 'idle' ? (
                      <Square size={10} fill="currentColor" />
                    ) : (
                      <ArrowUp size={13} strokeWidth={2.4} />
                    )}
                  </button>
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
