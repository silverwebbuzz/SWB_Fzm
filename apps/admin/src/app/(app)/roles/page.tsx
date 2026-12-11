'use client';
import type { ColumnDef } from '@tanstack/react-table';
import { ShieldCheck, ShieldPlus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { DataTable } from '@/components/common/data-table';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { useRoles } from '@/components/common/role-picker';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { Role } from '@/lib/types';

export default function RolesPage() {
  const t = useTranslations('roles');
  const router = useRouter();
  const can = useCan();
  const roles = useRoles();

  const columns = useMemo<ColumnDef<Role, unknown>[]>(
    () => [
      {
        id: 'name', header: t('col.role'),
        cell: ({ row: { original: r } }) => (
          <div>
            <p className="flex items-center gap-2 font-medium">{r.name}{r.isSystem ? <Badge variant="outline">{t('system')}</Badge> : null}</p>
            <p className="font-mono text-xs text-muted-foreground">{r.code}</p>
          </div>
        ),
      },
      { id: 'group', header: t('col.group'), cell: ({ row: { original: r } }) => r.group },
      { id: 'parent', header: t('col.parent'), cell: ({ row: { original: r } }) => <span className="text-muted-foreground">{r.parent?.name ?? '—'}</span> },
      { id: 'permissions', header: t('col.permissions'), cell: ({ row: { original: r } }) => <span className="tabular-nums">{r.permissions.length}</span> },
      { id: 'users', header: t('col.users'), cell: ({ row: { original: r } }) => <span className="tabular-nums">{r.userCount}</span> },
    ],
    [t],
  );

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={can('roles.manage') ? <Button asChild><Link href="/roles/new"><ShieldPlus />{t('new')}</Link></Button> : null}
      />
      <Card>
        <DataTable
          columns={columns}
          data={roles.data ?? []}
          loading={roles.isPending}
          onRowClick={(r) => router.push(`/roles/${r.id}`)}
          empty={<EmptyState icon={ShieldCheck} title={t('emptyTitle')} />}
        />
      </Card>
    </>
  );
}
