'use client';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import type { CompanyStatus, InvoiceStatus } from '@/lib/types';

export function CompanyStatusBadge({ status }: { status: CompanyStatus }) {
  const t = useTranslations('registry.companyStatus');
  const variant = ({ IN_FORMATION: 'dashed', ACTIVE: 'default', REJECTED: 'muted', SUSPENDED: 'outline', EXPIRED: 'outline', CANCELLED: 'muted' } as const)[status];
  return <Badge variant={variant}>{t(status)}</Badge>;
}

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const t = useTranslations('registry.invoiceStatus');
  const variant = ({ UNPAID: 'dashed', PENDING_REVIEW: 'default', PAID: 'outline', CANCELLED: 'muted' } as const)[status];
  return <Badge variant={variant}>{t(status)}</Badge>;
}
