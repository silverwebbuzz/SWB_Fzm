'use client';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, FileText, Inbox } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ApplicationList } from '@/components/apply/application-list';
import { StartCards } from '@/components/apply/start-cards';
import { EmptyState } from '@/components/common/page-header';
import { ErrorBlock, LoadingBlock, Notice } from '@/components/common/states';
import { CompanyStatus, RequestStatus } from '@/components/common/status';
import { useMe } from '@/components/session';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';
import { localName, useFormat } from '@/lib/format';
import type { Dashboard } from '@/lib/types';
import { useLocale } from 'next-intl';

function Stat({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <Link href={href} className="rounded-xl border px-5 py-4 transition-colors hover:border-foreground">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
    </Link>
  );
}

export default function DashboardPage() {
  const t = useTranslations('dashboard');
  const me = useMe();
  const locale = useLocale();
  const { money, date, relative } = useFormat();
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api<Dashboard>('/portal/dashboard') });

  return (
    <>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">{t('hello', { name: me.firstName })}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('subtitle')}</p>
      </div>
      {q.isPending ? <LoadingBlock rows={6} /> : q.isError ? <ErrorBlock error={q.error} onRetry={() => q.refetch()} /> : (
        <div className="space-y-10">
          {q.data.counts.actionNeeded ? (
            <Notice title={t('actionNeeded', { count: q.data.counts.actionNeeded })} action={<Link href="/requests?status=NEED_MORE_INFO" className={buttonVariants({ size: 'sm' })}>{t('review')}</Link>}>{t('actionNeededBody')}</Notice>
          ) : null}
          {q.data.unpaidInvoices.map((i) => (
            <Notice key={i.id} title={t('unpaid', { number: i.number, amount: money(i.total) })} action={<Link href={i.applicationId ? `/apply/${i.applicationId}?step=payment` : `/invoices?pay=${i.id}`} className={buttonVariants({ size: 'sm' })}>{t('pay')}</Link>}>{t('unpaidBody')}</Notice>
          ))}

          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label={t('openRequests')} value={q.data.counts.openRequests} href="/requests?state=open" />
            <Stat label={t('actionCount')} value={q.data.counts.actionNeeded} href="/requests?status=NEED_MORE_INFO" />
            <Stat label={t('companies')} value={q.data.counts.companies} href="/companies" />
          </div>

          {q.data.applications.length ? (
            <section>
              <h2 className="mb-3 text-sm font-semibold">{t('continue')}</h2>
              <ApplicationList items={q.data.applications} />
            </section>
          ) : null}

          <section>
            <h2 className="mb-3 text-sm font-semibold">{t('start')}</h2>
            <StartCards open={q.data.formationOpen} />
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>{t('recent')}</CardTitle>
                <Link href="/requests" className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline">{t('viewAll')}<ArrowRight className="size-3.5 rtl:rotate-180" /></Link>
              </CardHeader>
              {q.data.recentRequests.length ? (
                <ul className="divide-y">
                  {q.data.recentRequests.map((r) => (
                    <li key={r.id}>
                      <Link href={`/requests/${r.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/40">
                        <FileText className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{localName(locale, r.service)}{r.company ? ` · ${r.company.name}` : ''}</span>
                          <span className="block text-xs text-muted-foreground">{r.number} · {relative(r.updatedAt)}</span>
                        </span>
                        <RequestStatus status={r.status} label={r.statusLabel} />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <CardContent><EmptyState icon={Inbox} title={t('noRequests')} /></CardContent>}
            </Card>
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>{t('yourCompanies')}</CardTitle>
                <Link href="/companies" className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline">{t('viewAll')}<ArrowRight className="size-3.5 rtl:rotate-180" /></Link>
              </CardHeader>
              {q.data.companies.length ? (
                <ul className="divide-y">
                  {q.data.companies.slice(0, 5).map((c) => (
                    <li key={c.id}>
                      <Link href={`/companies/${c.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/40">
                        <Building2 className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{c.name}</span>
                          <span className="block text-xs text-muted-foreground">{c.licenceNumber ?? t('noLicence')}{c.expiryDate ? ` · ${t('expires', { date: date(c.expiryDate) })}` : ''}</span>
                        </span>
                        <CompanyStatus status={c.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <CardContent><EmptyState icon={Building2} title={t('noCompanies')} description={t('noCompaniesBody')} /></CardContent>}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
