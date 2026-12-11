'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Inbox, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense, useState } from 'react';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { ErrorBlock, LoadingBlock } from '@/components/common/states';
import { RequestStatus } from '@/components/common/status';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { api, qs } from '@/lib/api';
import { localName, useFormat } from '@/lib/format';
import type { CompanyRow, Page, RequestRow } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';

const STATUSES = ['IN_PROGRESS', 'NEED_MORE_INFO', 'COMPLETED', 'REJECTED', 'CANCELLED'] as const;

function RequestsList() {
  const t = useTranslations('requests');
  const ts = useTranslations('status.request');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { date, relative } = useFormat();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const term = useDebounced(search);
  const status = params.get('status') ?? '';
  const state = params.get('state') ?? '';
  const companyId = params.get('companyId') ?? '';
  const page = Number(params.get('page') ?? 1) || 1;
  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    if (k !== 'page') next.delete('page');
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const companies = useQuery({ queryKey: ['companies'], queryFn: () => api<CompanyRow[]>('/portal/companies') });
  const q = useQuery({
    queryKey: ['requests', term, status, state, companyId, page],
    queryFn: () => api<Page<RequestRow>>(`/portal/requests${qs({ search: term, status, state, companyId, page, pageSize: 20 })}`),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_180px_180px_200px]">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('search')} aria-label={t('search')} className="ps-9" />
        </div>
        <NativeSelect value={state} onChange={(e) => setParam('state', e.target.value)} aria-label={t('state')}>
          <option value="">{t('allStates')}</option>
          <option value="open">{t('open')}</option>
          <option value="closed">{t('closed')}</option>
        </NativeSelect>
        <NativeSelect value={status} onChange={(e) => setParam('status', e.target.value)} aria-label={t('status')}>
          <option value="">{t('allStatuses')}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{ts(s)}</option>)}
        </NativeSelect>
        <NativeSelect value={companyId} onChange={(e) => setParam('companyId', e.target.value)} aria-label={t('company')}>
          <option value="">{t('allCompanies')}</option>
          {companies.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </NativeSelect>
      </div>
      {q.isPending ? <LoadingBlock /> : q.isError ? <ErrorBlock error={q.error} onRetry={() => q.refetch()} /> : q.data.items.length ? (
        <>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 text-start font-medium">{t('number')}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t('service')}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t('company')}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t('submitted')}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t('updated')}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t('status')}</th>
                </tr>
              </thead>
              <tbody>
                {q.data.items.map((r) => (
                  <tr key={r.id} className="border-t hover:bg-muted/40">
                    <td className="px-4 py-3 font-medium"><Link href={`/requests/${r.id}`} className="underline-offset-4 hover:underline">{r.number}</Link></td>
                    <td className="px-4 py-3">{localName(locale, r.service)}</td>
                    <td className="px-4 py-3">{r.company?.name ?? '—'}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{r.submittedAt ? date(r.submittedAt) : '—'}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{relative(r.updatedAt)}</td>
                    <td className="px-4 py-3"><RequestStatus status={r.status} label={r.statusLabel} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {q.data.total > q.data.pageSize ? (
            <div className="mt-3 flex items-center justify-end gap-2 text-sm">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setParam('page', String(page - 1))}>{t('prev')}</Button>
              <span className="tabular-nums text-muted-foreground">{page} / {Math.ceil(q.data.total / q.data.pageSize)}</span>
              <Button variant="outline" size="sm" disabled={page * q.data.pageSize >= q.data.total} onClick={() => setParam('page', String(page + 1))}>{t('next')}</Button>
            </div>
          ) : null}
        </>
      ) : <div className="rounded-xl border"><EmptyState icon={Inbox} title={t('empty')} description={t('emptyBody')} /></div>}
    </>
  );
}

export default function RequestsPage() {
  return <Suspense fallback={<LoadingBlock />}><RequestsList /></Suspense>;
}
