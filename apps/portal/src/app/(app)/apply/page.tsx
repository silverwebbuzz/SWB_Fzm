'use client';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ApplicationList } from '@/components/apply/application-list';
import { StartCards } from '@/components/apply/start-cards';
import { PageHeader } from '@/components/common/page-header';
import { ErrorBlock, LoadingBlock } from '@/components/common/states';
import { api } from '@/lib/api';
import type { ApplicationSummary, Catalog } from '@/lib/types';
import { STEPS } from '@/lib/types';

export default function ApplyPage() {
  const t = useTranslations('apply');
  const apps = useQuery({ queryKey: ['applications'], queryFn: () => api<ApplicationSummary[]>('/portal/applications') });
  const catalog = useQuery({ queryKey: ['catalog'], queryFn: () => api<Catalog>('/portal/catalog'), staleTime: 5 * 60_000 });
  const open = apps.data?.filter((a) => a.status === 'DRAFT' || a.status === 'AWAITING_PAYMENT') ?? [];
  const done = apps.data?.filter((a) => a.status === 'SUBMITTED') ?? [];

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle', { count: STEPS.length })} />
      {apps.isPending || catalog.isPending ? <LoadingBlock /> : apps.isError ? <ErrorBlock error={apps.error} onRetry={() => apps.refetch()} /> : (
        <div className="space-y-10">
          {open.length ? (
            <section>
              <h2 className="mb-3 text-sm font-semibold">{t('inProgress')}</h2>
              <ApplicationList items={open} />
            </section>
          ) : null}
          <section>
            <h2 className="mb-3 text-sm font-semibold">{t('startNew')}</h2>
            <StartCards open={!!catalog.data?.open} />
          </section>
          {done.length ? (
            <section>
              <h2 className="mb-3 text-sm font-semibold">{t('submitted')}</h2>
              <ApplicationList items={done} />
            </section>
          ) : null}
        </div>
      )}
    </>
  );
}
