import React, { useState, useRef, useEffect } from 'react';
import { Send, User, Bot, Copy, Check, CheckCircle2, Trash2 } from 'lucide-react';
import { useBrowserStore } from '../../store/useBrowserStore';
import type { AgentModel } from '../../types';
import './AIChatPage.css';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  steps?: string[];
  codeSnippet?: { lang: string; code: string };
}

const MODELS: Array<{ id: AgentModel; label: string }> = [
  { id: 'magic', label: 'Auto' },
  { id: 'in-depth', label: 'Sonnet 3.5' },
  { id: 'holistic', label: 'GPT-4o' },
  { id: 'fast', label: 'Haiku 3.5' },
];

const QUICK_PROMPTS = [
  'Summarize my open workspace tabs',
  'Draft a technical research plan',
  'Compare key tradeoffs cleanly',
];

export const AIChatPage: React.FC = () => {
  const { selectedModel, setSelectedModel, tabs } = useBrowserStore();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-1',
      role: 'assistant',
      text: `Ready to assist across ${tabs.length} open browser tab${tabs.length === 1 ? '' : 's'}. Ask a question, analyze active context, or pick a prompt below.`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isThinking]);

  const submitQuery = (rawText: string) => {
    const userText = rawText.trim();
    if (!userText || isThinking) return;

    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setInput('');
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: userText, timestamp: now },
    ]);
    setIsThinking(true);

    setTimeout(() => {
      const wantsCode = /code|script|api|react|ts|typescript|fetch|example|workflow/i.test(userText);
      const replyTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const activeTabsList = tabs.map((t) => t.title || 'New Tab').join(', ');

      const reply: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        timestamp: replyTime,
        steps: [
          `Evaluated intent with ${MODELS.find((m) => m.id === selectedModel)?.label || 'Auto'}`,
          `Cross-referenced workspace tabs (${activeTabsList})`,
          'Structured actionable output',
        ],
        text: `Here is a structured analysis for "${userText}" across your current session (${tabs.length} active tab${tabs.length === 1 ? '' : 's'}):`,
        ...(wantsCode
          ? {
              codeSnippet: {
                lang: 'typescript',
                code: `// Carule Workspace Query Context\nconst tabs = ${JSON.stringify(
                  tabs.map((t) => ({ title: t.title, url: t.url || 'new-tab' })),
                  null,
                  2
                )};\nconsole.log('Active tabs:', tabs.length);`,
              },
            }
          : {}),
      };

      setMessages((prev) => [...prev, reply]);
      setIsThinking(false);
    }, 650);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    submitQuery(input);
  };

  const handleCopyCode = (id: string, code: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleClear = () => {
    setIsThinking(false);
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        text: 'Started a fresh thread. What would you like to explore?',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  return (
    <div className="ai-chat-container">
      <div className="ai-chat-header">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-sm text-[var(--text)]">Carule AI</span>
          <span className="ai-chat-status-badge">{isThinking ? 'Thinking' : 'Ready'}</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="ai-model-switcher" role="group" aria-label="Select AI Model">
            {MODELS.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`ai-model-pill ${selectedModel === m.id ? 'active' : ''}`}
                aria-pressed={selectedModel === m.id}
                onClick={() => setSelectedModel(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="ai-composer-tool-btn"
            onClick={handleClear}
            title="Clear conversation"
            aria-label="Clear conversation"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="ai-chat-thread">
        {messages.map((m) => (
          <div key={m.id} className={`ai-message-row ${m.role}`}>
            <div className="ai-message-avatar">
              {m.role === 'assistant' ? <Bot size={15} /> : <User size={15} />}
            </div>
            <div className="ai-message-bubble">
              <div className="ai-message-top">
                <span className="ai-message-sender">
                  {m.role === 'assistant' ? 'Carule Copilot' : 'You'}
                </span>
                <span className="ai-message-time">{m.timestamp}</span>
              </div>

              {m.steps && (
                <div className="ai-steps-box">
                  <div className="ai-steps-title">Execution Steps</div>
                  <div className="flex flex-col gap-1 mt-1">
                    {m.steps.map((step, sIdx) => (
                      <div key={sIdx} className="ai-step-item">
                        <CheckCircle2 size={12} className="text-[var(--text-2)] shrink-0" />
                        <span>{step}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="ai-message-text">{m.text}</p>

              {m.codeSnippet && (
                <div className="ai-code-wrapper">
                  <div className="ai-code-header">
                    <span className="text-xs font-medium text-[var(--text-2)]">
                      {m.codeSnippet.lang}
                    </span>
                    <button
                      type="button"
                      className="ai-copy-btn"
                      onClick={() => handleCopyCode(m.id, m.codeSnippet!.code)}
                    >
                      {copiedId === m.id ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedId === m.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre className="ai-code-pre">
                    <code>{m.codeSnippet.code}</code>
                  </pre>
                </div>
              )}
            </div>
          </div>
        ))}

        {isThinking && (
          <div className="ai-message-row assistant">
            <div className="ai-message-avatar">
              <Bot size={15} className="animate-pulse motion-reduce:animate-none" />
            </div>
            <div className="ai-message-bubble">
              <span className="ai-message-text">Synthesizing response...</span>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="ai-chat-quick-prompts">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            className="ai-prompt-pill"
            onClick={() => submitQuery(q)}
          >
            {q}
          </button>
        ))}
      </div>

      <form onSubmit={handleSend} className="ai-composer-form">
        <div className="ai-composer-bar">
          <input
            type="text"
            className="ai-composer-input"
            placeholder="Ask Carule anything..."
            aria-label="Message Carule AI"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button
            type="submit"
            className="ai-composer-send-btn"
            disabled={!input.trim() || isThinking}
            title="Send message"
            aria-label="Send message"
          >
            <Send size={14} />
          </button>
        </div>
      </form>
    </div>
  );
};

export default AIChatPage;
