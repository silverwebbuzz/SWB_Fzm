'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { FilePlus2, Inbox, Search } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/common/data-table';
import { NewRequestDialog } from '@/components/work/new-request-dialog';
import { Field } from '@/components/common/field';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { useCan } from '@/components/session';
import { RequestStatusBadge } from '@/components/work/badges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError, qs } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { Page, RequestRow, RequestStatus, Service } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';

const STATUSES: RequestStatus[] = ['DRAFT', 'IN_PROGRESS', 'NEED_MORE_INFO', 'COMPLETED', 'REJECTED', 'CANCELLED'];

function Requests() {
  const t = useTranslations('work');
  const router = useRouter();
  const params = useSearchParams();
  const can = useCan();
  const { dateTime } = useDates();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(params.get('status') ?? 'all');
  const [creating, setCreating] = useState(false);
  const q = useDebounced(search);
  const list = useQuery({
    queryKey: ['requests', q, status, page],
    queryFn: () => api<Page<RequestRow>>(`/requests${qs({ search: q, status: status === 'all' ? undefined : status, page, pageSize: 20 })}`),
    placeholderData: (p) => p,
  });

  const columns = useMemo<ColumnDef<RequestRow, unknown>[]>(() => [
    { id: 'number', header: t('col.request'), cell: ({ row: { original: r } }) => <div><p className="font-mono text-sm font-medium">{r.number}</p><p className="text-xs text-muted-foreground">{r.service.name}</p></div> },
    { id: 'applicant', header: t('col.applicant'), cell: ({ row: { original: r } }) => <div><p>{r.applicantName}</p>{r.applicantEmail ? <p className="text-xs text-muted-foreground">{r.applicantEmail}</p> : null}</div> },
    { id: 'status', header: t('col.status'), cell: ({ row: { original: r } }) => (
      <div className="flex flex-col items-start gap-1">
        <RequestStatusBadge status={r.status} />
        {r.overdue ? <Badge variant="outline">{t('overdue')}</Badge> : null}
        {r.fastTrack ? <Badge>{t('fastTrackBadge')}</Badge> : null}
        {r.cancelRequestedAt && (r.status === 'IN_PROGRESS' || r.status === 'NEED_MORE_INFO') ? <Badge variant="outline">{t('cancelAskedBadge')}</Badge> : null}
      </div>
    ) },
    { id: 'stage', header: t('col.stage'), cell: ({ row: { original: r } }) => <div><p className="text-sm">{r.stageName ?? '—'}</p>{r.assignees.length ? <p className="text-xs text-muted-foreground">{r.assignees.join(', ')}</p> : null}</div> },
    { id: 'submitted', header: t('col.submitted'), cell: ({ row: { original: r } }) => <span className="text-sm">{r.submittedAt ? dateTime(r.submittedAt) : '—'}</span> },
  ], [t, dateTime]);

  return (
    <>
      <PageHeader title={t('requestsTitle')} description={t('requestsSubtitle')} actions={can('requests.create') ? <Button onClick={() => setCreating(true)}><FilePlus2 />{t('newRequest')}</Button> : null} />
      <Card>
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('requestSearch')} className="ps-9" />
          </div>
          <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
            <SelectTrigger className="sm:w-56"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('allStatuses')}</SelectItem>
              {STATUSES.map((s) => <SelectItem key={s} value={s}>{t(`requestStatus.${s}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <DataTable columns={columns} data={list.data?.items ?? []} total={list.data?.total} page={page} pageSize={20} onPageChange={setPage} loading={list.isPending}
          onRowClick={(r) => router.push(`/requests/${r.id}`)} empty={<EmptyState icon={Inbox} title={t('noRequests')} />} />
      </Card>
      <NewRequestDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}

export default function RequestsPage() {
  return <Suspense><Requests /></Suspense>;
}
