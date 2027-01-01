import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { NotificationDTO, NotificationCreatedPayload } from '@gatimaan/shared';
import { useUserNotifications } from '../../hooks/useRealtime.js';
import { useOnSocketReconnect } from '../../hooks/useSocketConnection.js';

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
        className="relative p-2 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-slate-100 transition focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-slate-900 cursor-pointer"
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={isOpen}
      >
        <svg
          className="w-5 h-5 text-slate-700"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>

        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-black text-white shadow-xs animate-scale-up">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-xl border border-slate-200 z-50 overflow-hidden animate-scale-up">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-[#0B1220] text-white border-b border-slate-800">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold">Notifications</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-white">
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                className="text-[11px] text-emerald-300 hover:text-emerald-100 font-semibold cursor-pointer underline transition"
              >
                Mark all as read
              </button>
            )}
          </div>

          {/* Body List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {isLoading && notifications.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 font-medium">
                Loading notifications...
              </div>
            ) : error && notifications.length === 0 ? (
              <div className="py-6 px-4 text-center text-xs text-rose-500 font-medium">
                {error}
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1">
                <p className="text-2xl">🔔</p>
                <p className="text-xs font-bold text-slate-700">No notifications yet</p>
                <p className="text-[11px] text-slate-400">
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
                    className={`p-3.5 transition flex gap-3 items-start cursor-pointer hover:bg-slate-50 ${
                      !notif.read ? 'bg-emerald-50/40 font-medium' : 'bg-white text-slate-600'
                    }`}
                  >
                    {/* Icon */}
                    <div className="shrink-0 mt-0.5">
                      {isTurnAlert ? (
                        <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center text-xs font-bold shadow-xs">
                          📢
                        </div>
                      ) : isApproaching ? (
                        <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center text-xs font-bold shadow-xs">
                          ⏳
                        </div>
                      ) : (
                        <div className="w-7 h-7 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center text-xs font-bold">
                          ℹ️
                        </div>
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`text-xs ${
                            !notif.read ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'
                          }`}
                        >
                          {isTurnAlert
                            ? 'Your Turn Has Arrived!'
                            : isApproaching
                            ? 'Queue Alert: Almost Up'
                            : 'Service Update'}
                        </span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatRelativeTime(notif.createdAt)}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 leading-snug break-words">
                        {notif.message}
                      </p>
                    </div>

                    {/* Unread indicator dot */}
                    {!notif.read && (
                      <span
                        className="w-2 h-2 rounded-full bg-emerald-500 shrink-0 mt-1.5"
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
