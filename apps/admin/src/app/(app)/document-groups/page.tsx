'use client';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { FolderCheck, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { DataTable } from '@/components/common/data-table';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { CreateDialog } from '@/components/config/create-dialog';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { api } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { DocumentGroup } from '@/lib/types';

export default function DocumentGroupsPage() {
  const t = useTranslations('docs');
  const router = useRouter();
  const can = useCan();
  const { relative } = useDates();
  const [creating, setCreating] = useState(false);
  const list = useQuery({ queryKey: ['document-groups'], queryFn: () => api<DocumentGroup[]>('/document-groups') });
  const columns = useMemo<ColumnDef<DocumentGroup, unknown>[]>(() => [
    { id: 'name', header: t('group'), cell: ({ row: { original: g } }) => <div><p className="font-medium">{g.name}</p><p className="font-mono text-xs text-muted-foreground">{g.code}</p></div> },
    { id: 'docs', header: t('documents'), cell: ({ row: { original: g } }) => <span className="tabular-nums">{g.itemCount ?? g.items.length}</span> },
    { id: 'services', header: t('usedBy'), cell: ({ row: { original: g } }) => (g.services.length ? g.services.map((s) => s.name).join(', ') : <span className="text-muted-foreground">{t('notUsed')}</span>) },
    { id: 'updated', header: t('updated'), cell: ({ row: { original: g } }) => <span className="text-muted-foreground">{relative(g.updatedAt)}</span> },
  ], [t, relative]);
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} actions={can('services.manage') ? <Button onClick={() => setCreating(true)}><Plus />{t('new')}</Button> : null} />
      <Card>
        <DataTable columns={columns} data={list.data ?? []} loading={list.isPending} onRowClick={(g) => router.push(`/document-groups/${g.id}`)} empty={<EmptyState icon={FolderCheck} title={t('none')} description={t('noneHint')} />} />
      </Card>
      <CreateDialog open={creating} onOpenChange={setCreating} title={t('new')} description={t('newHint')} endpoint="/document-groups" hrefOf={(g) => `/document-groups/${g.id}`} />
    </>
  );
}
