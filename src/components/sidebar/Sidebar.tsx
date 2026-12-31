import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Globe, CircleUser, Sun, Moon } from 'lucide-react';
import { useBrowserStore } from '../../store/useBrowserStore';
import { useAgentStore } from '../../store/useAgentStore';
import { CaruleMark } from '../common/CaruleMark';
import { SaaSTooltip } from '../common/SaaSTooltip';
import type { SidebarProps, ActivePage } from '../../types';
import './Sidebar.css';

/**
 * Tree-like orchestration hub icon for Multi-Agent Multitasking.
 * Shows a central coordinator node branching into 3 parallel worker nodes
 * (all crisp line strokes, pulsing subtly on hover/active).
 */
const NavOrchestratorIcon: React.FC<{ active?: boolean }> = ({ active = false }) => (
  <svg
    width="19"
    height="19"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.35"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`nav-orch-svg ${active ? 'is-active' : ''}`}
    aria-hidden="true"
  >
    <path d="M12 7.2V11" className="nav-orch-link" />
    <path d="M12 11L6.5 16.5" className="nav-orch-link nav-orch-l1" />
    <path d="M12 11V16.8" className="nav-orch-link nav-orch-l2" />
    <path d="M12 11L17.5 16.5" className="nav-orch-link nav-orch-l3" />
    <circle cx="12" cy="5" r="2.1" className="nav-orch-node nav-orch-hub" />
    <circle cx="5.5" cy="18.2" r="2" className="nav-orch-node nav-orch-w1" />
    <circle cx="12" cy="18.8" r="2" className="nav-orch-node nav-orch-w2" />
    <circle cx="18.5" cy="18.2" r="2" className="nav-orch-node nav-orch-w3" />
  </svg>
);

const springTransition = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

export const Sidebar: React.FC<SidebarProps> = ({ className = '' }) => {
  const { activePage, setActivePage, theme, toggleTheme } = useBrowserStore();
  const liveMultiCount = useAgentStore(
    (s) =>
      s.runs.filter(
        (r) =>
          (r.subTasks.length > 0 || r.intent === 'multi_task_web') &&
          (r.status === 'running' || r.status === 'waiting_hitl')
      ).length
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (e.key === '1') {
        e.preventDefault();
        setActivePage('single-browser');
      } else if (e.key === '2') {
        e.preventDefault();
        setActivePage('multi-browser');
      } else if (e.key === '3') {
        e.preventDefault();
        setActivePage('profile');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setActivePage]);

  const mainNavItems: Array<{
    id: ActivePage;
    label: string;
    shortcut: string;
    badge?: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'single-browser',
      label: 'Single Browser Agentic Page',
      shortcut: 'Ctrl+1',
      icon: <Globe size={19} strokeWidth={1.35} />,
    },
    {
      id: 'multi-browser',
      label: 'Browser Multitasking Agentic Page',
      shortcut: 'Ctrl+2',
      badge: liveMultiCount,
      icon: <NavOrchestratorIcon active={activePage === 'multi-browser'} />,
    },
  ];

  const renderNavButton = (
    id: ActivePage,
    label: string,
    icon: React.ReactNode,
    shortcut?: string,
    badge?: number
  ) => {
    const isActive = activePage === id;

    return (
      <SaaSTooltip key={id} label={label} shortcut={shortcut}>
        <button
          type="button"
          className={`sidebar-icon-btn ${isActive ? 'is-active' : ''}`}
          onClick={() => setActivePage(id)}
          aria-label={label}
        >
          {/* Liquid Active Sliding Pill */}
          {isActive && (
            <>
              <motion.div
                layoutId="sidebar-active-pill"
                className="sidebar-active-pill"
                transition={springTransition}
              />
              <motion.div
                layoutId="sidebar-active-bar"
                className="sidebar-active-bar"
                transition={springTransition}
              />
            </>
          )}

          {/* Icon Layer */}
          <span className="sidebar-icon-wrapper">
            {icon}
            {badge && badge > 0 ? (
              <span className="sidebar-live-badge" aria-hidden="true" />
            ) : null}
          </span>
        </button>
      </SaaSTooltip>
    );
  };

  return (
    <aside
      className={`sidebar ${className}`.trim()}
      aria-label="Sidebar Navigation"
    >
      {/* Top Group: Caryule Mark + Main Pages */}
      <div className="sidebar-top-section">
        <SaaSTooltip label="Caryule Home">
          <button
            type="button"
            className="sidebar-logo-slot"
            onClick={() => setActivePage('single-browser')}
            aria-label="Caryule Home"
          >
            <CaruleMark size={20} />
          </button>
        </SaaSTooltip>

        {/* Main Pages */}
        <nav className="sidebar-nav-group" aria-label="Main Pages">
          {mainNavItems.map((item) =>
            renderNavButton(item.id, item.label, item.icon, item.shortcut, item.badge)
          )}
        </nav>
      </div>

      {/* Bottom Group: Quick Theme Toggle + Profile Page Icon */}
      <div className="sidebar-bottom-section">
        <SaaSTooltip label={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}>
          <button
            type="button"
            className="sidebar-icon-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            <span className="sidebar-icon-wrapper">
              {theme === 'dark' ? (
                <Sun size={18} strokeWidth={1.35} />
              ) : (
                <Moon size={18} strokeWidth={1.35} />
              )}
            </span>
          </button>
        </SaaSTooltip>

        {renderNavButton(
          'profile',
          'User Profile & Settings',
          <CircleUser size={19} strokeWidth={1.35} />,
          'Ctrl+3'
        )}
      </div>
    </aside>
  );
};

export default Sidebar;
