
import {
  LayoutDashboard,
  ListTodo,
  Clock3,
  CalendarDays,
  FileText,
  Bell,
  MessageCircle,
  BookOpen
} from 'lucide-react';

import TechDevGlobe from './TechDevGlobe.jsx';

import {
  canAccessWorkplaceModule
} from '../lib/workplaceModules.js';

export function PcPane({
  desktop,
  className,
  children
}) {
  return desktop
    ? <div className={className}>{children}</div>
    : children;
}

export function PcKnowledgeSidebar({
  onNavigate,
  role
}) {
  const links = [
    ['Dashboard', LayoutDashboard, 'overview'],
    ['Tasks', ListTodo, 'tasks'],
    ['Time & attendance', Clock3, 'attendance'],
    ['Shifts & Leave', CalendarDays, 'leave'],
    ['Payslips', FileText, 'payslips'],
    ['Company Notices', Bell, 'notices'],
    ['Internal Chat', MessageCircle, 'suite', 'collaboration.chat'],
    ['Knowledge Hub', BookOpen, 'suite', 'collaboration.docs']
  ];

  return (
    <aside
      className="td-k-pc-nav"
      aria-label="Workspace navigation"
    >
      <div className="td-k-brand">
        <span><TechDevGlobe /></span>
        <img
          src={import.meta.env.BASE_URL + 'techdev-wordmark.png'}
          alt="TECH DEV"
        />
      </div>

      <nav>
        {links
          .filter(([, , , module]) =>
            !module || canAccessWorkplaceModule(module, role)
          )
          .map(([label, Icon, view, module]) => (
            <button
              type="button"
              key={label}
              aria-label={label}
              aria-current={
                module === 'collaboration.docs'
                  ? 'page'
                  : undefined
              }
              onClick={() => onNavigate?.(view, module)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
      </nav>
    </aside>
  );
}

export function PcKnowledgeHeader({
  tab,
  setTab,
  searchRef
}) {
  return (
    <div className="td-k-pc-header">
      <div className="td-k-pc-title">
        <strong>Knowledge Hub</strong>
        <small>
          TechDev Workspace · {
            tab === 'wiki'
              ? 'Company Wiki'
              : 'Document Library'
          }
        </small>
      </div>

      <nav
        className="td-k-pc-tabs"
        aria-label="Knowledge sections"
      >
        {[
          ['wiki', 'Company Wiki'],
          ['documents', 'Document Library']
        ].map(([id, label]) => (
          <button
            type="button"
            key={id}
            aria-pressed={tab === id}
            aria-controls={'techdev-' + id + '-panel'}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      <div
        className="td-k-search-slot"
        ref={searchRef}
      />
    </div>
  );
}
