'use client';
import { useQuery } from '@tanstack/react-query';
import { Building2 } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { ErrorBlock, LoadingBlock } from '@/components/common/states';
import { CompanyStatus } from '@/components/common/status';
import { buttonVariants } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useFormat } from '@/lib/format';
import type { CompanyRow } from '@/lib/types';

export default function CompaniesPage() {
  const t = useTranslations('companies');
  const tr = useTranslations('companyRoles');
  const { date } = useFormat();
  const q = useQuery({ queryKey: ['companies'], queryFn: () => api<CompanyRow[]>('/portal/companies') });
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      {q.isPending ? <LoadingBlock /> : q.isError ? <ErrorBlock error={q.error} onRetry={() => q.refetch()} /> : q.data.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {q.data.map((c) => (
            <Link key={c.id} href={`/companies/${c.id}`} className="flex flex-col gap-3 rounded-xl border p-5 transition-colors hover:border-foreground">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{c.name}</p>
                  <p className="text-sm text-muted-foreground">{c.licenceNumber ?? t('noLicence')}</p>
                </div>
                <CompanyStatus status={c.status} />
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
                {c.issueDate ? <span>{t('issued', { date: date(c.issueDate) })}</span> : null}
                {c.expiryDate ? <span>{t('expires', { date: date(c.expiryDate) })}</span> : null}
                <span>{t('yourRole', { role: tr(c.role) })}</span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border">
          <EmptyState icon={Building2} title={t('empty')} description={t('emptyBody')} action={<Link href="/apply" className={buttonVariants()}>{t('start')}</Link>} />
        </div>
      )}
    </>
  );
}
