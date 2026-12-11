'use client';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Boxes, Plus } from 'lucide-react';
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
import { CATEGORIES } from '@/components/config/constants';
import type { Page, Service } from '@/lib/types';

export default function ServicesPage() {
  const t = useTranslations('config');
  const router = useRouter();
  const can = useCan();
  const [creating, setCreating] = useState(false);
  const list = useQuery({ queryKey: ['services'], queryFn: () => api<Page<Service>>('/services?pageSize=100') });
  const columns = useMemo<ColumnDef<Service, unknown>[]>(() => [
    { id: 'name', header: t('col.service'), cell: ({ row: { original: s } }) => <div><p className="font-medium">{s.name}</p><p className="font-mono text-xs text-muted-foreground">{s.code}</p></div> },
    { id: 'category', header: t('col.category'), cell: ({ row: { original: s } }) => t(`category.${s.category}`) },
    { id: 'form', header: t('col.form'), cell: ({ row: { original: s } }) => s.form?.name ?? <span className="text-muted-foreground">—</span> },
    { id: 'process', header: t('col.process'), cell: ({ row: { original: s } }) => s.process?.name ?? <span className="text-muted-foreground">—</span> },
    { id: 'requests', header: t('col.requests'), cell: ({ row: { original: s } }) => <span className="tabular-nums">{s.requestCount ?? 0}</span> },
    { id: 'status', header: t('col.status'), cell: ({ row: { original: s } }) => (s.active ? <Badge>{t('active')}</Badge> : <Badge variant="dashed">{t('inactive')}</Badge>) },
  ], [t]);
  return (
    <>
      <PageHeader title={t('servicesTitle')} description={t('servicesSubtitle')} actions={can('services.manage') ? <Button onClick={() => setCreating(true)}><Plus />{t('newService')}</Button> : null} />
      <Card>
        <DataTable columns={columns} data={list.data?.items ?? []} loading={list.isPending} onRowClick={(s) => router.push(`/services/${s.id}`)} empty={<EmptyState icon={Boxes} title={t('noServices')} />} />
      </Card>
      <CreateDialog open={creating} onOpenChange={setCreating} title={t('newService')} endpoint="/services" hrefOf={(s) => `/services/${s.id}`}
        choice={{ name: 'category', label: t('col.category'), options: CATEGORIES.map((c) => ({ value: c, label: t(`category.${c}`) })) }} />
    </>
  );
}
