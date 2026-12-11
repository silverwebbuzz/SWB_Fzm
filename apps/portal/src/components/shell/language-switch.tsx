'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Languages } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

/** Switches between English and Arabic; saved on the account too when signed in. */
export function LanguageSwitch({ signedIn = false }: { signedIn?: boolean }) {
  const t = useTranslations('shell');
  const locale = useLocale();
  const router = useRouter();
  const qc = useQueryClient();
  const next = locale === 'ar' ? 'en' : 'ar';
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={t('language')}
      onClick={async () => {
        document.cookie = `NEXT_LOCALE=${next}; path=/; max-age=31536000; samesite=lax`;
        if (signedIn) {
          await api('/portal/me', { method: 'PATCH', json: { locale: next } }).catch(() => undefined);
          await qc.invalidateQueries({ queryKey: ['me'] });
        }
        router.refresh();
      }}
    >
      <Languages />
      <span className="font-medium">{locale === 'ar' ? 'EN' : 'ع'}</span>
    </Button>
  );
}
