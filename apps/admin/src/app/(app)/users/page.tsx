'use client';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Search, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense, useMemo, useState } from 'react';
import { DataTable } from '@/components/common/data-table';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { useRoles } from '@/components/common/role-picker';
import { AvailabilityLabel, StaffStatusBadge } from '@/components/common/status';
import { avatarUrl, useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Avatar } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, qs } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { Page, StaffUser } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';
import { fullName, initials } from '@/lib/utils';

function UsersList() {
  const t = useTranslations('users');
  const router = useRouter();
  const params = useSearchParams();
  const can = useCan();
  const { relative } = useDates();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(params.get('status') ?? 'all');
  const [roleId, setRoleId] = useState('all');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const roles = useRoles(can('roles.view'));

  const query = useQuery({
    queryKey: ['users', { q, status, roleId, page }],
    queryFn: () => api<Page<StaffUser>>(`/users${qs({ search: q, status: status === 'all' ? undefined : status, roleId: roleId === 'all' ? undefined : roleId, page, pageSize: 20 })}`),
    placeholderData: (prev) => prev,
  });

  const columns = useMemo<ColumnDef<StaffUser, unknown>[]>(
    () => [
      {
        id: 'name',
        header: t('col.name'),
        cell: ({ row: { original: u } }) => (
          <div className="flex items-center gap-3">
            <Avatar src={avatarUrl(u.avatarFileId)} fallback={initials(u.firstName, u.lastName)} />
            <div className="min-w-0">
              <p className="truncate font-medium">{fullName(u)}</p>
              <p className="truncate text-xs text-muted-foreground">{u.email}</p>
            </div>
          </div>
        ),
      },
      {
        id: 'roles',
        header: t('col.roles'),
        cell: ({ row: { original: u } }) => (
          <div className="flex flex-wrap gap-1">
            {u.roles.slice(0, 2).map((r) => <Badge key={r.id} variant="secondary">{r.name}</Badge>)}
            {u.roles.length > 2 ? <Badge variant="outline">+{u.roles.length - 2}</Badge> : null}
            {u.roles.length === 0 ? <span className="text-xs text-muted-foreground">{t('noRoles')}</span> : null}
          </div>
        ),
      },
      { id: 'status', header: t('col.status'), cell: ({ row: { original: u } }) => <StaffStatusBadge status={u.status} /> },
      { id: 'availability', header: t('col.availability'), cell: ({ row: { original: u } }) => (u.status === 'INACTIVE' ? <span className="text-muted-foreground">—</span> : <AvailabilityLabel availability={u.availability} onLeave={u.onLeaveToday} />) },
      { id: 'lastLogin', header: t('col.lastLogin'), cell: ({ row: { original: u } }) => <span className="text-muted-foreground">{u.lastLoginAt ? relative(u.lastLoginAt) : t('never')}</span> },
    ],
    [t, relative],
  );

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={can('users.create') ? <Button asChild><Link href="/users/new"><UserPlus />{t('invite')}</Link></Button> : null}
      />
      <Card>
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('searchPlaceholder')} className="ps-9" />
          </div>
          <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
            <SelectTrigger className="sm:w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('allStatuses')}</SelectItem>
              <SelectItem value="ACTIVE">{t('statusFilter.ACTIVE')}</SelectItem>
              <SelectItem value="INVITED">{t('statusFilter.INVITED')}</SelectItem>
              <SelectItem value="INACTIVE">{t('statusFilter.INACTIVE')}</SelectItem>
            </SelectContent>
          </Select>
          {roles.data ? (
            <Select value={roleId} onValueChange={(v) => { setRoleId(v); setPage(1); }}>
              <SelectTrigger className="sm:w-52"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('allRoles')}</SelectItem>
                {roles.data.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
              </SelectContent>
            </Select>
          ) : null}
        </div>
        <DataTable
          columns={columns}
          data={query.data?.items ?? []}
          total={query.data?.total}
          page={page}
          pageSize={20}
          onPageChange={setPage}
          loading={query.isPending}
          onRowClick={(u) => router.push(`/users/${u.id}`)}
          empty={<EmptyState icon={Users} title={t('emptyTitle')} description={t('emptyBody')} />}
        />
      </Card>
    </>
  );
}

export default function UsersPage() {
  return <Suspense><UsersList /></Suspense>;
}
