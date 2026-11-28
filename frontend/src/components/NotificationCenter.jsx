import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as notificationService from '../features/notifications/notification-service';
import { formatDate } from '../lib/format-date';
import { notificationText } from '../lib/notification-meta';

export function NotificationCenter() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);

  const notificationsQuery = useQuery({
    queryKey: ['notifications'],
    queryFn: notificationService.listNotifications,
  });
  const notifications = notificationsQuery.data?.notifications ?? [];
  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;

  useEffect(() => {
    if (!open) return undefined;
    function handleClick(event) {
      if (panelRef.current && !panelRef.current.contains(event.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  function refresh() {
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
  }

  async function handleOpen(notification) {
    setOpen(false);
    if (!notification.readAt) {
      try {
        await notificationService.markNotificationRead(notification.id);
        refresh();
      } catch {
        // The badge resyncs on the next fetch; navigation still proceeds.
      }
    }
    if (notification.projectId) navigate(`/projects/${notification.projectId}`);
  }

  async function handleMarkAll() {
    try {
      await notificationService.markAllNotificationsRead();
      refresh();
    } catch {
      // Keep the panel usable; the next fetch resyncs the state.
    }
  }

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        className="relative rounded-lg border border-slate-700 p-2 text-slate-300 hover:border-slate-500 hover:text-white"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0"
          />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-500 px-1 text-[10px] font-bold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 rounded-xl border border-slate-800 bg-slate-900 shadow-xl">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-200">Notifications</h2>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAll}
                className="text-xs font-semibold text-indigo-400 hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {notificationsQuery.isPending && (
              <p className="px-4 py-4 text-sm text-slate-500" role="status">
                Loading notifications…
              </p>
            )}
            {!notificationsQuery.isPending && notifications.length === 0 && (
              <p className="px-4 py-4 text-sm text-slate-500">No notifications yet.</p>
            )}
            {notifications.map((notification) => (
              <button
                key={notification.id}
                type="button"
                onClick={() => handleOpen(notification)}
                className={`block w-full border-b border-slate-800/60 px-4 py-3 text-left last:border-b-0 hover:bg-slate-800/50 ${
                  notification.readAt ? '' : 'bg-indigo-500/5'
                }`}
              >
                <p className="text-sm leading-5 text-slate-200">
                  {!notification.readAt && (
                    <span
                      className="mr-2 inline-block h-2 w-2 rounded-full bg-indigo-400 align-middle"
                      aria-label="Unread"
                    />
                  )}
                  {notificationText(notification)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {formatDate(notification.createdAt, { withTime: true })}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
