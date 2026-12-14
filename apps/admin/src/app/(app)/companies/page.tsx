'use client';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Building2, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { DataTable } from '@/components/common/data-table';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { CompanyStatusBadge } from '@/components/work/registry-badges';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, qs } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { CompanyRow, CompanyStatus, Page } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';

const STATUSES: CompanyStatus[] = ['IN_FORMATION', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'EXPIRED', 'CANCELLED'];

export default function CompaniesPage() {
  const t = useTranslations('registry');
  const router = useRouter();
  const { date } = useDates();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const q = useDebounced(search);
  const list = useQuery({
    queryKey: ['companies', q, status, page],
    queryFn: () => api<Page<CompanyRow>>(`/companies${qs({ search: q, status: status === 'all' ? undefined : status, page, pageSize: 20 })}`),
    placeholderData: (p) => p,
  });
  const columns = useMemo<ColumnDef<CompanyRow, unknown>[]>(() => [
    { id: 'name', header: t('col.company'), cell: ({ row: { original: c } }) => <div><p className="font-medium">{c.name}</p><p className="text-xs text-muted-foreground">{[c.legalForm, c.package].filter(Boolean).join(' · ')}</p></div> },
    { id: 'licence', header: t('col.licence'), cell: ({ row: { original: c } }) => <span className="font-mono text-sm">{c.licenceNumber ?? '—'}</span> },
    { id: 'status', header: t('col.status'), cell: ({ row: { original: c } }) => <CompanyStatusBadge status={c.status} /> },
    { id: 'expiry', header: t('col.expiry'), cell: ({ row: { original: c } }) => <span className="text-sm">{c.expiryDate ? date(c.expiryDate) : '—'}</span> },
    { id: 'counts', header: t('col.counts'), cell: ({ row: { original: c } }) => <span className="text-xs text-muted-foreground">{t('counts', { people: c._count.people, users: c._count.users, requests: c._count.requests })}</span> },
  ], [t, date]);
  return (
    <>
      <PageHeader title={t('companiesTitle')} description={t('companiesSubtitle')} />
      <Card>
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('companySearch')} className="ps-9" />
          </div>
          <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
            <SelectTrigger className="sm:w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('allStatuses')}</SelectItem>
              {STATUSES.map((s) => <SelectItem key={s} value={s}>{t(`companyStatus.${s}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <DataTable columns={columns} data={list.data?.items ?? []} total={list.data?.total} page={page} pageSize={20} onPageChange={setPage} loading={list.isPending}
          onRowClick={(c) => router.push(`/companies/${c.id}`)} empty={<EmptyState icon={Building2} title={t('noCompanies')} description={t('noCompaniesHint')} />} />
      </Card>
    </>
  );
}
