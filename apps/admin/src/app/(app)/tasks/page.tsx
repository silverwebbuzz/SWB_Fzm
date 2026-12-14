'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Hand, ListTodo, Search, Zap } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/common/data-table';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { Due } from '@/components/work/badges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError, qs } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { Page, Queue, TaskCounts, TaskRow } from '@/lib/types';
import { fullName } from '@/lib/utils';
import { useDebounced } from '@/lib/use-debounce';

type View = 'mine' | 'team' | 'unassigned' | 'future' | 'on_hold' | 'closed';
const VIEWS: { key: View; count?: keyof TaskCounts }[] = [
  { key: 'mine', count: 'mine' }, { key: 'team', count: 'team' }, { key: 'unassigned', count: 'unassigned' }, { key: 'future', count: 'future' }, { key: 'on_hold', count: 'onHold' }, { key: 'closed' },
];

function Tasks() {
  const t = useTranslations('work');
  const params = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const { dateTime } = useDates();
  const view = (params.get('view') as View) || 'mine';
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [queueId, setQueueId] = useState('all');
  const q = useDebounced(search);

  const counts = useQuery({ queryKey: ['task-counts'], queryFn: () => api<TaskCounts>('/tasks/counts'), refetchInterval: 60_000 });
  const queues = useQuery({ queryKey: ['queues'], queryFn: () => api<Queue[]>('/queues') });
  const list = useQuery({
    queryKey: ['tasks', view, q, queueId, page],
    queryFn: () => api<Page<TaskRow>>(`/tasks${qs({ view, search: q, queueId: queueId === 'all' ? undefined : queueId, page, pageSize: 20 })}`),
    placeholderData: (p) => p,
    refetchInterval: 60_000,
  });
  const claim = useMutation({
    mutationFn: (id: string) => api(`/tasks/${id}/claim`, { method: 'POST' }),
    onSuccess: () => { toast.success(t('claimed')); qc.invalidateQueries({ queryKey: ['tasks'] }); qc.invalidateQueries({ queryKey: ['task-counts'] }); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t('error')),
  });

  const columns = useMemo<ColumnDef<TaskRow, unknown>[]>(() => [
    {
      id: 'request', header: t('col.request'),
      cell: ({ row: { original: r } }) => (
        <div>
          <p className="flex flex-wrap items-center gap-1.5 font-mono text-sm font-medium">{r.request.number}
            {r.request.fastTrack ? <Badge className="font-sans"><Zap className="size-3" />{t('fastTrackBadge')}</Badge> : null}
            {r.request.cancelRequestedAt ? <Badge variant="outline" className="font-sans">{t('cancelAskedBadge')}</Badge> : null}
          </p>
          <p className="text-xs text-muted-foreground">{r.request.service.name}</p>
        </div>
      ),
    },
    { id: 'task', header: t('col.task'), cell: ({ row: { original: r } }) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.queue?.name ?? '—'}</p></div> },
    { id: 'applicant', header: t('col.applicant'), cell: ({ row: { original: r } }) => r.request.applicantName },
    { id: 'assignee', header: t('col.assignee'), cell: ({ row: { original: r } }) => (r.assignee ? fullName(r.assignee) : <span className="text-muted-foreground">{t('unassigned')}</span>) },
    view === 'closed'
      ? { id: 'done', header: t('col.completed'), cell: ({ row: { original: r } }) => (r.completedAt ? <span className="text-sm">{dateTime(r.completedAt)}</span> : '—') }
      : view === 'future'
        ? { id: 'later', header: t('col.later'), cell: ({ row: { original: r } }) => (r.deferredUntil ? <span className="text-sm">{dateTime(r.deferredUntil)}</span> : '—') }
        : view === 'on_hold'
          ? { id: 'hold', header: t('col.holdReason'), cell: ({ row: { original: r } }) => <span className="text-sm">{r.holdKind === 'STAFF' ? r.holdReason ?? '—' : t('waitingApplicant')}</span> }
          : { id: 'due', header: t('col.due'), cell: ({ row: { original: r } }) => <Due dueAt={r.dueAt} /> },
    {
      id: 'actions', header: '', size: 90,
      cell: ({ row: { original: r } }) => (view === 'unassigned' ? (
        <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); claim.mutate(r.id); }} disabled={claim.isPending}><Hand />{t('claim')}</Button>
      ) : null),
    },
  ], [t, view, dateTime, claim]);

  return (
    <>
      <PageHeader title={t('tasksTitle')} description={t('tasksSubtitle')} />
      <Tabs value={view} onValueChange={(v) => { setPage(1); router.replace(`/tasks?view=${v}`); }}>
        <TabsList className="mb-4 overflow-x-auto">
          {VIEWS.map((v) => (
            <TabsTrigger key={v.key} value={v.key}>
              {t(`view.${v.key}`)}
              {v.count && counts.data ? <span className="rounded bg-muted px-1.5 text-xs tabular-nums">{counts.data[v.count]}</span> : null}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {counts.data?.overdue && view === 'mine' ? <p className="mb-3 text-sm font-semibold">{t('overdueNotice', { count: counts.data.overdue })}</p> : null}
      <Card>
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('taskSearch')} className="ps-9" />
          </div>
          <Select value={queueId} onValueChange={(v) => { setQueueId(v); setPage(1); }}>
            <SelectTrigger className="sm:w-56"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('allQueues')}</SelectItem>
              {queues.data?.map((qq) => <SelectItem key={qq.id} value={qq.id}>{qq.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <DataTable
          columns={columns}
          data={list.data?.items ?? []}
          total={list.data?.total}
          page={page}
          pageSize={20}
          onPageChange={setPage}
          loading={list.isPending}
          onRowClick={(r) => router.push(`/requests/${r.request.id}`)}
          empty={<EmptyState icon={ListTodo} title={t(`empty.${view}`)} />}
        />
      </Card>
    </>
  );
}

export default function TasksPage() {
  return <Suspense><Tasks /></Suspense>;
}
