import React from 'react';
import { useUser, UserButton } from '@clerk/nextjs';
import { useSocketConnection } from '../../hooks/useSocketConnection.js';
import { Badge } from '../ui/Badge.js';
import { NotificationCenter } from '../citizen/NotificationCenter.js';
import { List } from '@phosphor-icons/react';
import { ThemeToggle } from '../theme/ThemeToggle.js';

interface AdminTopHeaderProps {
  title: string;
  description?: string;
  onToggleMobileSidebar: () => void;
}

export function AdminTopHeader({
  title,
  description,
  onToggleMobileSidebar,
}: AdminTopHeaderProps) {
  const { user } = useUser();
  const { liveState, connected } = useSocketConnection();

  const operatorName = user?.fullName || user?.firstName || 'Admin Operator';
  const operatorEmail = user?.primaryEmailAddress?.emailAddress || '';
  const roleDisplay = ((user?.publicMetadata as { role?: string })?.role || 'ADMIN').toUpperCase();

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--surface)_94%,transparent)] px-4 py-3 backdrop-blur-xl sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-4">
        {/* Left: Mobile Toggle & Page Title */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleMobileSidebar}
            className="rounded-xl border border-[var(--line)] p-2 text-[var(--ink-soft)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] lg:hidden"
            aria-label="Toggle admin sidebar"
          >
            <List size={18} weight="bold" />
          </button>

          <div>
            <h1 className="text-base font-bold leading-tight tracking-tight text-[var(--ink)] sm:text-lg">
              {title}
            </h1>
            {description && (
              <p className="mt-0.5 hidden text-[11px] leading-none text-[var(--ink-soft)] sm:block">
                {description}
              </p>
            )}
          </div>
        </div>

        {/* Right: Live Status, Notifications & Account Profile Area */}
        <div className="flex items-center gap-3 sm:gap-4">
          {/* Live System Indicator */}
          <div className="hidden items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface-muted)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-soft)] sm:flex">
            <span
              className={`w-2 h-2 rounded-full ${
                connected
                  ? 'bg-emerald-500 animate-pulse'
                  : liveState === 'reconnecting'
                  ? 'bg-amber-500 animate-pulse'
                  : 'bg-slate-400'
              }`}
            />
            <span>{connected ? 'System online' : liveState === 'reconnecting' ? 'Reconnecting...' : 'Offline'}</span>
          </div>

          {/* Quick Notification Bell */}
          <NotificationCenter />

          <ThemeToggle compact />

          <div className="hidden h-5 w-px bg-[var(--line)] sm:block" />

          {/* Account Profile Summary */}
          <div className="flex items-center gap-2.5">
            <div className="hidden md:flex flex-col text-right">
              <span className="text-xs font-bold leading-tight text-[var(--ink)]">
                {operatorName}
              </span>
              <div className="flex items-center justify-end gap-1.5 mt-0.5">
                <span className="max-w-[120px] truncate text-[10px] text-[var(--ink-soft)]">
                  {operatorEmail}
                </span>
                <Badge variant="navy" size="sm" className="text-[9px] px-1 py-0 uppercase">
                  {roleDisplay}
                </Badge>
              </div>
            </div>

            <UserButton />
          </div>
        </div>
      </div>
    </header>
  );
}
