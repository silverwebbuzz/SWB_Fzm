'use client';
import { useFormatter, useNow } from 'next-intl';

/** Locale-aware date and money helpers (Asia/Dubai time zone is set in i18n/request.ts). */
export function useFormat() {
  const f = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  return {
    date: (v: string | Date) => f.dateTime(new Date(v), { day: '2-digit', month: 'short', year: 'numeric' }),
    dateTime: (v: string | Date) => f.dateTime(new Date(v), { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
    relative: (v: string | Date) => f.relativeTime(new Date(v), now),
    /** Amounts from the API are in fils. */
    money: (fils: number) => `AED ${f.number(fils / 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    /** Prices in the catalogue are in dirhams. */
    aed: (aed: number) => `AED ${f.number(aed, { maximumFractionDigits: 2 })}`,
    number: (n: number) => f.number(n),
  };
}

/** Picks the Arabic name when the page is in Arabic and one exists. */
export const localName = (locale: string, item: { name: string; nameAr?: string | null } | null | undefined) => (!item ? '' : locale === 'ar' && item.nameAr ? item.nameAr : item.name);
