'use client';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/common/page-header';
import { RoleForm } from '@/components/common/role-form';
import { Skeleton } from '@/components/ui/controls';
import { api } from '@/lib/api';
import type { Role } from '@/lib/types';

export default function RoleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations('roles');
  const role = useQuery({ queryKey: ['role', id], queryFn: () => api<Role>(`/roles/${id}`) });
  if (role.isPending) return <div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-96 w-full" /></div>;
  if (!role.data) return <p className="text-sm text-muted-foreground">{t('notFound')}</p>;
  return (
    <>
      <PageHeader title={role.data.name} description={role.data.description ?? undefined} back={{ href: '/roles', label: t('title') }} />
      <RoleForm key={role.dataUpdatedAt} role={role.data} />
    </>
  );
}
