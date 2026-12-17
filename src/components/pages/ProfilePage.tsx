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
} from 'lucide-react';
import { useBrowserStore } from '../../store/useBrowserStore';
import { useAgentStore } from '../../store/useAgentStore';
import { executeGoal } from '../../services/agentApi';
import { ModelSelector } from '../common/ModelSelector';
import { SaaSSelect } from '../common/SaaSSelect';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import type { SearchEngineOption } from '../../types';
import type { SecurityPolicySettings, VaultPermission, WorkspaceSpace } from '../../types/agent';
import './ProfilePage.css';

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
  const [vaultPerm, setVaultPerm] = useState<VaultPermission>('ask');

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

  const handleAddVaultCredential = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDomain = vaultDomain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (!cleanDomain || !vaultUsername.trim()) return;
    addVaultCredential({
      domain: cleanDomain,
      username: vaultUsername.trim(),
      spaceId: activeSpaceId,
      permission: vaultPerm,
    });
    setVaultDomain('');
    setVaultUsername('');
    setVaultPerm('ask');
    setShowAddLogin(false);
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

  return (
    <div className="st-page">
      <div className="st-scroll">
        <div className="st-container">
          <h1 className="st-page-title">Settings</h1>

          {/* 1. While Carule Works */}
          <section className="st-section" aria-labelledby="st-heading-behavior">
            <h2 id="st-heading-behavior" className="st-section-title">
              While Carule works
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
                title="Show when Carule is working on a page"
                subtitle="Display a compact Take over pill inside watched pages so you can step in anytime."
                checked={securityPolicy.showWorkingBanner}
                onToggle={() =>
                  updateSecurityPolicy({ showWorkingBanner: !securityPolicy.showWorkingBanner })
                }
              />
            </div>
          </section>

          {/* 2. Isolated Spaces */}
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

          {/* 3. Security & Local Credential Vault */}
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
            </div>
          </section>

          {/* 4. Local Skills & Fast Replay */}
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

          {/* 5. Appearance & Defaults */}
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

          {/* 6. History & Local Storage */}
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

          {/* 7. Keyboard Shortcuts */}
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
        </div>
      </div>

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
