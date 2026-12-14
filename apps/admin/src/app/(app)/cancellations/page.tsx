'use client';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Ban, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { DataTable } from '@/components/common/data-table';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { InvoiceStatusBadge } from '@/components/work/registry-badges';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api, qs } from '@/lib/api';
import { useDates } from '@/lib/format';
import { useMoney } from '@/lib/money';
import type { CancellationRow, Page } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';

/** Customer requests to cancel, oldest first. Staff open a request to accept or decline. */
export default function CancellationsPage() {
  const t = useTranslations('backoffice');
  const router = useRouter();
  const money = useMoney();
  const { dateTime, relative } = useDates();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const list = useQuery({
    queryKey: ['cancellations', q, page],
    queryFn: () => api<Page<CancellationRow>>(`/requests/cancellations${qs({ search: q, page, pageSize: 20 })}`),
    placeholderData: (p) => p,
    refetchInterval: 60_000,
  });
  const columns = useMemo<ColumnDef<CancellationRow, unknown>[]>(() => [
    { id: 'request', header: t('col.request'), cell: ({ row: { original: r } }) => <div><p className="font-mono text-sm font-medium">{r.number}</p><p className="text-xs text-muted-foreground">{r.service.name}{r.stageName ? ` · ${r.stageName}` : ''}</p></div> },
    { id: 'who', header: t('col.applicant'), cell: ({ row: { original: r } }) => <div><p>{r.company?.name ?? r.applicantName}</p><p className="text-xs text-muted-foreground">{r.applicantEmail ?? r.applicantName}</p></div> },
    { id: 'reason', header: t('col.reason'), cell: ({ row: { original: r } }) => <div className="max-w-xs"><p className="line-clamp-2 text-sm">{r.cancelReason ?? '—'}</p><p className="text-xs text-muted-foreground" title={dateTime(r.cancelRequestedAt)}>{relative(r.cancelRequestedAt)}</p></div> },
    {
      id: 'billing', header: t('col.billing'),
      cell: ({ row: { original: r } }) => r.invoices.length ? (
        <ul className="space-y-1">{r.invoices.map((i) => <li key={i.number} className="flex items-center gap-2 text-sm"><span className="tabular-nums">{money(i.total)}</span><InvoiceStatusBadge status={i.status} /></li>)}</ul>
      ) : <span className="text-sm text-muted-foreground">{t('noInvoice')}</span>,
    },
  ], [t, money, dateTime, relative]);

  return (
    <>
      <PageHeader title={t('cancellationsTitle')} description={t('cancellationsSubtitle')} />
      <Card>
        <div className="border-b p-3">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('cancellationSearch')} className="ps-9" aria-label={t('cancellationSearch')} />
          </div>
        </div>
        <DataTable columns={columns} data={list.data?.items ?? []} total={list.data?.total} page={page} pageSize={20} onPageChange={setPage} loading={list.isPending}
          onRowClick={(r) => router.push(`/requests/${r.id}`)} empty={<EmptyState icon={Ban} title={t('noCancellations')} description={t('noCancellationsHint')} />} />
      </Card>
    </>
  );
}
