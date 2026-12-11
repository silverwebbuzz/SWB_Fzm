'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/controls';
import { api, qs } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { NotificationItem, Page } from '@/lib/types';
import { cn } from '@/lib/utils';

export default function NotificationsPage() {
  const t = useTranslations('notifications');
  const router = useRouter();
  const qc = useQueryClient();
  const { relative, dateTime } = useDates();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['notifications', filter, page],
    queryFn: () => api<Page<NotificationItem> & { unread: number }>(`/notifications${qs({ unread: filter === 'unread' || undefined, page, pageSize: 20 })}`),
  });
  const invalidate = () => qc.invalidateQueries({ queryKey: ['notifications'] });
  const readAll = useMutation({ mutationFn: () => api('/notifications/read-all', { method: 'POST' }), onSuccess: invalidate });
  const read = useMutation({ mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'POST' }), onSuccess: invalidate });
  const pages = query.data ? Math.max(1, Math.ceil(query.data.total / 20)) : 1;

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('subtitle', { count: query.data?.unread ?? 0 })}
        actions={<Button variant="outline" disabled={!query.data?.unread || readAll.isPending} onClick={() => readAll.mutate()}><CheckCheck />{t('markAllRead')}</Button>}
      />
      <Tabs value={filter} onValueChange={(v) => { setFilter(v as 'all' | 'unread'); setPage(1); }} className="mb-4">
        <TabsList>
          <TabsTrigger value="all">{t('all')}</TabsTrigger>
          <TabsTrigger value="unread">{t('unread')}</TabsTrigger>
        </TabsList>
      </Tabs>
      <Card>
        {query.data?.items.length ? (
          <ul className="divide-y">
            {query.data.items.map((n) => (
              <li key={n.id}>
                <button
                  className="flex w-full items-start gap-4 px-5 py-4 text-start hover:bg-muted/60"
                  onClick={() => {
                    if (!n.readAt) read.mutate(n.id);
                    if (n.link) router.push(n.link);
                  }}
                >
                  <span className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', n.readAt ? 'border border-muted-foreground/50' : 'bg-foreground')} />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-sm', !n.readAt && 'font-semibold')}>{n.title}</span>
                    <span className="block text-sm text-muted-foreground">{n.body}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground" title={dateTime(n.createdAt)}>{relative(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          !query.isPending && <EmptyState icon={Bell} title={t('empty')} />
        )}
        {pages > 1 ? (
          <div className="flex justify-end gap-2 border-t p-3">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('newer')}</Button>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('older')}</Button>
          </div>
        ) : null}
      </Card>
    </>
  );
}
