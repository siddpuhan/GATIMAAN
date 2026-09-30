import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@clerk/nextjs';
import { NotificationDTO, NotificationCreatedPayload } from '@gatimaan/shared';
import { useUserNotifications } from '../../hooks/useRealtime.js';
import { useOnSocketReconnect } from '../../hooks/useSocketConnection.js';
import { Bell, HourglassMedium, Info, Megaphone } from '@phosphor-icons/react';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

function formatRelativeTime(dateString: string | Date): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function NotificationCenter() {
  const { userId, getToken } = useAuth();
  const [notifications, setNotifications] = useState<NotificationDTO[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // 1. Fetch initial notification history from API
  const fetchNotifications = useCallback(async () => {
    if (!userId) return;

    try {
      setIsLoading(true);
      setError(null);
      const token = await getToken();
      const res = await fetch(`${API_BASE}/api/notifications`, {
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (res.ok) {
        const data: NotificationDTO[] = await res.json();
        setNotifications(data);
      } else {
        const errData = await res.json().catch(() => ({}));
        setError(errData.message || 'Failed to load notifications');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error loading notifications');
    } finally {
      setIsLoading(false);
    }
  }, [userId, getToken]);

  useEffect(() => {
    if (userId) {
      void fetchNotifications();
    }
  }, [userId, fetchNotifications]);

  // Reconnection recovery (Phase 14)
  useOnSocketReconnect(fetchNotifications);

  // 2. Real-time in-app notification receiver
  const handleRealtimeNotification = useCallback(
    (payload: NotificationCreatedPayload) => {
      if (!payload?.notification) return;

      setNotifications((prev) => {
        // Prevent duplicate insertions
        if (prev.some((n) => n.id === payload.notification.id)) {
          return prev;
        }
        return [payload.notification, ...prev];
      });
    },
    []
  );

  useUserNotifications(userId, handleRealtimeNotification);

  // 3. Mark single notification as read
  const handleMarkAsRead = async (notificationId: string) => {
    try {
      const token = await getToken();
      await fetch(`${API_BASE}/api/notifications/${notificationId}/read`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
      );
    } catch (err) {
      console.error('Error marking notification as read:', err);
    }
  };

  // 4. Mark all as read
  const handleMarkAllAsRead = async () => {
    try {
      const token = await getToken();
      await fetch(`${API_BASE}/api/notifications/read-all`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (err) {
      console.error('Error marking all notifications as read:', err);
    }
  };

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  if (!userId) {
    return null;
  }

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative cursor-pointer p-2 text-[var(--ink-soft)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={isOpen}
      >
        <Bell size={20} weight="duotone" aria-hidden="true" />

        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center bg-[var(--accent)] px-1 text-[10px] font-black text-[var(--accent-ink)] shadow-xs animate-scale-up">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      {isOpen && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-raised)] shadow-[var(--shadow)] animate-scale-up sm:w-96">
          {/* Header */}
          <div className="flex items-center justify-between bg-[var(--navy)] px-4 py-3 text-[var(--page)]">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">Notifications</span>
              {unreadCount > 0 && (
                <span className="bg-[var(--accent)] px-2 py-0.5 text-[10px] font-black text-[var(--accent-ink)]">
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                className="cursor-pointer text-[11px] font-semibold text-[var(--accent)] underline decoration-[var(--accent)] underline-offset-2 transition hover:text-[var(--accent-strong)]"
              >
                Mark all as read
              </button>
            )}
          </div>

          {/* Body List */}
          <div className="max-h-80 divide-y divide-[var(--line)] overflow-y-auto">
            {isLoading && notifications.length === 0 ? (
              <div className="py-8 text-center text-xs font-medium text-[var(--ink-soft)]">
                Loading notifications...
              </div>
            ) : error && notifications.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs font-medium text-[var(--danger)]">
                {error}
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1">
                <Bell size={28} weight="duotone" className="mx-auto text-[var(--ink-soft)]" />
                <p className="text-xs font-semibold text-[var(--ink)]">No notifications yet</p>
                <p className="text-[11px] text-[var(--ink-soft)]">
                  Updates about your tokens and turns will appear here in real time.
                </p>
              </div>
            ) : (
              notifications.map((notif) => {
                const isTurnAlert = notif.message.includes('now being served') || notif.message.includes('YOUR TURN');
                const isApproaching = notif.message.includes('almost up');

                return (
                  <div
                    key={notif.id}
                    onClick={() => !notif.read && handleMarkAsRead(notif.id)}
                    className={`flex cursor-pointer items-start gap-3 p-3.5 transition hover:bg-[var(--surface-muted)] ${
                      !notif.read ? 'bg-[var(--accent-soft)] font-medium' : 'bg-[var(--surface-raised)] text-[var(--ink-soft)]'
                    }`}
                  >
                    {/* Icon */}
                    <div className="shrink-0 mt-0.5">
                      {isTurnAlert ? (
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--positive)] text-xs font-bold text-[var(--page)] shadow-xs">
                          <Megaphone size={15} weight="duotone" />
                        </div>
                      ) : isApproaching ? (
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--warning)] text-xs font-bold text-[var(--page)] shadow-xs">
                          <HourglassMedium size={15} weight="duotone" />
                        </div>
                      ) : (
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--surface-muted)] text-xs font-bold text-[var(--ink-soft)]">
                          <Info size={15} weight="duotone" />
                        </div>
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`text-xs ${
                            !notif.read ? 'font-semibold text-[var(--ink)]' : 'font-medium text-[var(--ink-soft)]'
                          }`}
                        >
                          {isTurnAlert
                            ? 'Your Turn Has Arrived!'
                            : isApproaching
                            ? 'Queue Alert: Almost Up'
                            : 'Service Update'}
                        </span>
                        <span className="shrink-0 text-[10px] text-[var(--ink-soft)]">
                          {formatRelativeTime(notif.createdAt)}
                        </span>
                      </div>

                      <p className="break-words text-xs leading-snug text-[var(--ink-soft)]">
                        {notif.message}
                      </p>
                    </div>

                    {/* Unread indicator dot */}
                    {!notif.read && (
                      <span
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--accent-strong)]"
                        title="Unread"
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
