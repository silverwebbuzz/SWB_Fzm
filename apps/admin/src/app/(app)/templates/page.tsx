'use client';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { FileText, Plus } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense, useMemo, useState } from 'react';
import { DataTable } from '@/components/common/data-table';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { CHANNELS } from '@/components/config/constants';
import { CreateDialog } from '@/components/config/create-dialog';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, qs } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { Page, Template } from '@/lib/types';

function TemplatesPageInner() {
  const t = useTranslations('config');
  const router = useRouter();
  const can = useCan();
  const { date } = useDates();
  const params = useSearchParams();
  const [channel, setChannel] = useState(() => params.get('channel') ?? 'all');
  const [creating, setCreating] = useState(false);
  const list = useQuery({ queryKey: ['templates', channel], queryFn: () => api<Page<Template>>(`/templates${qs({ pageSize: 100, channel: channel === 'all' ? undefined : channel })}`) });
  const columns = useMemo<ColumnDef<Template, unknown>[]>(() => [
    { id: 'name', header: t('col.template'), cell: ({ row: { original: x } }) => <div><p className="font-medium">{x.name}</p><p className="font-mono text-xs text-muted-foreground">{x.code}</p></div> },
    { id: 'channel', header: t('col.channel'), cell: ({ row: { original: x } }) => <Badge variant="outline">{t(`channel.${x.channel}`)}</Badge> },
    { id: 'version', header: t('col.version'), cell: ({ row: { original: x } }) => <span className="tabular-nums">v{x.version}</span> },
    { id: 'active', header: t('col.status'), cell: ({ row: { original: x } }) => (x.active ? <Badge>{t('active')}</Badge> : <Badge variant="muted">{t('inactive')}</Badge>) },
    { id: 'updated', header: t('col.updated'), cell: ({ row: { original: x } }) => <span className="text-muted-foreground">{date(x.updatedAt)}</span> },
  ], [t, date]);
  return (
    <>
      <PageHeader title={t('templatesTitle')} description={t('templatesSubtitle')} actions={can('templates.manage') ? <Button onClick={() => setCreating(true)}><Plus />{t('newTemplate')}</Button> : null} />
      <Card>
        <div className="border-b p-4">
          <Select value={channel} onValueChange={setChannel}>
            <SelectTrigger className="sm:w-52"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('allChannels')}</SelectItem>
              {CHANNELS.map((c) => <SelectItem key={c} value={c}>{t(`channel.${c}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <DataTable columns={columns} data={list.data?.items ?? []} loading={list.isPending} onRowClick={(x) => router.push(`/templates/${x.id}`)} empty={<EmptyState icon={FileText} title={t('noTemplates')} />} />
      </Card>
      <CreateDialog open={creating} onOpenChange={setCreating} title={t('newTemplate')} description={t('newTemplateHint')} endpoint="/templates" hrefOf={(x) => `/templates/${x.id}`}
        choice={{ name: 'channel', label: t('col.channel'), options: CHANNELS.map((c) => ({ value: c, label: t(`channel.${c}`) })) }} />
    </>
  );
}

export default function TemplatesPage() {
  return <Suspense><TemplatesPageInner /></Suspense>;
}
