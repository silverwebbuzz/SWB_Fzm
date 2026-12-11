'use client';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import type { StaffStatus } from '@/lib/types';

/** Black and white status language: filled = active, dashed = waiting, muted = off. */
export function StaffStatusBadge({ status }: { status: StaffStatus }) {
  const t = useTranslations('status');
  if (status === 'ACTIVE') return <Badge>{t('ACTIVE')}</Badge>;
  if (status === 'INVITED') return <Badge variant="dashed">{t('INVITED')}</Badge>;
  return <Badge variant="muted" className="line-through decoration-1">{t('INACTIVE')}</Badge>;
}

export function AvailabilityLabel({ availability, onLeave }: { availability: string; onLeave?: boolean }) {
  const t = useTranslations('availability');
  const state = onLeave ? 'ON_LEAVE' : availability;
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span className={state === 'AVAILABLE' ? 'size-2 rounded-full bg-foreground' : state === 'ON_LEAVE' ? 'size-2 rounded-full border border-foreground' : 'size-2 rounded-full bg-muted-foreground/40'} />
      {t(state)}
    </span>
  );
}
