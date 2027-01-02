import { LayoutDashboard, ListOrdered, Files, PanelsTopLeft, Footprints, ChartColumn, TrendingUp, Settings, type LucideIcon } from 'lucide-react';
import React, { useMemo } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { useUser } from '@clerk/clerk-react';
import { UserRole } from '@gatimaan/shared';

interface AdminSidebarProps {
  isOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  name: string;
  path: string;
  icon: LucideIcon;
  exact?: boolean;
}

interface NavGroup {
  groupName: string;
  items: NavItem[];
}

const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    groupName: 'OPERATE',
    items: [
      { name: 'Queue Desk', path: '/admin/queue', icon: ListOrdered },
      { name: 'Overview', path: '/admin', icon: LayoutDashboard, exact: true },
    ],
  },
  {
    groupName: 'CONFIGURE',
    items: [
      { name: 'Services', path: '/admin/services', icon: Files },
      { name: 'Counters & Desks', path: '/admin/counters', icon: PanelsTopLeft },
    ],
  },
  {
    groupName: 'INSIGHT',
    items: [
      { name: 'Footfall', path: '/admin/footfall', icon: Footprints },
      { name: 'Analytics', path: '/admin/analytics', icon: ChartColumn },
      { name: 'Predictions', path: '/admin/predictions', icon: TrendingUp },
    ],
  },
  {
    groupName: 'SYSTEM',
    items: [
      { name: 'Settings', path: '/admin/settings', icon: Settings },
    ],
  },
];

const OPERATOR_NAV_GROUPS: NavGroup[] = [
  {
    groupName: 'OPERATE',
    items: [
      { name: 'Queue Desk', path: '/admin/queue', icon: ListOrdered },
    ],
  },
];

export function AdminSidebar({ isOpen, onCloseMobile }: AdminSidebarProps) {
  const { user } = useUser();

  const rawRole = (user?.publicMetadata as { role?: string })?.role;
  const isAdmin = rawRole?.toUpperCase() === UserRole.ADMIN;

  const navGroups = useMemo(() => {
    return isAdmin ? ADMIN_NAV_GROUPS : OPERATOR_NAV_GROUPS;
  }, [isAdmin]);

  const homePath = isAdmin ? '/admin' : '/admin/queue';

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-40 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`admin-sidebar fixed top-0 bottom-0 left-0 z-50 w-64 bg-slate-950 text-slate-200 flex flex-col border-r border-slate-800 transition-transform duration-200 ease-in-out lg:translate-x-0 lg:sticky lg:top-[57px] lg:h-[calc(100vh-57px)] lg:shrink-0 lg:z-20 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800/80 flex items-center justify-between">
          <Link to={homePath} className="flex items-center gap-2.5 group" onClick={onCloseMobile}>
            <div className="admin-brand-mark w-8 h-8 rounded-xl bg-slate-800 border border-slate-700 text-white flex items-center justify-center font-black text-sm group-hover:bg-slate-700 transition">
              G
            </div>
            <div>
              <span className="font-black text-white text-sm tracking-tight block leading-tight">
                GATIMAAN
              </span>
              <span className="text-[10px] text-slate-400 font-medium tracking-wider uppercase block">
                {isAdmin ? 'Admin Command' : 'Operator Console'}
              </span>
            </div>
          </Link>

          {/* Close Button for Mobile */}
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
            aria-label="Close sidebar navigation"
          >
            ✕
          </button>
        </div>

        {/* Grouped Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-5 text-xs">
          {navGroups.map((group) => (
            <div key={group.groupName} className="space-y-1">
              <span className="px-2.5 text-[10px] font-bold tracking-wider text-slate-400 uppercase block mb-1">
                {group.groupName}
              </span>

              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.exact}
                    onClick={onCloseMobile}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 rounded-xl font-medium transition ${
                        isActive
                          ? 'bg-slate-800 text-white font-bold border border-slate-700/60 shadow-2xs'
                          : 'text-slate-300 hover:text-white hover:bg-slate-900/80'
                      }`
                    }
                  >
                    <span className="admin-sidebar-icon shrink-0" aria-hidden="true">
                      <item.icon size={18} strokeWidth={2.2} />
                    </span>
                    <span className="truncate">{item.name}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Sidebar Footer: Quick Exit to Citizen Portal */}
        <div className="p-3 border-t border-slate-800/80 bg-slate-950">
          <Link
            to="/"
            className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900/80 hover:bg-slate-900 border border-slate-800 text-slate-300 hover:text-white transition text-[11px]"
          >
            <span>← Citizen Portal</span>
            <span className="font-mono text-[10px] text-slate-400">Public</span>
          </Link>
        </div>
      </aside>
    </>
  );
}
