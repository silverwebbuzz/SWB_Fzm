'use client';
import { useFormatter } from 'next-intl';

/** Amounts from the API are in fils (1/100 AED). */
export function useMoney() {
  const f = useFormatter();
  return (fils: number) => `AED ${f.number(fils / 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
