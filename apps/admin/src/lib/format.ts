'use client';
import { useFormatter, useNow } from 'next-intl';

/** Locale-aware date helpers (Asia/Dubai time zone is set in i18n/request.ts). */
export function useDates() {
  const f = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  return {
    date: (v: string | Date) => f.dateTime(new Date(v), { day: '2-digit', month: 'short', year: 'numeric' }),
    dateTime: (v: string | Date) => f.dateTime(new Date(v), { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
    relative: (v: string | Date) => f.relativeTime(new Date(v), now),
  };
}
