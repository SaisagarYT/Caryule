import React, { useEffect, useRef, useState } from 'react';
import {
  Moon,
  Sun,
  Play,
  Plus,
  Trash2,
  X,
  MoreHorizontal,
  Pencil,
  Copy,
  SlidersHorizontal,
  KeyRound,
  Layers,
  Shield,
  Zap,
  Palette,
  Database,
  Keyboard,
  Search,
  Check,
  Eye,
  EyeOff,
  LogIn,
  LogOut,
} from '../common/AppPixelIcon';
import { useBrowserStore } from '../../store/useBrowserStore';
import { useAgentStore } from '../../store/useAgentStore';
import { executeGoal } from '../../services/agentApi';
import { ModelSelector } from '../common/ModelSelector';
import { SaaSSelect } from '../common/SaaSSelect';
import { AgyAuthDialog } from '../modals/AgyAuthDialog';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import type { SearchEngineOption } from '../../types';
import type { SecurityPolicySettings, VaultPermission, WorkspaceSpace } from '../../types/agent';
import './ProfilePage.css';

type SettingsTabId =
  | 'behavior'
  | 'ai'
  | 'spaces'
  | 'security'
  | 'skills'
  | 'appearance'
  | 'storage'
  | 'shortcuts';

const SETTINGS_TABS: Array<{
  id: SettingsTabId;
  label: string;
  description: string;
  group: 'Workspace' | 'Intelligence & Safety' | 'Preferences';
  keywords: string;
  dividerBefore?: boolean;
}> = [
  { id: 'behavior', label: 'Behavior', description: 'Control how Caryule executes tasks, pauses, and handles tabs.', group: 'Workspace', keywords: 'background watch parallel live mode while caryule works' },
  { id: 'spaces', label: 'Isolated Spaces', description: 'Manage separate browser partitions, cookies, and login vaults.', group: 'Workspace', keywords: 'spaces partition work personal research cookies' },
  { id: 'skills', label: 'Local Skills', description: 'Inspect and manage cached workflows for instant replay.', group: 'Workspace', keywords: 'skills replay workflow cache' },
  { id: 'ai', label: 'AI & API Keys', description: 'Configure model providers, CLI bridges, and active intelligence.', group: 'Intelligence & Safety', keywords: 'api key openrouter llm model antigravity claude codex cursor mcp connect', dividerBefore: true },
  { id: 'security', label: 'Security & Vault', description: 'Set guardrail policies, approval gates, and credential permissions.', group: 'Intelligence & Safety', keywords: 'security ssrf hitl approval credential vault password' },
  { id: 'appearance', label: 'Appearance', description: 'Customize theme, default search engine, and base model.', group: 'Preferences', keywords: 'theme dark light search engine model defaults', dividerBefore: true },
  { id: 'storage', label: 'Storage', description: 'Control history retention and clear local workspace data.', group: 'Preferences', keywords: 'history retention cleanup local storage clear' },
  { id: 'shortcuts', label: 'Shortcuts', description: 'Quick keyboard bindings for navigation and browser control.', group: 'Preferences', keywords: 'shortcuts hotkeys ctrl' },
];

const AGENT_CLIENTS = [
  { id: 'antigravity', name: 'Antigravity', hint: 'agy -p / mcp' },
  { id: 'claude', name: 'Claude', hint: 'claude -p / mcp' },
  { id: 'codex', name: 'Codex', hint: 'codex exec / toml' },
  { id: 'cursor', name: 'Cursor', hint: '.cursor/mcp.json' },
];

const LLM_PROVIDER_OPTIONS = [
  { value: 'agy-cli', label: 'Antigravity CLI (agy)' },
  { value: 'openrouter', label: 'OpenRouter API' },
  { value: 'anthropic', label: 'Anthropic API' },
  { value: 'openai', label: 'OpenAI API' },
  { value: 'claude-cli', label: 'Claude CLI (claude)' },
  { value: 'codex-cli', label: 'Codex CLI (codex)' },
  { value: 'local', label: 'Local Deterministic' },
];

const SHORTCUTS = [
  { action: 'Focus address bar', keys: 'Ctrl + L' },
  { action: 'Open new tab', keys: 'Ctrl + T' },
  { action: 'Reload active tab', keys: 'Ctrl + R' },
  { action: 'Switch Single / Multi-Agent view', keys: 'Ctrl + 1 / 2' },
];

const VAULT_PERMISSION_OPTIONS = [
  { value: 'ask', label: 'Ask Every Time' },
  { value: 'allow_space', label: 'Allow in Space' },
  { value: 'block', label: 'Block Agent' },
];

interface SwitchRowProps {
  id: string;
  title: string;
  subtitle: string;
  checked: boolean;
  onToggle: () => void;
}

const SwitchRow: React.FC<SwitchRowProps> = ({ id, title, subtitle, checked, onToggle }) => (
  <div className="st-row">
    <div className="st-row-text">
      <span id={id} className="st-row-title">
        {title}
      </span>
      <span className="st-row-sub">{subtitle}</span>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={id}
      className={`st-switch ${checked ? 'is-on' : ''}`}
      onClick={onToggle}
    >
      <span className="st-switch-thumb" />
    </button>
  </div>
);

export const ProfilePage: React.FC = () => {
  const {
    theme,
    setTheme,
    searchEngine,
    setSearchEngine,
    selectedModel,
    setSelectedModel,
    setActivePage,
  } = useBrowserStore();
  const {
    spaces,
    activeSpaceId,
    setActiveSpace,
    createSpace,
    updateSpace,
    duplicateSpace,
    removeSpace,
    securityPolicy,
    updateSecurityPolicy,
    runs,
    vaultCredentials,
    addVaultCredential,
    updateVaultPermission,
    removeVaultCredential,
    savedSkills,
    createManualSkill,
    removeSkill,
    cleanupHistoryByRetention,
  } = useAgentStore();

  const [showAddSpace, setShowAddSpace] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState('');
  const [newSpaceDesc, setNewSpaceDesc] = useState('');

  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => {
    try {
      const saved = sessionStorage.getItem('carule-return-settings-tab') as SettingsTabId | null;
      if (saved) {
        sessionStorage.removeItem('carule-return-settings-tab');
        return saved;
      }
    } catch {
      // ignore
    }
    return 'behavior';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [apiProvider, setApiProvider] = useState('openrouter');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [apiBaseUrlInput, setApiBaseUrlInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [apiModelInput, setApiModelInput] = useState('');
  const [maskedSavedKey, setMaskedSavedKey] = useState('');
  const [apiSaveNotice, setApiSaveNotice] = useState<string | null>(null);
  const [testingProvider, setTestingProvider] = useState(false);
  const [providerProfiles, setProviderProfiles] = useState<
    Record<
      string,
      {
        id: string;
        name: string;
        kind: 'cli' | 'api';
        binary?: string;
        installCmd?: string;
        loginCmd?: string;
        defaultBaseUrl?: string;
        supportsCustomBaseUrl?: boolean;
        supportsApiKey?: boolean;
        hasApiKey?: boolean;
        maskedKey?: string;
        baseUrl?: string;
        defaultModel?: string;
        installed?: boolean;
        authenticated?: boolean;
        accountLabel?: string;
        error?: string;
      }
    >
  >({});
  const [cliStatus, setCliStatus] = useState<{
    agy?: boolean;
    agyAuthenticated?: boolean;
    agyAccount?: string;
    agyError?: string;
    claude?: boolean;
    codex?: boolean;
  }>({});
  const [copiedClientId, setCopiedClientId] = useState<string | null>(null);
  const [agyLoginModalOpen, setAgyLoginModalOpen] = useState(false);
  const [loggingOutAgy, setLoggingOutAgy] = useState(false);

  const [openSpaceMenuId, setOpenSpaceMenuId] = useState<string | null>(null);
  const [editingSpaceId, setEditingSpaceId] = useState<string | null>(null);
  const [editSpaceName, setEditSpaceName] = useState('');
  const [editSpaceDesc, setEditSpaceDesc] = useState('');
  const spaceMenuRef = useRef<HTMLDivElement>(null);

  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'space' | 'vault' | 'skill';
    id: string;
    label: string;
  } | null>(null);

  useEffect(() => {
    if (!openSpaceMenuId) return;
    const onOutside = (e: MouseEvent) => {
      if (spaceMenuRef.current && !spaceMenuRef.current.contains(e.target as Node)) {
        setOpenSpaceMenuId(null);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenSpaceMenuId(null);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [openSpaceMenuId]);

  const [showAddLogin, setShowAddLogin] = useState(false);
  const [vaultDomain, setVaultDomain] = useState('');
  const [vaultUsername, setVaultUsername] = useState('');
  const [vaultPassword, setVaultPassword] = useState('');
  const [vaultPerm, setVaultPerm] = useState<VaultPermission>('ask');
  const [vaultFillNotice, setVaultFillNotice] = useState<string | null>(null);

  const [showAddSkill, setShowAddSkill] = useState(false);
  const [skillName, setSkillName] = useState('');
  const [skillDomain, setSkillDomain] = useState('');
  const [skillPrompt, setSkillPrompt] = useState('');

  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null);

  const totalTokensSaved = runs.reduce((acc, r) => acc + (r.metrics?.tokensSaved || 0), 0);

  const handleCreateSpace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpaceName.trim()) return;
    createSpace(newSpaceName, newSpaceDesc);
    setNewSpaceName('');
    setNewSpaceDesc('');
    setShowAddSpace(false);
  };

  const handleStartEditSpace = (sp: WorkspaceSpace) => {
    setEditingSpaceId(sp.id);
    setEditSpaceName(sp.name);
    setEditSpaceDesc(sp.description);
    setShowAddSpace(false);
    setOpenSpaceMenuId(null);
  };

  const handleSaveEditSpace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSpaceId || !editSpaceName.trim()) return;
    updateSpace(editingSpaceId, { name: editSpaceName, description: editSpaceDesc });
    setEditingSpaceId(null);
  };

  const handleConfirmDeletion = () => {
    if (!confirmDelete) return;
    if (confirmDelete.kind === 'space') {
      removeSpace(confirmDelete.id);
      if (editingSpaceId === confirmDelete.id) setEditingSpaceId(null);
    } else if (confirmDelete.kind === 'vault') {
      removeVaultCredential(confirmDelete.id);
    } else if (confirmDelete.kind === 'skill') {
      removeSkill(confirmDelete.id);
    }
    setConfirmDelete(null);
  };

  const activeSpaceObj = spaces.find((s) => s.id === activeSpaceId) || spaces[0];
  const isDefaultSpaceId = (id: string) =>
    id === 'space-default' ||
    id === 'space-work' ||
    id === 'space-personal' ||
    id === 'space-research';

  const handleAddVaultCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDomain = vaultDomain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (!cleanDomain || !vaultUsername.trim()) return;
    const id = addVaultCredential({
      domain: cleanDomain,
      username: vaultUsername.trim(),
      spaceId: activeSpaceId,
      permission: vaultPerm,
    });
    if (vaultPassword && typeof window !== 'undefined' && window.electronAPI?.vault?.save) {
      await window.electronAPI.vault
        .save({
          id,
          domain: cleanDomain,
          username: vaultUsername.trim(),
          password: vaultPassword,
          spaceId: activeSpaceId,
          permission: vaultPerm,
        })
        .catch(() => {});
    }
    setVaultDomain('');
    setVaultUsername('');
    setVaultPassword('');
    setVaultPerm('ask');
    setShowAddLogin(false);
  };

  const handleAutofillVaultCredential = async (id: string, domain: string) => {
    const activeTabId = useBrowserStore.getState().activeTabId;
    if (typeof window === 'undefined' || !window.electronAPI?.vault?.autofill) {
      setVaultFillNotice('Autofill requires Electron desktop mode');
      setTimeout(() => setVaultFillNotice(null), 2600);
      return;
    }
    try {
      const res = await window.electronAPI.vault.autofill(id, activeTabId);
      setVaultFillNotice(
        res.ok
          ? `Autofilled ${domain} into active tab`
          : res.error || `No matching login fields on active tab for ${domain}`
      );
    } catch (err) {
      setVaultFillNotice(err instanceof Error ? err.message : 'Autofill failed');
    }
    setTimeout(() => setVaultFillNotice(null), 2800);
  };

  const handleAddSkill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillName.trim() || !skillPrompt.trim()) return;
    createManualSkill({
      name: skillName,
      domain: skillDomain || 'web',
      goalTemplate: skillPrompt,
    });
    setSkillName('');
    setSkillDomain('');
    setSkillPrompt('');
    setShowAddSkill(false);
  };

  const handleRunSkill = (skillId: string, goalTemplate: string) => {
    setActivePage('multi-browser');
    void executeGoal(goalTemplate, { skillId });
  };

  const handleCleanupRetention = () => {
    const removed = cleanupHistoryByRetention();
    setCleanupNotice(
      removed > 0
        ? `Removed ${removed} old task${removed === 1 ? '' : 's'}`
        : `Nothing older than ${securityPolicy.historyRetentionDays} days`
    );
    setTimeout(() => setCleanupNotice(null), 2400);
  };

  const handleLogoutAgy = async () => {
    const backendUrl = useAgentStore.getState().backendUrl;
    setLoggingOutAgy(true);
    try {
      await fetch(`${backendUrl}/api/cli/agy-login/logout`, { method: 'POST' });
      refreshCliAndSettings();
      setApiSaveNotice('Signed out');
      window.dispatchEvent(new Event('carule:settings-updated'));
    } catch {
      setApiSaveNotice('Server offline');
    } finally {
      setLoggingOutAgy(false);
      setTimeout(() => setApiSaveNotice(null), 2400);
    }
  };

  const refreshCliAndSettings = () => {
    const backendUrl = useAgentStore.getState().backendUrl;
    fetch(`${backendUrl}/api/settings`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.provider) setApiProvider(data.provider);
        if (data?.maskedKey) setMaskedSavedKey(data.maskedKey);
        if (typeof data?.baseUrl === 'string') setApiBaseUrlInput(data.baseUrl);
        if (typeof data?.model === 'string') setApiModelInput(data.model);
      })
      .catch(() => {
        // Backend offline; keep local defaults
      });
    fetch(`${backendUrl}/api/providers`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.providers)) {
          const map: typeof providerProfiles = {};
          for (const p of data.providers) map[p.id] = p;
          setProviderProfiles(map);
        }
      })
      .catch(() => {
        // Fallback if older backend
      });
    fetch(`${backendUrl}/api/cli-status`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setCliStatus(data);
      })
      .catch(() => {
        // Backend offline
      });
  };

  useEffect(() => {
    refreshCliAndSettings();
    const onOpenAgyLogin = () => {
      setActiveTab('ai');
      setAgyLoginModalOpen(true);
    };
    const onFocus = () => refreshCliAndSettings();
    window.addEventListener('carule:open-agy-login', onOpenAgyLogin);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('carule:open-agy-login', onOpenAgyLogin);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const handleSelectProvider = (nextId: string) => {
    setApiProvider(nextId);
    setApiKeyInput('');
    const prof = providerProfiles[nextId];
    setMaskedSavedKey(prof?.maskedKey || '');
    setApiBaseUrlInput(prof?.baseUrl || prof?.defaultBaseUrl || '');
    if (prof?.defaultModel) setApiModelInput(prof.defaultModel);
  };

  const handleSaveApiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const backendUrl = useAgentStore.getState().backendUrl;
    try {
      const res = await fetch(`${backendUrl}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: apiProvider,
          apiKey: apiKeyInput.trim() || undefined,
          baseUrl: apiBaseUrlInput.trim() || undefined,
          model: apiModelInput.trim(),
          discoverModels: true,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setMaskedSavedKey(data?.maskedKey || '');
      if (typeof data?.baseUrl === 'string') setApiBaseUrlInput(data.baseUrl);
      if (typeof data?.model === 'string') setApiModelInput(data.model);
      setApiKeyInput('');
      setApiSaveNotice('Saved');
      refreshCliAndSettings();
      window.dispatchEvent(new Event('carule:settings-updated'));
    } catch {
      setApiSaveNotice('Server offline');
    }
    setTimeout(() => setApiSaveNotice(null), 2600);
  };

  const handleTestProvider = async () => {
    const backendUrl = useAgentStore.getState().backendUrl;
    setTestingProvider(true);
    try {
      const res = await fetch(`${backendUrl}/api/providers/${encodeURIComponent(apiProvider)}/test`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => null);
      setApiSaveNotice(data?.message || (data?.ok ? 'Connected' : 'Check credentials'));
    } catch {
      setApiSaveNotice('Server offline');
    } finally {
      setTestingProvider(false);
      setTimeout(() => setApiSaveNotice(null), 3200);
    }
  };

  const handleCopyAgentConfig = (clientId: string) => {
    const backendUrl = useAgentStore.getState().backendUrl;
    const snippet = JSON.stringify(
      {
        mcpServers: {
          carule: {
            url: `${backendUrl}/mcp`,
          },
        },
      },
      null,
      2
    );
    void navigator.clipboard?.writeText(snippet);
    setCopiedClientId(clientId);
    setTimeout(() => setCopiedClientId(null), 2000);
  };

  const q = searchQuery.trim().toLowerCase();
  const showSection = (id: SettingsTabId) => {
    if (!q) return activeTab === id;
    const tab = SETTINGS_TABS.find((t) => t.id === id);
    return Boolean(tab && (tab.label.toLowerCase().includes(q) || tab.keywords.includes(q)));
  };

  const renderTabIcon = (id: SettingsTabId) => {
    switch (id) {
      case 'behavior':
        return <SlidersHorizontal size={16} />;
      case 'ai':
        return <KeyRound size={16} />;
      case 'spaces':
        return <Layers size={16} />;
      case 'security':
        return <Shield size={16} />;
      case 'skills':
        return <Zap size={16} />;
      case 'appearance':
        return <Palette size={16} />;
      case 'storage':
        return <Database size={16} />;
      case 'shortcuts':
        return <Keyboard size={16} />;
    }
  };

  const activeTabMeta = SETTINGS_TABS.find((t) => t.id === activeTab) || SETTINGS_TABS[0];

  return (
    <div className="st-page">
      <aside className="st-nav-rail" aria-label="Settings categories">
        <div className="st-nav-top">
          <div className="st-nav-header">
            <h1 className="st-nav-title">Settings</h1>
            <span className="st-nav-version">Local</span>
          </div>

          <div className="st-rail-search">
            <Search size={13} aria-hidden="true" />
            <input
              type="text"
              className="st-search-input"
              placeholder="Find a setting…"
              aria-label="Search settings"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="st-rail-search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <X size={11} />
              </button>
            )}
          </div>

          <nav className="st-nav-list" aria-label="Settings sections">
            {SETTINGS_TABS.map((tab, idx) => {
              const prevGroup = idx > 0 ? SETTINGS_TABS[idx - 1].group : null;
              const showGroupLabel = tab.group !== prevGroup;
              return (
                <React.Fragment key={tab.id}>
                  {showGroupLabel && (
                    <div className={`st-nav-group-label ${idx > 0 ? 'has-gap' : ''}`}>
                      {tab.group}
                    </div>
                  )}
                  <button
                    type="button"
                    className={`st-nav-item ${!q && activeTab === tab.id ? 'is-active' : ''}`}
                    onClick={() => {
                      setSearchQuery('');
                      setActiveTab(tab.id);
                    }}
                  >
                    <span className="st-nav-item-icon">{renderTabIcon(tab.id)}</span>
                    <span className="st-nav-item-label">{tab.label}</span>
                  </button>
                </React.Fragment>
              );
            })}
          </nav>
        </div>

        <div className="st-rail-footer">
          <div className="st-rail-meta-card">
            <div className="st-rail-meta-row">
              <span className="st-rail-meta-label">Active space</span>
              <span className="st-rail-meta-val">{activeSpaceObj?.name || 'Default'}</span>
            </div>
            <div className="st-rail-meta-stats">
              <span>{runs.length} runs</span>
              <span className="st-rail-meta-dot">·</span>
              <span>{savedSkills.length} skills</span>
              <span className="st-rail-meta-dot">·</span>
              <span>{spaces.length} spaces</span>
            </div>
          </div>
        </div>
      </aside>

      <div className="st-main">
        <div className="st-scroll">
          <div className="st-container">
            {!q && (
              <header className="st-main-header">
                <span className="st-main-kicker">{activeTabMeta.group}</span>
                <h2 className="st-page-title">{activeTabMeta.label}</h2>
                <p className="st-page-subtitle">{activeTabMeta.description}</p>
              </header>
            )}
            {q && (
              <header className="st-main-header">
                <span className="st-main-kicker">Search</span>
                <h2 className="st-page-title">Results for “{searchQuery.trim()}”</h2>
                <p className="st-page-subtitle">Showing matching settings across all categories.</p>
              </header>
            )}
          {/* 1. While Caryule Works */}
          {showSection('behavior') && (
          <section className="st-section" aria-labelledby="st-heading-behavior">
            <h2 id="st-heading-behavior" className="st-section-title">
              While Caryule works
            </h2>
            <div className="st-group">
              <SwitchRow
                id="st-ask-stuck"
                title="Ask me when it gets stuck"
                subtitle="If an agent needs you to sign in, enter a code, or solve a CAPTCHA, it pauses and prompts you."
                checked={securityPolicy.askWhenStuck}
                onToggle={() => updateSecurityPolicy({ askWhenStuck: !securityPolicy.askWhenStuck })}
              />
              <SwitchRow
                id="st-tidy-tabs"
                title="Tidy up when a task finishes"
                subtitle="Close temporary worker pages automatically once a run completes."
                checked={securityPolicy.tidyUpTabs}
                onToggle={() => updateSecurityPolicy({ tidyUpTabs: !securityPolicy.tidyUpTabs })}
              />
              <SwitchRow
                id="st-working-pill"
                title="Show when Caryule is working on a page"
                subtitle="Display a compact Take over pill inside watched pages so you can step in anytime."
                checked={securityPolicy.showWorkingBanner}
                onToggle={() =>
                  updateSecurityPolicy({ showWorkingBanner: !securityPolicy.showWorkingBanner })
                }
              />
            </div>
          </section>
          )}

          {/* 1b. AI & API Keys + External Agent Connections */}
          {showSection('ai') && (
          <section className="st-section" aria-labelledby="st-heading-ai">
            <div className="st-section-head">
              <h2 id="st-heading-ai" className="st-section-title">
                AI &amp; API Keys
              </h2>
              {maskedSavedKey && <span className="st-status-pill">{maskedSavedKey}</span>}
            </div>
            <form className="st-group" onSubmit={handleSaveApiSettings}>
              <div className="st-row">
                <div className="st-row-text">
                  <span className="st-row-title">Provider</span>
                  <span className="st-row-sub">
                    Each provider stores its own credentials and base URL independently.
                  </span>
                </div>
                <div className="st-row-control">
                  <SaaSSelect
                    value={apiProvider}
                    options={LLM_PROVIDER_OPTIONS}
                    onChange={handleSelectProvider}
                    ariaLabel="LLM provider"
                  />
                </div>
              </div>
              {(providerProfiles[apiProvider]?.supportsApiKey ??
                (apiProvider === 'openrouter' ||
                  apiProvider === 'anthropic' ||
                  apiProvider === 'openai' ||
                  apiProvider === 'claude-cli' ||
                  apiProvider === 'codex-cli')) && (
                <div className="st-row">
                  <div className="st-row-text">
                    <span className="st-row-title">API Key</span>
                    {maskedSavedKey && (
                      <span className="st-row-sub">Saved: {maskedSavedKey}</span>
                    )}
                  </div>
                  <div className="st-row-control">
                    <div className="st-key-field">
                      <input
                        type={showApiKey ? 'text' : 'password'}
                        className="st-input-mono"
                        placeholder={
                          apiProvider === 'anthropic' || apiProvider === 'claude-cli'
                            ? 'sk-ant-...'
                            : apiProvider === 'openai' || apiProvider === 'codex-cli'
                            ? 'sk-...'
                            : 'sk-or-v1-...'
                        }
                        value={apiKeyInput}
                        onChange={(e) => setApiKeyInput(e.target.value)}
                      />
                      <button
                        type="button"
                        className="st-btn"
                        onClick={() => setShowApiKey((v) => !v)}
                        aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                      >
                        {showApiKey ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {(providerProfiles[apiProvider]?.supportsCustomBaseUrl ??
                apiProvider !== 'agy-cli') && (
                <div className="st-row">
                  <div className="st-row-text">
                    <span className="st-row-title">Base URL</span>
                    <span className="st-row-sub">
                      Optional custom endpoint or proxy (e.g., LiteLLM, Ollama, gateway).
                    </span>
                  </div>
                  <div className="st-row-control">
                    <input
                      type="url"
                      className="st-input-mono"
                      placeholder={
                        providerProfiles[apiProvider]?.defaultBaseUrl || 'https://openrouter.ai/api/v1'
                      }
                      value={apiBaseUrlInput}
                      onChange={(e) => setApiBaseUrlInput(e.target.value)}
                    />
                  </div>
                </div>
              )}
              {(apiProvider === 'claude-cli' || apiProvider === 'codex-cli') && (
                <div className="st-row">
                  <div className="st-row-text">
                    <span className="st-row-title">CLI Dependency</span>
                    <span className="st-row-sub">
                      {providerProfiles[apiProvider]?.installed
                        ? `Detected on PATH (${providerProfiles[apiProvider]?.binary})`
                        : `Not found — install via: ${providerProfiles[apiProvider]?.installCmd || 'npm'}`}
                    </span>
                  </div>
                  <div className="st-row-control">
                    <span className="st-status-pill">
                      {providerProfiles[apiProvider]?.installed ? 'Installed' : 'Missing'}
                    </span>
                  </div>
                </div>
              )}
              {apiProvider === 'agy-cli' && cliStatus.agy && (
                <div className="st-row">
                  <div className="st-row-text">
                    <span className="st-row-title">Authentication</span>
                    <span className="st-row-sub">
                      {cliStatus.agyAuthenticated === false
                        ? 'Not signed in — connect Google to enable Antigravity inference.'
                        : cliStatus.agyAccount
                        ? `Signed in as ${cliStatus.agyAccount}`
                        : 'Connected to Antigravity CLI'}
                    </span>
                  </div>
                  <div className="st-row-control" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="st-status-pill">
                      {cliStatus.agyAuthenticated === false ? 'Signed out' : 'Authenticated'}
                    </span>
                    {cliStatus.agyAuthenticated === false ? (
                      <button
                        type="button"
                        className="st-btn-primary"
                        onClick={() => setAgyLoginModalOpen(true)}
                      >
                        <LogIn size={13} />
                        <span>Sign in</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="st-btn"
                        disabled={loggingOutAgy}
                        onClick={() => void handleLogoutAgy()}
                      >
                        <LogOut size={13} />
                        <span>{loggingOutAgy ? 'Signing out...' : 'Log out'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
              <div className="st-card-footer">
                <span className="st-footer-hint">{apiSaveNotice || ''}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    className="st-btn"
                    disabled={testingProvider}
                    onClick={() => void handleTestProvider()}
                  >
                    {testingProvider ? 'Testing...' : 'Test Connection'}
                  </button>
                  <button type="submit" className="st-btn-primary">
                    Save
                  </button>
                </div>
              </div>
            </form>

            <h2 className="st-section-title" style={{ marginTop: 18 }}>
              External Agents
            </h2>
            <div className="st-agent-grid">
              {AGENT_CLIENTS.map((client) => {
                const isCliReady =
                  (client.id === 'antigravity' && cliStatus.agy && cliStatus.agyAuthenticated !== false) ||
                  (client.id === 'claude' && cliStatus.claude) ||
                  (client.id === 'codex' && cliStatus.codex);
                const needsAgyAuth = client.id === 'antigravity' && cliStatus.agy && cliStatus.agyAuthenticated === false;
                return (
                  <div key={client.id} className="st-agent-card">
                    <div className="st-agent-meta">
                      <span className="st-agent-name">
                        {client.name}
                        {isCliReady && (
                          <span className="st-status-pill" style={{ marginLeft: 8 }}>
                            CLI Ready
                          </span>
                        )}
                        {needsAgyAuth && (
                          <span className="st-status-pill" style={{ marginLeft: 8 }}>
                            Sign in required
                          </span>
                        )}
                      </span>
                      <span className="st-agent-hint">{client.hint}</span>
                    </div>
                    <button
                      type="button"
                      className="st-btn"
                      onClick={() => handleCopyAgentConfig(client.id)}
                    >
                      {copiedClientId === client.id ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedClientId === client.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
          )}

          {/* 2. Isolated Spaces */}
          {showSection('spaces') && (
          <section className="st-section" aria-labelledby="st-heading-spaces">
            <div className="st-section-head">
              <h2 id="st-heading-spaces" className="st-section-title">
                Isolated spaces
              </h2>
              <button
                type="button"
                className="st-inline-link-btn"
                onClick={() => setShowAddSpace((v) => !v)}
              >
                {showAddSpace ? <X size={13} /> : <Plus size={13} />}
                <span>{showAddSpace ? 'Cancel' : 'New space'}</span>
              </button>
            </div>
            <div className="st-group">
              <div className="st-row">
                <div className="st-row-text">
                  <label htmlFor="st-active-space" className="st-row-title">
                    Active browser partition
                  </label>
                  <span className="st-row-sub">
                    Cookies, logins, and agent memory stay separated per Space on your device.
                  </span>
                </div>
                <div className="st-row-actions">
                  <div className="st-row-control">
                    <SaaSSelect
                      id="st-active-space"
                      variant="field"
                      align="end"
                      ariaLabel="Active Space"
                      value={activeSpaceId}
                      onChange={setActiveSpace}
                      options={spaces.map((sp) => ({ value: sp.id, label: sp.name }))}
                    />
                  </div>
                  <div
                    className="st-menu-anchor"
                    ref={openSpaceMenuId === `active:${activeSpaceObj.id}` ? spaceMenuRef : undefined}
                  >
                    <button
                      type="button"
                      className="st-icon-btn st-more-btn"
                      aria-haspopup="menu"
                      aria-expanded={openSpaceMenuId === `active:${activeSpaceObj.id}`}
                      aria-label={`Actions for ${activeSpaceObj.name}`}
                      title="Space actions"
                      onClick={() =>
                        setOpenSpaceMenuId((curr) =>
                          curr === `active:${activeSpaceObj.id}` ? null : `active:${activeSpaceObj.id}`
                        )
                      }
                    >
                      <MoreHorizontal size={15} />
                    </button>

                    {openSpaceMenuId === `active:${activeSpaceObj.id}` && (
                      <div className="st-action-menu" role="menu">
                        <button
                          type="button"
                          role="menuitem"
                          className="st-action-menu-item"
                          onClick={() => handleStartEditSpace(activeSpaceObj)}
                        >
                          <Pencil size={13} />
                          <span>Edit space</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="st-action-menu-item"
                          onClick={() => {
                            duplicateSpace(activeSpaceObj.id);
                            setOpenSpaceMenuId(null);
                          }}
                        >
                          <Copy size={13} />
                          <span>Duplicate space</span>
                        </button>
                        {!isDefaultSpaceId(activeSpaceObj.id) && (
                          <button
                            type="button"
                            role="menuitem"
                            className="st-action-menu-item is-danger"
                            onClick={() => {
                              setOpenSpaceMenuId(null);
                              setConfirmDelete({
                                kind: 'space',
                                id: activeSpaceObj.id,
                                label: activeSpaceObj.name,
                              });
                            }}
                          >
                            <Trash2 size={13} />
                            <span>Delete space</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {spaces.length > 4 && (
                <div className="st-spaces-chips-row" role="list" aria-label="Custom spaces">
                  {spaces.slice(4).map((sp) => {
                    const chipMenuKey = `chip:${sp.id}`;
                    const isMenuOpen = openSpaceMenuId === chipMenuKey;
                    return (
                      <span
                        key={sp.id}
                        role="listitem"
                        className={`st-space-chip ${sp.id === activeSpaceId ? 'is-active' : ''}`}
                      >
                        <button
                          type="button"
                          className="st-space-chip-select"
                          onClick={() => setActiveSpace(sp.id)}
                          title={sp.name}
                        >
                          {sp.name}
                        </button>
                        <span
                          className="st-menu-anchor"
                          ref={isMenuOpen ? spaceMenuRef : undefined}
                        >
                          <button
                            type="button"
                            className="st-space-chip-more"
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            aria-label={`More actions for ${sp.name}`}
                            title="Space actions"
                            onClick={() => setOpenSpaceMenuId(isMenuOpen ? null : chipMenuKey)}
                          >
                            <MoreHorizontal size={12} />
                          </button>

                          {isMenuOpen && (
                            <div className="st-action-menu" role="menu">
                              <button
                                type="button"
                                role="menuitem"
                                className="st-action-menu-item"
                                onClick={() => {
                                  setActiveSpace(sp.id);
                                  setOpenSpaceMenuId(null);
                                }}
                              >
                                <Play size={12} />
                                <span>Switch to space</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                className="st-action-menu-item"
                                onClick={() => handleStartEditSpace(sp)}
                              >
                                <Pencil size={12} />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                className="st-action-menu-item"
                                onClick={() => {
                                  duplicateSpace(sp.id);
                                  setOpenSpaceMenuId(null);
                                }}
                              >
                                <Copy size={12} />
                                <span>Duplicate</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                className="st-action-menu-item is-danger"
                                onClick={() => {
                                  setOpenSpaceMenuId(null);
                                  setConfirmDelete({
                                    kind: 'space',
                                    id: sp.id,
                                    label: sp.name,
                                  });
                                }}
                              >
                                <Trash2 size={12} />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </span>
                      </span>
                    );
                  })}
                </div>
              )}

              {editingSpaceId && (
                <form onSubmit={handleSaveEditSpace} className="st-inline-form">
                  <input
                    type="text"
                    className="st-input"
                    maxLength={24}
                    placeholder="Space name (max 24 chars)"
                    aria-label="Edit space name"
                    value={editSpaceName}
                    onChange={(e) => setEditSpaceName(e.target.value)}
                  />
                  <input
                    type="text"
                    className="st-input st-flex-1"
                    placeholder="Purpose (optional)"
                    aria-label="Edit space description"
                    value={editSpaceDesc}
                    onChange={(e) => setEditSpaceDesc(e.target.value)}
                  />
                  <button
                    type="button"
                    className="st-btn"
                    onClick={() => setEditingSpaceId(null)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="st-btn" disabled={!editSpaceName.trim()}>
                    Save changes
                  </button>
                </form>
              )}

              {showAddSpace && (
                <form onSubmit={handleCreateSpace} className="st-inline-form">
                  <input
                    type="text"
                    className="st-input"
                    maxLength={24}
                    placeholder="Space name (max 24 chars)"
                    aria-label="New space name"
                    value={newSpaceName}
                    onChange={(e) => setNewSpaceName(e.target.value)}
                  />
                  <input
                    type="text"
                    className="st-input st-flex-1"
                    placeholder="Purpose (optional)"
                    aria-label="New space description"
                    value={newSpaceDesc}
                    onChange={(e) => setNewSpaceDesc(e.target.value)}
                  />
                  <button type="submit" className="st-btn" disabled={!newSpaceName.trim()}>
                    Create
                  </button>
                </form>
              )}
            </div>
          </section>
          )}

          {/* 3. Security & Local Credential Vault */}
          {showSection('security') && (
          <section className="st-section" aria-labelledby="st-heading-security">
            <div className="st-section-head">
              <h2 id="st-heading-security" className="st-section-title">
                Security &amp; local vault
              </h2>
              <button
                type="button"
                className="st-inline-link-btn"
                onClick={() => setShowAddLogin((v) => !v)}
              >
                {showAddLogin ? <X size={13} /> : <Plus size={13} />}
                <span>{showAddLogin ? 'Cancel' : 'Add login'}</span>
              </button>
            </div>
            <div className="st-group">
              <SwitchRow
                id="st-ssrf-guard"
                title="SSRF & private network guard"
                subtitle="Block 127.0.0.1, 169.254.169.254, and local intranet targets before navigation."
                checked={securityPolicy.ssrfGuard}
                onToggle={() => updateSecurityPolicy({ ssrfGuard: !securityPolicy.ssrfGuard })}
              />

              <div className="st-row">
                <div className="st-row-text">
                  <label htmlFor="st-hitl-mode" className="st-row-title">
                    Approval sensitivity
                  </label>
                  <span className="st-row-sub">
                    Choose which external website mutations pause for your confirmation.
                  </span>
                </div>
                <div className="st-row-control">
                  <SaaSSelect
                    id="st-hitl-mode"
                    variant="field"
                    align="end"
                    ariaLabel="Approval sensitivity"
                    value={securityPolicy.hitlMode}
                    onChange={(v) =>
                      updateSecurityPolicy({
                        hitlMode: v as SecurityPolicySettings['hitlMode'],
                      })
                    }
                    options={[
                      { value: 'always_mutations', label: 'All External Mutations' },
                      { value: 'payments_and_submits', label: 'Payments & Form Submits' },
                      { value: 'minimal', label: 'Critical Deletes Only' },
                    ]}
                  />
                </div>
              </div>

              <SwitchRow
                id="st-local-vault"
                title="Local encrypted credential vault"
                subtitle="Stored only on this device. Secrets inject straight into DOM fields and never reach the LLM."
                checked={securityPolicy.localVaultEnabled}
                onToggle={() =>
                  updateSecurityPolicy({ localVaultEnabled: !securityPolicy.localVaultEnabled })
                }
              />

              {vaultCredentials.map((cred) => {
                const spaceName = spaces.find((s) => s.id === cred.spaceId)?.name || 'Default';
                return (
                  <div key={cred.id} className="st-row st-subrow">
                    <div className="st-row-text">
                      <span className="st-row-title">{cred.domain}</span>
                      <span className="st-row-sub">
                        {cred.username} · {spaceName}
                      </span>
                    </div>
                    <div className="st-row-actions">
                      <SaaSSelect
                        variant="pill"
                        align="end"
                        ariaLabel={`Permission for ${cred.domain}`}
                        value={cred.permission}
                        onChange={(v) => updateVaultPermission(cred.id, v as VaultPermission)}
                        options={VAULT_PERMISSION_OPTIONS}
                      />
                      <button
                        type="button"
                        className="st-btn"
                        onClick={() => void handleAutofillVaultCredential(cred.id, cred.domain)}
                        title={`Autofill ${cred.domain} in active tab`}
                      >
                        <KeyRound size={12} />
                        <span>Autofill</span>
                      </button>
                      <button
                        type="button"
                        className="st-icon-btn"
                        onClick={() =>
                          setConfirmDelete({
                            kind: 'vault',
                            id: cred.id,
                            label: cred.domain,
                          })
                        }
                        aria-label={`Remove ${cred.domain} credential`}
                        title="Remove"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}

              {showAddLogin && (
                <form onSubmit={handleAddVaultCredential} className="st-inline-form">
                  <input
                    type="text"
                    className="st-input"
                    placeholder="Site (e.g. linear.app)"
                    aria-label="Credential domain"
                    value={vaultDomain}
                    onChange={(e) => setVaultDomain(e.target.value)}
                  />
                  <input
                    type="text"
                    className="st-input st-flex-1"
                    placeholder="Account / email"
                    aria-label="Credential account"
                    value={vaultUsername}
                    onChange={(e) => setVaultUsername(e.target.value)}
                  />
                  <input
                    type="password"
                    className="st-input"
                    placeholder="Password (OS-encrypted)"
                    aria-label="Credential password"
                    value={vaultPassword}
                    onChange={(e) => setVaultPassword(e.target.value)}
                  />
                  <SaaSSelect
                    variant="pill"
                    align="end"
                    ariaLabel="Permission rule"
                    value={vaultPerm}
                    onChange={(v) => setVaultPerm(v as VaultPermission)}
                    options={VAULT_PERMISSION_OPTIONS}
                  />
                  <button
                    type="submit"
                    className="st-btn"
                    disabled={!vaultDomain.trim() || !vaultUsername.trim()}
                  >
                    Save
                  </button>
                </form>
              )}
              {vaultFillNotice && (
                <div className="st-card-footer">
                  <span className="st-footer-hint">{vaultFillNotice}</span>
                </div>
              )}
            </div>
          </section>
          )}

          {/* 4. Local Skills & Fast Replay */}
          {showSection('skills') && (
          <section className="st-section" aria-labelledby="st-heading-skills">
            <div className="st-section-head">
              <h2 id="st-heading-skills" className="st-section-title">
                Saved skills
              </h2>
              <button
                type="button"
                className="st-inline-link-btn"
                onClick={() => setShowAddSkill((v) => !v)}
              >
                {showAddSkill ? <X size={13} /> : <Plus size={13} />}
                <span>{showAddSkill ? 'Cancel' : 'New skill'}</span>
              </button>
            </div>
            <div className="st-group">
              {savedSkills.length === 0 ? (
                <div className="st-row">
                  <div className="st-row-text">
                    <span className="st-row-title">No saved skills yet</span>
                    <span className="st-row-sub">
                      Save any completed task as a skill to replay repetitive workflows with minimal tokens.
                    </span>
                  </div>
                </div>
              ) : (
                savedSkills.map((sk) => (
                  <div key={sk.id} className="st-row">
                    <div className="st-row-text">
                      <span className="st-row-title">{sk.name}</span>
                      <span className="st-row-sub">
                        {sk.domain} · {sk.stepsCount} steps · ~{sk.estimatedTokensSaved.toLocaleString()} tokens saved · {sk.runCount} runs
                      </span>
                    </div>
                    <div className="st-row-actions">
                      <button
                        type="button"
                        className="st-btn"
                        onClick={() => handleRunSkill(sk.id, sk.goalTemplate)}
                      >
                        <Play size={12} />
                        <span>Run</span>
                      </button>
                      <button
                        type="button"
                        className="st-icon-btn"
                        onClick={() =>
                          setConfirmDelete({
                            kind: 'skill',
                            id: sk.id,
                            label: sk.name,
                          })
                        }
                        aria-label={`Delete skill ${sk.name}`}
                        title="Delete skill"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}

              {showAddSkill && (
                <form onSubmit={handleAddSkill} className="st-inline-form">
                  <input
                    type="text"
                    className="st-input"
                    placeholder="Skill name"
                    aria-label="New skill name"
                    value={skillName}
                    onChange={(e) => setSkillName(e.target.value)}
                  />
                  <input
                    type="text"
                    className="st-input"
                    placeholder="Site (github.com)"
                    aria-label="New skill domain"
                    value={skillDomain}
                    onChange={(e) => setSkillDomain(e.target.value)}
                  />
                  <input
                    type="text"
                    className="st-input st-flex-1"
                    placeholder="Goal prompt template..."
                    aria-label="New skill goal prompt"
                    value={skillPrompt}
                    onChange={(e) => setSkillPrompt(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="st-btn"
                    disabled={!skillName.trim() || !skillPrompt.trim()}
                  >
                    Save
                  </button>
                </form>
              )}
            </div>
          </section>
          )}

          {/* 5. Appearance & Defaults */}
          {showSection('appearance') && (
          <section className="st-section" aria-labelledby="st-heading-appearance">
            <h2 id="st-heading-appearance" className="st-section-title">
              Appearance &amp; defaults
            </h2>
            <div className="st-group">
              <div className="st-row">
                <div className="st-row-text">
                  <span className="st-row-title">Theme</span>
                  <span className="st-row-sub">
                    Switch between lifted-graphite dark mode and soft neutral light mode.
                  </span>
                </div>
                <div className="saas-segmented" role="group" aria-label="Theme">
                  <button
                    type="button"
                    className={`saas-segmented-btn ${theme === 'light' ? 'is-active' : ''}`}
                    aria-pressed={theme === 'light'}
                    onClick={() => setTheme('light')}
                  >
                    <Sun size={14} />
                    <span>Light</span>
                  </button>
                  <button
                    type="button"
                    className={`saas-segmented-btn ${theme === 'dark' ? 'is-active' : ''}`}
                    aria-pressed={theme === 'dark'}
                    onClick={() => setTheme('dark')}
                  >
                    <Moon size={14} />
                    <span>Dark</span>
                  </button>
                </div>
              </div>

              <div className="st-row">
                <div className="st-row-text">
                  <label htmlFor="st-search-engine" className="st-row-title">
                    Default search engine
                  </label>
                  <span className="st-row-sub">
                    Used when searching directly from the Home composer or address bar.
                  </span>
                </div>
                <div className="st-row-control">
                  <SaaSSelect
                    id="st-search-engine"
                    variant="field"
                    align="end"
                    ariaLabel="Default search engine"
                    value={searchEngine}
                    onChange={(v) => setSearchEngine(v as SearchEngineOption)}
                    options={[
                      { value: 'google', label: 'Google' },
                      { value: 'duckduckgo', label: 'DuckDuckGo' },
                      { value: 'bing', label: 'Bing' },
                    ]}
                  />
                </div>
              </div>

              <div className="st-row">
                <div className="st-row-text">
                  <span className="st-row-title">Default reasoning model</span>
                  <span className="st-row-sub">
                    Preferred model used for orchestration and tab copilot runs.
                  </span>
                </div>
                <ModelSelector
                  variant="pills"
                  value={selectedModel}
                  onChange={setSelectedModel}
                  ariaLabel="Default reasoning model"
                />
              </div>
            </div>
          </section>
          )}

          {/* 6. History & Local Storage */}
          {showSection('storage') && (
          <section className="st-section" aria-labelledby="st-heading-storage">
            <h2 id="st-heading-storage" className="st-section-title">
              History &amp; storage
            </h2>
            <div className="st-group">
              <div className="st-row">
                <div className="st-row-text">
                  <label htmlFor="st-retention" className="st-row-title">
                    Keep task history for
                  </label>
                  <span className="st-row-sub">
                    Older completed runs and step logs are stored locally on this computer only.
                  </span>
                </div>
                <div className="st-row-control">
                  <SaaSSelect
                    id="st-retention"
                    variant="field"
                    align="end"
                    ariaLabel="Keep task history for"
                    value={String(securityPolicy.historyRetentionDays)}
                    onChange={(v) =>
                      updateSecurityPolicy({
                        historyRetentionDays: Number(v) as 7 | 30 | 90,
                      })
                    }
                    options={[
                      { value: '7', label: '7 days' },
                      { value: '30', label: '30 days' },
                      { value: '90', label: '90 days' },
                    ]}
                  />
                </div>
              </div>

              <div className="st-row">
                <div className="st-row-text">
                  <span className="st-row-title">On-device data</span>
                  <span className="st-row-sub">
                    {cleanupNotice ||
                      `${runs.length} runs saved locally · ${totalTokensSaved.toLocaleString()} tokens saved via skills`}
                  </span>
                </div>
                <button type="button" className="st-btn" onClick={handleCleanupRetention}>
                  Clean up now
                </button>
              </div>
            </div>
          </section>
          )}

          {/* 7. Keyboard Shortcuts */}
          {showSection('shortcuts') && (
          <section className="st-section" aria-labelledby="st-heading-shortcuts">
            <h2 id="st-heading-shortcuts" className="st-section-title">
              Keyboard shortcuts
            </h2>
            <div className="st-group">
              {SHORTCUTS.map((item) => (
                <div key={item.action} className="st-row st-compact-row">
                  <span className="st-row-title">{item.action}</span>
                  <kbd className="st-kbd">{item.keys}</kbd>
                </div>
              ))}
            </div>
          </section>
          )}
        </div>
      </div>
      </div>

      <AgyAuthDialog
        open={agyLoginModalOpen}
        onAuthenticated={async () => {
          setAgyLoginModalOpen(false);
          const backendUrl = useAgentStore.getState().backendUrl;
          await fetch(`${backendUrl}/api/models/discover`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ provider: 'agy-cli' }),
          }).catch(() => {});
          try {
            sessionStorage.setItem('carule-return-page', 'profile');
            sessionStorage.setItem('carule-return-settings-tab', 'ai');
          } catch {
            // ignore storage errors
          }
          window.location.reload();
        }}
        onClose={() => setAgyLoginModalOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={
          confirmDelete?.kind === 'space'
            ? `Delete space "${confirmDelete.label}"?`
            : confirmDelete?.kind === 'vault'
            ? `Remove login for "${confirmDelete.label}"?`
            : `Delete skill "${confirmDelete?.label || ''}"?`
        }
        message={
          confirmDelete?.kind === 'space'
            ? 'This removes the isolated Space and resets tabs using it back to Default. Saved browser sessions inside this partition will no longer be linked.'
            : confirmDelete?.kind === 'vault'
            ? 'Agents will no longer be able to use or request permission for this local vault login.'
            : 'This removes the saved skill macro from your local library. You can always re-save it from History later.'
        }
        confirmLabel="Delete"
        danger
        onConfirm={handleConfirmDeletion}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
};

export default ProfilePage;
