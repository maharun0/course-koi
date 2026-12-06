'use client';

import { useEffect, useRef, useState } from 'react';
import { FaBell, FaCalendarAlt, FaCheckCircle, FaRoute, FaArrowRight, FaQuestionCircle } from 'react-icons/fa';
import { useLocalStorage } from '@/hooks/useLocalStorage';

// Notifications are curated by hand: add a new entry at the TOP of this list
// (newest first) with a unique, never-reused `id`. The id is what remembers
// whether someone has read it, so changing an id makes it unread again.
interface Notification {
  id: string;
  title: string;
  body: string;
  date: string;
  icon: 'schedule' | 'data' | 'planner';
  link?: { href: string; label: string };
}

const NOTIFICATIONS: Notification[] = [
  {
    id: '2026-12-06-nsu-planner',
    title: 'Plan your whole NSU degree',
    body: 'Drag and drop courses to map out every semester, not just this one, with NSU Planner.',
    date: '06 Dec 2026',
    icon: 'planner',
    link: { href: 'https://nsuplanner.maharun.dev/', label: 'Try NSU Planner' },
  },
  {
    id: '2026-12-06-spring-2027',
    title: 'Updated for Spring 2027',
    body: 'The course list has been updated with the Spring 2027 offered courses.',
    date: '06 Dec 2026',
    icon: 'data',
  },
  {
    id: '2026-12-06-schedule-default',
    title: 'Schedule is now the default view',
    body: 'On tablets and computers the site now opens on the Schedule tab (phones still open on List). You can switch between List and Schedule whenever you like using the toggle.',
    date: '06 Dec 2026',
    icon: 'schedule',
  },
];

export default function NotificationBell({ onReplayWelcome }: { onReplayWelcome?: () => void }) {
  const [readIds, setReadIds] = useLocalStorage<string[]>('readNotifications', []);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const markAllRead = () => setReadIds(NOTIFICATIONS.map((n) => n.id));
  const unread = NOTIFICATIONS.filter((n) => !readIds.includes(n.id)).length;

  // Notifications count as read once the panel has been opened and then closed
  // (by any route), so the unread highlight stays visible while it is open.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) markAllRead();
    wasOpen.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const toggle = () => {
    setOpen((o) => !o);
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        onClick={toggle}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        title="Notifications"
        className="relative w-9 h-9 flex items-center justify-center rounded-control border border-rule text-ink-2 hover:text-ink hover:bg-rule-soft transition-colors duration-150 ease-spring cursor-pointer"
      >
        <FaBell size={15} />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-pill bg-bad text-white text-micro font-bold flex items-center justify-center tabular-nums">
            {unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-[320px] max-w-[calc(100vw-1.5rem)] rounded-control border border-rule bg-raised shadow-hover z-50 overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-rule">
            <span className="text-body font-semibold text-ink">Notifications</span>
            {unread > 0 && (
              <button
                onClick={markAllRead}
                className="text-mini text-accent hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-[60vh] overflow-y-auto custom-scrollbar">
            {NOTIFICATIONS.map((n) => {
              const isUnread = !readIds.includes(n.id);
              const Icon = n.icon === 'schedule' ? FaCalendarAlt : n.icon === 'planner' ? FaRoute : FaCheckCircle;
              return (
                <li
                  key={n.id}
                  className={`flex gap-3 px-3 py-3 border-b border-rule last:border-b-0 ${isUnread ? 'bg-accent/10' : ''}`}
                >
                  <span className="mt-0.5 w-7 h-7 shrink-0 rounded-pill bg-accent/15 text-accent flex items-center justify-center">
                    <Icon size={13} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-body font-semibold text-ink flex items-center gap-1.5">
                      {n.title}
                      {isUnread && <span className="w-1.5 h-1.5 rounded-pill bg-accent shrink-0" />}
                    </p>
                    <p className="text-mini text-ink-2 mt-0.5">{n.body}</p>
                    {n.link && (
                      <a
                        href={n.link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 mt-1.5 text-mini font-semibold text-accent hover:underline"
                      >
                        {n.link.label} <FaArrowRight size={9} />
                      </a>
                    )}
                    <p className="text-micro text-ink-3 mt-1">{n.date}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          {onReplayWelcome && (
            <button
              onClick={() => { setOpen(false); onReplayWelcome(); }}
              className="w-full flex items-center gap-2 px-3 py-2.5 border-t border-rule text-mini font-semibold text-accent hover:bg-rule-soft transition-colors duration-150 cursor-pointer"
            >
              <FaQuestionCircle size={12} /> Show me how to use Course Koi
            </button>
          )}
        </div>
      )}
    </div>
  );
}
