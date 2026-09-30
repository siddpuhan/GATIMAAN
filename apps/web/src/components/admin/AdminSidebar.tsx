import React, { useMemo } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { useUser } from '@clerk/nextjs';
import { UserRole } from '@gatimaan/shared';
import {
  ArrowSquareOut,
  ChartBar,
  ChartDonut,
  FlowArrow,
  Gauge,
  GearSix,
  Queue,
  Storefront,
  TrendUp,
  UsersThree,
  X,
} from '@phosphor-icons/react';

interface AdminSidebarProps {
  isOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  name: string;
  path: string;
  icon: React.ElementType;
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
      { name: 'Overview', path: '/admin', icon: Gauge, exact: true },
      { name: 'Queue Desk', path: '/admin/queue', icon: Queue },
    ],
  },
  {
    groupName: 'CONFIGURE',
    items: [
      { name: 'Services', path: '/admin/services', icon: Storefront },
      { name: 'Counters & Desks', path: '/admin/counters', icon: UsersThree },
    ],
  },
  {
    groupName: 'INSIGHT',
    items: [
      { name: 'Footfall', path: '/admin/footfall', icon: ChartDonut },
      { name: 'Analytics', path: '/admin/analytics', icon: ChartBar },
      { name: 'Predictions', path: '/admin/predictions', icon: TrendUp },
    ],
  },
  {
    groupName: 'SYSTEM',
    items: [
      { name: 'Settings', path: '/admin/settings', icon: GearSix },
    ],
  },
];

const OPERATOR_NAV_GROUPS: NavGroup[] = [
  {
    groupName: 'OPERATE',
    items: [
      { name: 'Queue Desk', path: '/admin/queue', icon: Queue },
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
        className={`fixed bottom-0 left-0 top-0 z-50 flex w-64 flex-col border-r border-white/10 bg-[var(--navy)] text-slate-200 transition-transform duration-200 ease-in-out lg:sticky lg:top-0 lg:z-20 lg:h-[100dvh] lg:shrink-0 lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800/80 flex items-center justify-between">
          <Link to={homePath} className="flex items-center gap-2.5 group" onClick={onCloseMobile}>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-white/10 text-white transition group-hover:bg-white/15">
              <FlowArrow size={21} weight="bold" />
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
            <X size={17} weight="bold" />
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
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.exact}
                    onClick={onCloseMobile}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 rounded-xl font-medium transition ${
                        isActive
                          ? 'bg-white/12 text-white font-bold border border-white/10 shadow-2xs'
                          : 'text-slate-400 hover:text-white hover:bg-white/6'
                      }`
                    }
                  >
                    <Icon size={17} weight="duotone" aria-hidden="true" />
                    <span className="truncate">{item.name}</span>
                  </NavLink>;
                })}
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
            <span className="inline-flex items-center gap-2"><ArrowSquareOut size={15} />Citizen portal</span>
            <span className="font-mono text-[10px] text-slate-400">Public</span>
          </Link>
        </div>
      </aside>
    </>
  );
}
