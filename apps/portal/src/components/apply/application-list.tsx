'use client';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ApplicationStatus } from '@/components/common/status';
import { useFormat } from '@/lib/format';
import type { ApplicationSummary } from '@/lib/types';
import { STEPS } from '@/lib/types';

/** Steps with answers (payment is not one of them). */
const DATA_STEPS = STEPS.filter((s) => s !== 'payment');

export function ApplicationList({ items }: { items: ApplicationSummary[] }) {
  const t = useTranslations('apply');
  const { relative } = useFormat();
  return (
    <ul className="divide-y rounded-xl border">
      {items.map((a) => {
        const done = a.completed.filter((s) => (DATA_STEPS as string[]).includes(s)).length;
        return (
          <li key={a.id}>
            <Link href={a.status === 'SUBMITTED' && a.requestId ? `/requests/${a.requestId}` : `/apply/${a.id}`} className="flex flex-col gap-2 px-5 py-4 hover:bg-muted/40 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{a.name ?? t('untitled')}</p>
                <p className="text-xs text-muted-foreground">{t(`types.${a.type}.title`)} · {t('updated', { when: relative(a.updatedAt) })}</p>
              </div>
              <div className="flex items-center gap-3">
                {a.status === 'DRAFT' ? (
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-foreground" style={{ width: `${(done / DATA_STEPS.length) * 100}%` }} /></span>
                    {t('progress', { done, total: DATA_STEPS.length })}
                  </span>
                ) : null}
                <ApplicationStatus status={a.status} />
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
