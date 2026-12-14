'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Search, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/common/data-table';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, ApiError, qs } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { CustomerRow, Page } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';

export default function CustomersPage() {
  const t = useTranslations('registry');
  const can = useCan();
  const qc = useQueryClient();
  const { dateTime, relative } = useDates();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [toggling, setToggling] = useState<CustomerRow | null>(null);
  const q = useDebounced(search);
  const list = useQuery({ queryKey: ['customers', q, page], queryFn: () => api<Page<CustomerRow>>(`/customers${qs({ search: q, page, pageSize: 20 })}`), placeholderData: (p) => p });
  const setStatus = useMutation({
    mutationFn: (c: CustomerRow) => api(`/customers/${c.id}`, { method: 'PATCH', json: { status: c.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' } }),
    onSuccess: () => { toast.success(t('customerUpdated')); setToggling(null); qc.invalidateQueries({ queryKey: ['customers'] }); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t('error')),
  });
  const columns = useMemo<ColumnDef<CustomerRow, unknown>[]>(() => [
    { id: 'name', header: t('col.customer'), cell: ({ row: { original: c } }) => <div><p className="font-medium">{c.firstName} {c.lastName}</p><p className="text-xs text-muted-foreground">{c.email}{c.phone ? ` · ${c.phone}` : ''}</p></div> },
    { id: 'companies', header: t('col.companies'), cell: ({ row: { original: c } }) => c.companies.length ? (
      <div className="flex flex-col gap-0.5">{c.companies.map((m) => <Link key={m.company.id} href={`/companies/${m.company.id}`} className="text-sm underline-offset-4 hover:underline">{m.company.name} <span className="text-xs text-muted-foreground">· {t(`companyRole.${m.role}`)}</span></Link>)}</div>
    ) : <span className="text-muted-foreground">—</span> },
    { id: 'activity', header: t('col.activity'), cell: ({ row: { original: c } }) => <span className="text-xs text-muted-foreground">{t('customerCounts', { applications: c._count.applications, requests: c._count.requests })}</span> },
    { id: 'login', header: t('col.lastLogin'), cell: ({ row: { original: c } }) => <span className="text-sm" title={c.lastLoginAt ? dateTime(c.lastLoginAt) : undefined}>{c.lastLoginAt ? relative(c.lastLoginAt) : t('never')}</span> },
    { id: 'status', header: t('col.status'), cell: ({ row: { original: c } }) => <Badge variant={c.status === 'ACTIVE' ? 'outline' : 'muted'}>{t(`customerStatus.${c.status}`)}</Badge> },
    ...(can('customers.manage') ? [{ id: 'actions', header: '', cell: ({ row: { original: c } }: { row: { original: CustomerRow } }) => <Button size="sm" variant={c.status === 'ACTIVE' ? 'ghost' : 'outline'} onClick={() => setToggling(c)}>{c.status === 'ACTIVE' ? t('deactivate') : t('reactivate')}</Button> }] : []),
  ], [t, dateTime, relative, can]);
  return (
    <>
      <PageHeader title={t('customersTitle')} description={t('customersSubtitle')} />
      <Card>
        <div className="border-b p-3">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('customerSearch')} className="ps-9" />
          </div>
        </div>
        <DataTable columns={columns} data={list.data?.items ?? []} total={list.data?.total} page={page} pageSize={20} onPageChange={setPage} loading={list.isPending}
          empty={<EmptyState icon={UserRound} title={t('noCustomers')} />} />
      </Card>
      <ConfirmDialog
        open={!!toggling} onOpenChange={(o) => !o && setToggling(null)}
        title={toggling?.status === 'ACTIVE' ? t('deactivateTitle', { email: toggling.email }) : t('reactivateTitle', { email: toggling?.email ?? '' })}
        description={toggling?.status === 'ACTIVE' ? t('deactivateBody') : t('reactivateBody')}
        confirmLabel={toggling?.status === 'ACTIVE' ? t('deactivate') : t('reactivate')} cancelLabel={t('cancel')}
        busy={setStatus.isPending} onConfirm={() => toggling && setStatus.mutate(toggling)}
      />
    </>
  );
}
