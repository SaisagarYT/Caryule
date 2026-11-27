import React from 'react';
import { Shield, Moon, Sun, Check, Sparkles, Keyboard } from 'lucide-react';
import { useBrowserStore } from '../../store/useBrowserStore';
import type { AgentModel, SearchEngineOption } from '../../types';
import './ProfilePage.css';

const AGENT_MODELS: Array<{ id: AgentModel; label: string }> = [
  { id: 'magic', label: 'Auto' },
  { id: 'in-depth', label: 'Sonnet 3.5' },
  { id: 'holistic', label: 'GPT-4o' },
  { id: 'fast', label: 'Haiku 3.5' },
];

const SHORTCUTS = [
  { action: 'Focus address bar', keys: 'Ctrl + L' },
  { action: 'Open new tab', keys: 'Ctrl + T' },
  { action: 'Reload active tab', keys: 'Ctrl + R' },
  { action: 'Navigate back / forward', keys: 'Alt + ← / →' },
];

export const ProfilePage: React.FC = () => {
  const { theme, setTheme, searchEngine, setSearchEngine, selectedModel, setSelectedModel } =
    useBrowserStore();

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
                <div className="profile-model-selector-row" role="group" aria-label="Default AI model">
                  {AGENT_MODELS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`profile-model-btn ${selectedModel === m.id ? 'active' : ''}`}
                      aria-pressed={selectedModel === m.id}
                      onClick={() => setSelectedModel(m.id)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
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
