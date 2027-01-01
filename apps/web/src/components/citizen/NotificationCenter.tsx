import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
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
  const reduced = useReducedMotion();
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

  // Close dropdown on outside click or Escape
  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  if (!userId) {
    return null;
  }

  return (
    <div className="notif-root" ref={dropdownRef}>
      {/* Bell Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="notif-bell-btn"
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={isOpen}
      >
        <svg
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          strokeWidth="1.9"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>

        {unreadCount > 0 && (
          <span className="notif-bell-badge">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            className="notif-panel"
            role="dialog"
            aria-label="Notifications"
            initial={reduced ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: reduced ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* Header */}
            <div className="notif-header">
              <div className="notif-header-title">
                <span>Notifications</span>
                {unreadCount > 0 && (
                  <span className="notif-count-badge">{unreadCount}</span>
                )}
              </div>

              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllAsRead}
                  className="notif-mark-all"
                >
                  Mark all as read
                </button>
              )}
            </div>

            {/* Body List */}
            <div className="notif-list">
              {isLoading && notifications.length === 0 ? (
                <div className="notif-state">Loading notifications...</div>
              ) : error && notifications.length === 0 ? (
                <div className="notif-state notif-state--error">{error}</div>
              ) : notifications.length === 0 ? (
                <div className="notif-empty">
                  <div className="notif-icon-box notif-icon-box--service" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                  </div>
                  <p className="notif-empty-title">No notifications yet</p>
                  <p className="notif-empty-desc">
                    Updates about your tokens and turns will appear here in real time.
                  </p>
                </div>
              ) : (
                notifications.map((notif) => {
                  const isTurnAlert =
                    notif.message.includes('now being served') ||
                    notif.message.includes('YOUR TURN');
                  const isApproaching = notif.message.includes('almost up');

                  return (
                    <div
                      key={notif.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => !notif.read && handleMarkAsRead(notif.id)}
                      onKeyDown={(e) => {
                        if (!notif.read && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          void handleMarkAsRead(notif.id);
                        }
                      }}
                      className={`notif-row ${!notif.read ? 'is-unread' : 'is-read'}`}
                    >
                      {/* Line Icon in 36px #262626 rounded square */}
                      <div
                        className={`notif-icon-box ${
                          isTurnAlert ? 'notif-icon-box--turn' : 'notif-icon-box--service'
                        }`}
                        aria-hidden="true"
                      >
                        {isTurnAlert ? (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z" />
                            <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                            <path d="M18.5 5.5a9 9 0 0 1 0 13" />
                          </svg>
                        ) : isApproaching ? (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="9" />
                            <path d="M12 7v5l3 2" />
                          </svg>
                        ) : (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="9" />
                            <path d="M12 11v5" />
                            <path d="M12 8h.01" />
                          </svg>
                        )}
                      </div>

                      {/* Content */}
                      <div className="notif-content">
                        <div className="notif-row-head">
                          <span className="notif-row-title">
                            {isTurnAlert
                              ? 'Your Turn Has Arrived!'
                              : isApproaching
                                ? 'Queue Alert: Almost Up'
                                : 'Service Update'}
                          </span>
                          <span className="notif-time-wrap">
                            {!notif.read && (
                              <span className="notif-unread-dot" aria-label="Unread" />
                            )}
                            <span className="notif-row-time">
                              {formatRelativeTime(notif.createdAt)}
                            </span>
                          </span>
                        </div>

                        <p className="notif-row-msg">{notif.message}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
