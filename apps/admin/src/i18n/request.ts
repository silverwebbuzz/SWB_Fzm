import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';

export const LOCALES = ['en', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];

/** Language comes from the NEXT_LOCALE cookie (set by the language switch and at sign-in). */
export default getRequestConfig(async () => {
  const store = await cookies();
  const locale: Locale = store.get('NEXT_LOCALE')?.value === 'ar' ? 'ar' : 'en';
  return { locale, messages: (await import(`../../messages/${locale}.json`)).default, timeZone: 'Asia/Dubai' };
});
