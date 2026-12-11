'use client';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/common/page-header';
import { RoleForm } from '@/components/common/role-form';

export default function NewRolePage() {
  const t = useTranslations('roles');
  return (
    <>
      <PageHeader title={t('new')} description={t('newSubtitle')} back={{ href: '/roles', label: t('title') }} />
      <RoleForm />
    </>
  );
}
