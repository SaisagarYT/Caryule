import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CircleUser, Sun, Moon } from 'lucide-react';
import { useBrowserStore } from '../../store/useBrowserStore';
import { useAgentStore } from '../../store/useAgentStore';
import { CaruleMark } from '../common/CaruleMark';
import { SaaSTooltip } from '../common/SaaSTooltip';
import type { SidebarProps, ActivePage } from '../../types';
import './Sidebar.css';

/**
 * Refined rotating wireframe globe icon for Single Browser / Home.
 * Features a smooth continuous 3D-like meridian sweep when active or hovered.
 */
const NavGlobeIcon: React.FC<{ active?: boolean }> = ({ active = false }) => (
  <svg
    width="19"
    height="19"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.55"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`nav-globe-svg ${active ? 'is-active' : ''}`}
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="8.5" />
    <line x1="3.5" y1="12" x2="20.5" y2="12" />
    <ellipse cx="12" cy="12" rx="4.2" ry="8.5" className="nav-globe-meridian nav-globe-m1" />
    <ellipse cx="12" cy="12" rx="7" ry="8.5" className="nav-globe-meridian nav-globe-m2" />
  </svg>
);

/**
 * Minimal animated orchestration hub icon for Multi-Agent Multitasking.
 * Shows a central coordinator node branching into 3 parallel worker nodes
 * with subtle staggered pulse motion when active or hovered.
 */
const NavOrchestratorIcon: React.FC<{ active?: boolean }> = ({ active = false }) => (
  <svg
    width="19"
    height="19"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.55"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`nav-orch-svg ${active ? 'is-active' : ''}`}
    aria-hidden="true"
  >
    <path d="M12 6.5V11" className="nav-orch-link" />
    <path d="M12 11L6.5 16.5" className="nav-orch-link nav-orch-l1" />
    <path d="M12 11V17" className="nav-orch-link nav-orch-l2" />
    <path d="M12 11L17.5 16.5" className="nav-orch-link nav-orch-l3" />
    <circle cx="12" cy="5" r="2.1" className="nav-orch-node nav-orch-hub" fill="currentColor" stroke="none" />
    <circle cx="5.5" cy="18" r="2" className="nav-orch-node nav-orch-w1" />
    <circle cx="12" cy="18.8" r="2" className="nav-orch-node nav-orch-w2" />
    <circle cx="18.5" cy="18" r="2" className="nav-orch-node nav-orch-w3" />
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
      icon: <NavGlobeIcon active={activePage === 'single-browser'} />,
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
              <AnimatePresence mode="wait" initial={false}>
                {theme === 'dark' ? (
                  <motion.span
                    key="theme-sun"
                    style={{ display: 'inline-flex' }}
                    initial={{ opacity: 0, rotate: -65, scale: 0.72 }}
                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                    exit={{ opacity: 0, rotate: 65, scale: 0.72 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <Sun size={18} strokeWidth={1.65} className="nav-theme-sun" />
                  </motion.span>
                ) : (
                  <motion.span
                    key="theme-moon"
                    style={{ display: 'inline-flex' }}
                    initial={{ opacity: 0, rotate: 65, scale: 0.72 }}
                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                    exit={{ opacity: 0, rotate: -65, scale: 0.72 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <Moon size={18} strokeWidth={1.65} className="nav-theme-moon" />
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
          </button>
        </SaaSTooltip>

        {renderNavButton(
          'profile',
          'User Profile & Settings',
          <CircleUser size={19} strokeWidth={1.6} className="nav-profile-icon" />,
          'Ctrl+3'
        )}
      </div>
    </aside>
  );
};

export default Sidebar;
