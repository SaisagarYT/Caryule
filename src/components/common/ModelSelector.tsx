import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, ChevronRight, Cpu, LogIn, RefreshCw } from 'lucide-react';
import { useAgentStore } from '../../store/useAgentStore';
import { useBrowserStore } from '../../store/useBrowserStore';
import type { AgentModel } from '../../types';
import './ModelSelector.css';

export interface AgentModelMeta {
  id: AgentModel;
  name: string;
  shortLabel: string;
  icon: React.ReactNode;
}

export const AGENT_MODEL_OPTIONS: AgentModelMeta[] = [];

export interface ModelLevelOption {
  id: string;
  level: string;
  label: string;
}

export interface ModelGroup {
  baseId: string;
  name: string;
  levelCategory?: string;
  levels: ModelLevelOption[];
  defaultModelId: string;
  providerId?: string;
  providerName?: string;
}

interface ModelTierInfo {
  name: string;
  id?: string;
  upgradeUri?: string;
}

interface ModelSelectorProps {
  value: AgentModel;
  onChange: (model: AgentModel) => void;
  variant?: 'inline' | 'pills' | 'radix';
  ariaLabel?: string;
}

/**
 * Auth-gated two-tier Model + Thinking-effort selector driven strictly by live backend/ACP discovery
 * (works across any provider and plan without hardcoded model lists).
 */
export const ModelSelector: React.FC<ModelSelectorProps> = ({ ariaLabel = 'Reasoning model' }) => {
  const [open, setOpen] = useState(false);
  const [activeProvider, setActiveProvider] = useState<string>('local');
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(true);
  const [configuredModel, setConfiguredModel] = useState<string>('');
  const [storedModels, setStoredModels] = useState<Array<{ id: string; label: string }>>([]);
  const [modelGroups, setModelGroups] = useState<ModelGroup[]>([]);
  const [tierInfo, setTierInfo] = useState<ModelTierInfo | null>(null);
  const [hoveredBaseId, setHoveredBaseId] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string>('');
  const [refreshing, setRefreshing] = useState(false);
  const [menuPos, setMenuPos] = useState<{
    left: number;
    right: number;
    bottom: number;
    mainWidth: number;
    flipSub: boolean;
  }>({
    left: 16,
    right: 16,
    bottom: 80,
    mainWidth: 256,
    flipSub: false,
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const modelProviderMapRef = useRef<Map<string, string>>(new Map());

  const scheduleClearHover = () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      setHoveredBaseId(null);
    }, 140);
  };

  const keepHoverOpen = (baseId: string) => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setHoveredBaseId(baseId);
  };

  const syncFromBackend = async (forceDiscover = false) => {
    setRefreshing(true);
    try {
      const backendUrl = useAgentStore.getState().backendUrl;
      const modelsRes = forceDiscover
        ? await fetch(`${backendUrl}/api/models/discover`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          })
        : await fetch(`${backendUrl}/api/models?discover=1`);

      if (!modelsRes.ok) throw new Error(`HTTP ${modelsRes.status}`);
      const modelsData = await modelsRes.json();

      const providerId = String(modelsData?.provider || 'local');
      setActiveProvider(providerId);

      const authed = Boolean(modelsData?.authenticated);
      setIsAuthenticated(authed);

      if (!authed) {
        setStoredModels([]);
        setModelGroups([]);
        setTierInfo(null);
        setConfiguredModel('');
        setHoveredBaseId(null);
        if (forceDiscover) {
          setStatusNote(
            providerId === 'agy-cli' ? 'Antigravity sign-in required' : 'Configure provider in Settings'
          );
        }
        return;
      }

      const nextList: Array<{ id: string; label: string }> = Array.isArray(modelsData?.models)
        ? [...modelsData.models]
        : [];
      const nextGroups: ModelGroup[] = Array.isArray(modelsData?.groups)
        ? modelsData.groups.map((g: ModelGroup) => ({ ...g, providerId }))
        : [];

      const providerMap = new Map<string, string>();
      for (const m of nextList) providerMap.set(m.id, providerId);

      // Merge models from any other authenticated providers (Phase 4 cross-provider selector)
      try {
        const allRes = await fetch(`${backendUrl}/api/models/all`);
        if (allRes.ok) {
          const allData = await allRes.json();
          const extraProviders = Array.isArray(allData?.providers) ? allData.providers : [];
          for (const ep of extraProviders) {
            if (!ep?.providerId || ep.providerId === providerId) continue;
            for (const m of ep.models || []) {
              if (!nextList.some((x) => x.id === m.id)) {
                nextList.push(m);
                providerMap.set(m.id, ep.providerId);
              }
            }
            for (const g of ep.groups || []) {
              if (!nextGroups.some((x) => x.baseId === g.baseId && x.providerId === ep.providerId)) {
                nextGroups.push({
                  ...g,
                  providerId: ep.providerId,
                  providerName: ep.providerName,
                });
              }
            }
          }
        }
      } catch {
        // fallback to single-provider list
      }

      modelProviderMapRef.current = providerMap;
      setStoredModels(nextList);
      setModelGroups(nextGroups);
      setTierInfo(modelsData?.tier && modelsData.tier.name ? modelsData.tier : null);
      setConfiguredModel(String(modelsData?.currentModel || '').trim());

      if (forceDiscover) {
        setStatusNote(
          nextGroups.length > 0
            ? `Synced ${nextGroups.length} model${nextGroups.length === 1 ? '' : 's'}`
            : 'No models returned'
        );
      }
    } catch {
      if (forceDiscover) setStatusNote('Server offline (Port 8000)');
    } finally {
      setRefreshing(false);
      if (forceDiscover) {
        setTimeout(() => setStatusNote(''), 2200);
      }
    }
  };

  const handleSelectModel = async (modelId: string) => {
    const backendUrl = useAgentStore.getState().backendUrl;
    const targetProvider = modelProviderMapRef.current.get(modelId);
    setConfiguredModel(modelId);
    if (targetProvider) setActiveProvider(targetProvider);
    setOpen(false);
    setHoveredBaseId(null);
    try {
      await fetch(`${backendUrl}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          targetProvider && targetProvider !== activeProvider
            ? { provider: targetProvider, model: modelId }
            : { model: modelId }
        ),
      });
      window.dispatchEvent(new Event('carule:settings-updated'));
    } catch {
      // ignore if offline
    }
  };

  useEffect(() => {
    void syncFromBackend(false);
    const onUpdated = () => void syncFromBackend(false);
    window.addEventListener('carule:settings-updated', onUpdated);
    return () => window.removeEventListener('carule:settings-updated', onUpdated);
  }, []);

  const updateMenuPosition = (rectOverride?: DOMRect, vwOverride?: number, vhOverride?: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = rectOverride ?? el.getBoundingClientRect();
    const vw = vwOverride ?? window.innerWidth;
    const vh = vhOverride ?? window.innerHeight;
    const subWidth = 140;
    const gap = 4;
    const mainWidth = Math.min(256, Math.max(204, vw - 20));

    // Anchor cleanly to the trigger pill's left edge, clamped only to viewport bounds.
    const left = Math.max(10, Math.min(rect.left, vw - mainWidth - 10));
    const spaceRight = vw - (left + mainWidth) - 10;
    const spaceLeft = left - 10;
    const flipSub = spaceRight < subWidth + gap && spaceLeft >= subWidth + gap;
    const right = Math.max(10, vw - (left + mainWidth));
    const bottom = Math.max(8, vh - rect.top + 6);

    setMenuPos({ left, right, bottom, mainWidth, flipSub });
  };

  useLayoutEffect(() => {
    if (!open) return;
    let rafId = 0;
    let lastKey = '';

    const syncPosition = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const key = `${rect.left.toFixed(1)}:${rect.top.toFixed(1)}:${rect.width.toFixed(1)}:${vw}:${vh}`;
      if (key !== lastKey) {
        lastKey = key;
        updateMenuPosition(rect, vw, vh);
      }
    };

    syncPosition();

    const tick = () => {
      syncPosition();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncPosition) : null;
    if (ro) {
      if (containerRef.current) ro.observe(containerRef.current);
      const sidebarCard = containerRef.current?.closest('.ai-chat-sidebar-card');
      if (sidebarCard) ro.observe(sidebarCard);
      if (document.body) ro.observe(document.body);
    }

    window.addEventListener('resize', syncPosition);
    document.addEventListener('scroll', syncPosition, true);
    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', syncPosition);
      document.removeEventListener('scroll', syncPosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    void syncFromBackend(false);
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !isAuthenticated) {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      setHoveredBaseId(null);
    }
  }, [open, isAuthenticated]);

  const activeGroup = isAuthenticated
    ? modelGroups.find(
        (g) => g.baseId === configuredModel || g.levels.some((l) => l.id === configuredModel)
      )
    : undefined;
  const activeLevelObj = activeGroup?.levels.find((l) => l.id === configuredModel);

  const pillModelName = !isAuthenticated
    ? activeProvider === 'agy-cli'
      ? 'Sign in required'
      : 'Select model'
    : activeGroup
    ? activeGroup.name
    : storedModels.find((m) => m.id === configuredModel)?.label || configuredModel || 'Select model';

  const pillLevelName = isAuthenticated ? activeLevelObj?.level || '' : '';

  const submenuGroup =
    isAuthenticated && modelGroups.find((g) => g.baseId === hoveredBaseId && g.levels.length > 0)
      ? modelGroups.find((g) => g.baseId === hoveredBaseId && g.levels.length > 0)!
      : null;

  const popoverNode =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {open && (
              <div
                ref={popoverRef}
                role="dialog"
                aria-label={ariaLabel}
                className="ms-portal-anchor"
                style={{
                  bottom: menuPos.bottom,
                  left: menuPos.flipSub ? 'auto' : menuPos.left,
                  right: menuPos.flipSub ? menuPos.right : 'auto',
                }}
              >
              <motion.div
                className={`ms-portal-row ${menuPos.flipSub ? 'is-flipped' : ''}`.trim()}
                style={{ flexDirection: menuPos.flipSub ? 'row-reverse' : 'row' }}
                onMouseLeave={scheduleClearHover}
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                <div
                  className="ms-card ms-card-main"
                  style={{ width: menuPos.mainWidth }}
                >
                  <div className="ms-main-top">
                  <div className="ms-head">
                    <span className="ms-head-title">Model</span>
                    <button
                      type="button"
                      className="ms-refresh-btn"
                      onClick={() => void syncFromBackend(true)}
                      disabled={refreshing}
                      title="Refresh & detect models"
                      aria-label="Refresh models"
                    >
                      <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
                    </button>
                  </div>

                  {!isAuthenticated ? (
                    <>
                      <div className="ms-empty">
                        {statusNote ||
                          (activeProvider === 'agy-cli'
                            ? 'Sign in with Antigravity to load models.'
                            : 'Configure your AI provider in Settings to load models.')}
                      </div>
                      <button
                        type="button"
                        className="ms-signin-btn"
                        onClick={() => {
                          setOpen(false);
                          useBrowserStore.getState().setActivePage('profile');
                          if (activeProvider === 'agy-cli') {
                            setTimeout(() => window.dispatchEvent(new Event('carule:open-agy-login')), 60);
                          }
                        }}
                      >
                        <LogIn size={12} />
                        <span>
                          {activeProvider === 'agy-cli' ? 'Sign in to Antigravity' : 'Open AI Settings'}
                        </span>
                      </button>
                    </>
                  ) : modelGroups.length > 0 ? (
                    modelGroups.map((group) => {
                      const isGroupSelected =
                        group.baseId === configuredModel ||
                        group.levels.some((l) => l.id === configuredModel);
                      const currentGroupLevel = group.levels.find((l) => l.id === configuredModel)?.level;
                      const isSubOpen = hoveredBaseId === group.baseId && group.levels.length > 0;
                      return (
                        <button
                          key={group.baseId}
                          type="button"
                          className={`ms-item ${isGroupSelected ? 'is-selected' : ''} ${
                            isSubOpen ? 'is-subopen' : ''
                          }`.trim()}
                          onMouseEnter={() => {
                            if (group.levels.length > 0) {
                              keepHoverOpen(group.baseId);
                            } else {
                              scheduleClearHover();
                            }
                          }}
                          onClick={() => {
                            if (group.levels.length > 0) {
                              keepHoverOpen(group.baseId);
                            } else {
                              void handleSelectModel(group.defaultModelId);
                            }
                          }}
                        >
                          <span className="ms-item-left">
                            <Cpu size={13} className="ms-trigger-icon" />
                            <span className="ms-item-name">{group.name}</span>
                          </span>
                          <span className="ms-item-meta">
                            {currentGroupLevel && <span>{currentGroupLevel}</span>}
                            {group.levels.length > 0 ? (
                              <ChevronRight size={12} />
                            ) : isGroupSelected ? (
                              <Check size={12} />
                            ) : null}
                          </span>
                        </button>
                      );
                    })
                  ) : (
                    <div className="ms-empty">{statusNote || 'No models returned by provider.'}</div>
                  )}

                  {isAuthenticated && statusNote && modelGroups.length > 0 && (
                    <div className="ms-note">{statusNote}</div>
                  )}
                  </div>

                  {isAuthenticated && tierInfo && (
                    <div className="ms-footer">
                      <span className="ms-footer-tier">{tierInfo.name}</span>
                      {tierInfo.upgradeUri && (
                        <button
                          type="button"
                          className="ms-plan-btn"
                          onClick={() => {
                            setOpen(false);
                            useBrowserStore.getState().openTab(tierInfo.upgradeUri!, tierInfo.name);
                            useBrowserStore.getState().setActivePage('single-browser');
                          }}
                        >
                          <span>Upgrade</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <AnimatePresence>
                  {submenuGroup && (
                    <motion.div
                      key={submenuGroup.baseId}
                      className="ms-card-sub-wrap"
                      onMouseEnter={() => keepHoverOpen(submenuGroup.baseId)}
                      onMouseLeave={scheduleClearHover}
                      initial={{ opacity: 0, x: menuPos.flipSub ? 4 : -4, scale: 0.98 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      exit={{ opacity: 0, x: menuPos.flipSub ? 4 : -4, scale: 0.98 }}
                      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <div className="ms-card ms-card-sub">
                        <div className="ms-sub-head">
                          <span className="ms-sub-title">
                            {submenuGroup.levelCategory || 'Thinking effort'}
                          </span>
                        </div>
                        {submenuGroup.levels.map((lvl) => {
                          const active = lvl.id === configuredModel;
                          return (
                            <button
                              key={lvl.id}
                              type="button"
                              className={`ms-item ms-sub-item ${active ? 'is-selected' : ''}`.trim()}
                              onClick={() => void handleSelectModel(lvl.id)}
                            >
                              <span>{lvl.level}</span>
                              {active && <Check size={12} />}
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div ref={containerRef} className="ms-trigger-wrap">
      <button
        type="button"
        className="ms-trigger-btn"
        aria-label={ariaLabel}
        aria-expanded={open}
        title={configuredModel || pillModelName}
        onClick={() => {
          if (!open) updateMenuPosition();
          setOpen((v) => !v);
        }}
      >
        <Cpu size={12} className="ms-trigger-icon" />
        <span className={`ms-trigger-label ${!isAuthenticated ? 'ms-trigger-muted' : ''}`.trim()}>
          {pillModelName}
        </span>
        {pillLevelName && <span className="ms-trigger-level">{pillLevelName}</span>}
        <ChevronDown size={12} style={{ flexShrink: 0 }} />
      </button>

      {popoverNode}
    </div>
  );
};

export default ModelSelector;
