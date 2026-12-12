import React, { useState } from 'react';
import {
  Shield,
  Moon,
  Sun,
  Check,
  Sparkles,
  Keyboard,
  Layers,
  KeyRound,
  Server,
  Download,
  Plus,
} from 'lucide-react';
import { useBrowserStore } from '../../store/useBrowserStore';
import { useAgentStore } from '../../store/useAgentStore';
import { ModelSelector } from '../common/ModelSelector';
import type { SearchEngineOption } from '../../types';
import type { ExecutionMode, SecurityPolicySettings } from '../../types/agent';
import './ProfilePage.css';

const SHORTCUTS = [
  { action: 'Focus address bar', keys: 'Ctrl + L' },
  { action: 'Open new tab', keys: 'Ctrl + T' },
  { action: 'Reload active tab', keys: 'Ctrl + R' },
  { action: 'Navigate back / forward', keys: 'Alt + ← / →' },
];

export const ProfilePage: React.FC = () => {
  const { theme, setTheme, searchEngine, setSearchEngine, selectedModel, setSelectedModel } =
    useBrowserStore();
  const {
    spaces,
    activeSpaceId,
    setActiveSpace,
    createSpace,
    securityPolicy,
    updateSecurityPolicy,
    executionMode,
    setExecutionMode,
    backendUrl,
    setBackendUrl,
    runs,
  } = useAgentStore();

  const [newSpaceName, setNewSpaceName] = useState('');
  const [newSpaceDesc, setNewSpaceDesc] = useState('');
  const [draftBackendUrl, setDraftBackendUrl] = useState(backendUrl);

  const handleCreateSpace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpaceName.trim()) return;
    createSpace(newSpaceName, newSpaceDesc);
    setNewSpaceName('');
    setNewSpaceDesc('');
  };

  const handleSaveEndpoint = (e: React.FormEvent) => {
    e.preventDefault();
    setBackendUrl(draftBackendUrl);
  };

  const handleExportBenchmarks = (format: 'json' | 'csv') => {
    const completed = runs.filter((r) => Boolean(r.metrics));
    let payload = '';
    let mime = 'application/json;charset=utf-8';
    let ext = 'json';

    if (format === 'json') {
      payload = JSON.stringify(
        completed.map((r) => ({
          runId: r.id,
          goal: r.goal,
          intent: r.intent,
          spaceId: r.spaceId,
          subTaskCount: r.subTasks.length,
          status: r.status,
          metrics: r.metrics,
        })),
        null,
        2
      );
    } else {
      mime = 'text/csv;charset=utf-8';
      ext = 'csv';
      const header =
        'runId,goal,intent,subTasks,status,concurrentMs,sequentialEstimateMs,timeSavedMs,speedupPercent,totalSteps,recoveredSteps,tokenBudgetUsed';
      const rows = completed.map((r) => {
        const m = r.metrics!;
        const safeGoal = `"${r.goal.replace(/"/g, '""')}"`;
        return [
          r.id,
          safeGoal,
          r.intent,
          r.subTasks.length,
          r.status,
          m.concurrentDurationMs,
          m.sequentialEstimateMs,
          m.timeSavedMs,
          m.speedupPercent,
          m.totalSteps,
          m.recoveredSteps,
          m.tokenBudgetUsed,
        ].join(',');
      });
      payload = [header, ...rows].join('\n');
    }

    const blob = new Blob([payload], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `carule-benchmarks.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="profile-page-container">
      <div className="profile-page-scrollable">
        <div className="profile-page-inner">
          <div className="profile-user-card">
            <div className="profile-avatar-circle">
              <span className="profile-avatar-initials">SS</span>
              <span className="profile-online-badge" aria-label="Online" />
            </div>
            <div className="profile-user-info">
              <div className="flex items-center gap-2">
                <h2 className="profile-user-name">Sai Sankar</h2>
                <span className="profile-tier-badge">Pro Agentic</span>
              </div>
              <p className="profile-user-email">saisankar@carule.ai</p>
            </div>
          </div>

          <div className="profile-settings-grid">
            {/* Multi-Identity Spaces Manager */}
            <div className="profile-setting-card full-width">
              <div className="profile-card-header">
                <Layers size={16} />
                <h3 className="profile-card-title">Multi-Identity Isolated Spaces</h3>
              </div>

              <div className="profile-spaces-grid">
                {spaces.map((sp) => {
                  const isActive = sp.id === activeSpaceId;
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      className={`profile-space-card ${isActive ? 'active' : ''}`}
                      aria-pressed={isActive}
                      onClick={() => setActiveSpace(sp.id)}
                    >
                      <div className="profile-space-top">
                        <span className="profile-space-name">{sp.name}</span>
                        <code className="profile-space-partition">{sp.partition}</code>
                      </div>
                      <p className="profile-space-desc">{sp.description}</p>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleCreateSpace} className="profile-space-form">
                <input
                  type="text"
                  className="profile-input-control"
                  placeholder="New space name (e.g. Client)"
                  aria-label="New space name"
                  value={newSpaceName}
                  onChange={(e) => setNewSpaceName(e.target.value)}
                />
                <input
                  type="text"
                  className="profile-input-control flex-1"
                  placeholder="Partition purpose..."
                  aria-label="New space description"
                  value={newSpaceDesc}
                  onChange={(e) => setNewSpaceDesc(e.target.value)}
                />
                <button type="submit" className="profile-action-btn" disabled={!newSpaceName.trim()}>
                  <Plus size={14} />
                  <span>Create Space</span>
                </button>
              </form>
            </div>

            {/* Security, Guardrails & Infisical Vault */}
            <div className="profile-setting-card">
              <div className="profile-card-header">
                <Shield size={16} />
                <h3 className="profile-card-title">Security &amp; Guardrails Policy</h3>
              </div>

              <div className="profile-toggle-row">
                <div>
                  <span id="ssrf-guard-label" className="profile-field-label block">
                    SSRF &amp; Private IP Guard
                  </span>
                  <span className="profile-field-sub">
                    Block 127.0.0.1, 169.254.169.254, and RFC-1918 targets via url-policy.js
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={securityPolicy.ssrfGuard}
                  aria-labelledby="ssrf-guard-label"
                  className={`profile-switch ${securityPolicy.ssrfGuard ? 'is-on' : ''}`}
                  onClick={() => updateSecurityPolicy({ ssrfGuard: !securityPolicy.ssrfGuard })}
                >
                  <span className="profile-switch-thumb" />
                </button>
              </div>

              <div className="profile-field-group">
                <label htmlFor="profile-hitl-mode" className="profile-field-label">
                  HITL Approval Sensitivity
                </label>
                <select
                  id="profile-hitl-mode"
                  className="profile-select-control"
                  value={securityPolicy.hitlMode}
                  onChange={(e) =>
                    updateSecurityPolicy({
                      hitlMode: e.target.value as SecurityPolicySettings['hitlMode'],
                    })
                  }
                >
                  <option value="always_mutations">All External Mutations</option>
                  <option value="payments_and_submits">Payments &amp; Form Submits</option>
                  <option value="minimal">Critical Deletes Only</option>
                </select>
              </div>

              <div className="profile-vault-card">
                <div className="flex items-center gap-2">
                  <KeyRound size={15} className="text-[var(--text-2)]" />
                  <span className="profile-field-label">@infisical/sdk Credential Vault</span>
                  <span className="profile-vault-pill">
                    {securityPolicy.infisicalConnected ? 'Vault Active' : 'Disconnected'}
                  </span>
                </div>
                <p className="profile-field-sub">
                  Secrets are injected at DOM execution time and never serialized into LLM prompts or UI state.
                </p>
                <button
                  type="button"
                  className="profile-action-btn self-start"
                  onClick={() =>
                    updateSecurityPolicy({ infisicalConnected: !securityPolicy.infisicalConnected })
                  }
                >
                  {securityPolicy.infisicalConnected ? 'Simulate Disconnect' : 'Reconnect Vault'}
                </button>
              </div>
            </div>

            {/* Backend, OpenRouter LLM & Benchmark Export */}
            <div className="profile-setting-card">
              <div className="profile-card-header">
                <Server size={16} />
                <h3 className="profile-card-title">Orchestrator Backend &amp; Benchmarks</h3>
              </div>

              <div className="profile-field-group">
                <span className="profile-field-label">Execution Mode</span>
                <div className="saas-segmented" role="group" aria-label="Execution Mode">
                  {(['simulation', 'live'] as ExecutionMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`saas-segmented-btn ${executionMode === mode ? 'is-active' : ''}`}
                      aria-pressed={executionMode === mode}
                      onClick={() => setExecutionMode(mode)}
                    >
                      {mode === 'simulation' ? 'Simulation Engine' : 'Live Backend (Port 8000)'}
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleSaveEndpoint} className="profile-field-group">
                <label htmlFor="profile-backend-url" className="profile-field-label">
                  Orchestrator Endpoint (OpenRouter / Llama 3.3)
                </label>
                <div className="flex gap-2">
                  <input
                    id="profile-backend-url"
                    type="url"
                    className="profile-input-control flex-1"
                    value={draftBackendUrl}
                    onChange={(e) => setDraftBackendUrl(e.target.value)}
                  />
                  <button type="submit" className="profile-action-btn">
                    Save
                  </button>
                </div>
              </form>

              <div className="profile-field-group">
                <span className="profile-field-label">
                  Benchmark Evaluation Export ({runs.filter((r) => Boolean(r.metrics)).length} runs)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="profile-action-btn"
                    onClick={() => handleExportBenchmarks('json')}
                  >
                    <Download size={13} />
                    <span>Export JSON</span>
                  </button>
                  <button
                    type="button"
                    className="profile-action-btn"
                    onClick={() => handleExportBenchmarks('csv')}
                  >
                    <Download size={13} />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Theme & Appearance Card */}
            <div className="profile-setting-card full-width">
              <div className="profile-card-header">
                <Sparkles size={16} />
                <h3 className="profile-card-title">Appearance &amp; Theme</h3>
              </div>
              <div className="profile-field-group">
                <span className="profile-field-label">Interface Mode</span>
                <div className="profile-theme-grid">
                  <button
                    type="button"
                    className={`profile-theme-card ${theme === 'dark' ? 'active' : ''}`}
                    aria-pressed={theme === 'dark'}
                    onClick={() => setTheme('dark')}
                  >
                    <div className="profile-theme-card-top">
                      <Moon size={16} />
                      <span className="profile-theme-card-title">Dark Mode</span>
                      {theme === 'dark' && <Check size={14} className="ml-auto text-[var(--text)]" />}
                    </div>
                    <p className="profile-theme-card-desc">
                      Lifted graphite surfaces with subtle tactile borders and low eye-strain.
                    </p>
                  </button>

                  <button
                    type="button"
                    className={`profile-theme-card ${theme === 'light' ? 'active' : ''}`}
                    aria-pressed={theme === 'light'}
                    onClick={() => setTheme('light')}
                  >
                    <div className="profile-theme-card-top">
                      <Sun size={16} />
                      <span className="profile-theme-card-title">Light Mode</span>
                      {theme === 'light' && <Check size={14} className="ml-auto text-[var(--text)]" />}
                    </div>
                    <p className="profile-theme-card-desc">
                      Luminous, high-contrast surfaces for crisp daytime productivity.
                    </p>
                  </button>
                </div>
              </div>
            </div>

            {/* Browser Preferences */}
            <div className="profile-setting-card">
              <div className="profile-card-header">
                <Shield size={16} />
                <h3 className="profile-card-title">Browser Preferences</h3>
              </div>
              <div className="profile-field-group">
                <label htmlFor="profile-search-engine" className="profile-field-label">
                  Default Search Engine
                </label>
                <select
                  id="profile-search-engine"
                  className="profile-select-control"
                  value={searchEngine}
                  onChange={(e) => setSearchEngine(e.target.value as SearchEngineOption)}
                >
                  <option value="google">Google</option>
                  <option value="duckduckgo">DuckDuckGo</option>
                  <option value="bing">Bing</option>
                </select>
              </div>
            </div>

            {/* Default AI Copilot Model */}
            <div className="profile-setting-card">
              <div className="profile-card-header">
                <Sparkles size={16} />
                <h3 className="profile-card-title">AI Copilot Defaults</h3>
              </div>
              <div className="profile-field-group">
                <span className="profile-field-label">Default Reasoning Model</span>
                <ModelSelector
                  variant="pills"
                  value={selectedModel}
                  onChange={setSelectedModel}
                  ariaLabel="Default AI model"
                />
              </div>
            </div>

            {/* Keyboard Shortcuts */}
            <div className="profile-setting-card full-width">
              <div className="profile-card-header">
                <Keyboard size={16} />
                <h3 className="profile-card-title">Keyboard Shortcuts</h3>
              </div>
              <div className="profile-shortcuts-table">
                {SHORTCUTS.map((item) => (
                  <div key={item.action} className="profile-shortcut-entry">
                    <span className="profile-shortcut-action">{item.action}</span>
                    <kbd className="profile-kbd">{item.keys}</kbd>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProfilePage;
