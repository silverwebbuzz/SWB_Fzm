'use client';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, FileInput } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { DataTable } from '@/components/common/data-table';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { CreateDialog } from '@/components/config/create-dialog';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { api } from '@/lib/api';
import type { Page, FormSummary } from '@/lib/types';

export default function FormsPage() {
  const t = useTranslations('config');
  const router = useRouter();
  const can = useCan();
  const [creating, setCreating] = useState(false);
  const list = useQuery({ queryKey: ['forms'], queryFn: () => api<Page<FormSummary>>('/forms?pageSize=100') });
  const columns = useMemo<ColumnDef<FormSummary, unknown>[]>(() => [
    { id: 'name', header: t('col.form'), cell: ({ row: { original: p } }) => <div><p className="font-medium">{p.name}</p><p className="font-mono text-xs text-muted-foreground">{p.code}</p></div> },
    { id: 'version', header: t('col.version'), cell: ({ row: { original: p } }) => <div className="flex gap-1.5">{p.published ? <Badge>v{p.published}</Badge> : <Badge variant="muted">{t('unpublished')}</Badge>}{p.hasDraft ? <Badge variant="dashed">{t('versionStatus.DRAFT')}</Badge> : null}</div> },
    { id: 'services', header: t('col.services'), cell: ({ row: { original: p } }) => <span className="tabular-nums">{p.serviceCount}</span> },
  ], [t]);
  return (
    <>
      <PageHeader title={t('formsTitle')} description={t('formsSubtitle')} actions={can('forms.manage') ? <Button onClick={() => setCreating(true)}><Plus />{t('newForm')}</Button> : null} />
      <Card><DataTable columns={columns} data={list.data?.items ?? []} loading={list.isPending} onRowClick={(p) => router.push(`/forms/${p.id}`)} empty={<EmptyState icon={FileInput} title={t('noForms')} />} /></Card>
      <CreateDialog open={creating} onOpenChange={setCreating} title={t('newForm')} description={t('newFormHint')} endpoint="/forms" hrefOf={(p) => `/forms/${p.id}`} />
    </>
  );
}
