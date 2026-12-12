import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Globe, Columns2, CircleUser, Sun, Moon } from 'lucide-react';
import { useBrowserStore } from '../../store/useBrowserStore';
import { useAgentStore } from '../../store/useAgentStore';
import { CaruleMark } from '../common/CaruleMark';
import type { SidebarProps, ActivePage } from '../../types';
import './Sidebar.css';

const springTransition = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

export const Sidebar: React.FC<SidebarProps> = ({ className = '' }) => {
  const { activePage, setActivePage, theme, toggleTheme } = useBrowserStore();
  const liveMultiCount = useAgentStore(
    (s) => s.runs.filter((r) => r.status === 'running' || r.status === 'waiting_hitl').length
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
      icon: <Globe size={19} strokeWidth={1.8} />,
    },
    {
      id: 'multi-browser',
      label: 'Browser Multitasking Agentic Page',
      shortcut: 'Ctrl+2',
      badge: liveMultiCount,
      icon: <Columns2 size={18} strokeWidth={1.8} />,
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
      <button
        key={id}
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

        {/* Instant Monochrome Tooltip */}
        <span className="sidebar-tooltip" role="tooltip">
          <span>{label}</span>
          {shortcut && <kbd className="sidebar-tooltip-kbd">{shortcut}</kbd>}
        </span>
      </button>
    );
  };

  return (
    <aside
      className={`sidebar ${className}`.trim()}
      aria-label="Sidebar Navigation"
    >
      {/* Top Group: Carule Mark + Main Pages */}
      <div className="sidebar-top-section">
        <button
          type="button"
          className="sidebar-logo-slot"
          onClick={() => setActivePage('single-browser')}
          aria-label="Carule Home"
        >
          <CaruleMark size={20} />
          <span className="sidebar-tooltip" role="tooltip">
            <span>Carule Home</span>
          </span>
        </button>

        {/* Main Pages */}
        <nav className="sidebar-nav-group" aria-label="Main Pages">
          {mainNavItems.map((item) =>
            renderNavButton(item.id, item.label, item.icon, item.shortcut, item.badge)
          )}
        </nav>
      </div>

      {/* Bottom Group: Quick Theme Toggle + Profile Page Icon */}
      <div className="sidebar-bottom-section">
        <button
          type="button"
          className="sidebar-icon-btn"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          <span className="sidebar-icon-wrapper">
            {theme === 'dark' ? (
              <Sun size={18} strokeWidth={1.8} />
            ) : (
              <Moon size={18} strokeWidth={1.8} />
            )}
          </span>
          <span className="sidebar-tooltip" role="tooltip">
            <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </span>
        </button>

        {renderNavButton(
          'profile',
          'User Profile & Settings',
          <CircleUser size={20} strokeWidth={1.8} />,
          'Ctrl+3'
        )}
      </div>
    </aside>
  );
};

export default Sidebar;
