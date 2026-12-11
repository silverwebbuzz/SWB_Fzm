'use client';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';

type Variant = 'default' | 'outline' | 'dashed' | 'muted';

/** Black-and-white status: filled = needs you / done, outline = in progress, muted = closed. */
const REQUEST: Record<string, Variant> = { NEED_MORE_INFO: 'default', IN_PROGRESS: 'outline', SUBMITTED: 'outline', COMPLETED: 'default', REJECTED: 'muted', CANCELLED: 'muted', DRAFT: 'dashed' };
const INVOICE: Record<string, Variant> = { UNPAID: 'default', PENDING_REVIEW: 'outline', PAID: 'muted', CANCELLED: 'muted' };
const COMPANY: Record<string, Variant> = { ACTIVE: 'default', IN_FORMATION: 'outline', REJECTED: 'muted', SUSPENDED: 'dashed', EXPIRED: 'dashed', CANCELLED: 'muted' };
const APPLICATION: Record<string, Variant> = { DRAFT: 'dashed', AWAITING_PAYMENT: 'default', SUBMITTED: 'outline', CANCELLED: 'muted' };

export function RequestStatus({ status, label }: { status: string; label?: string }) {
  const t = useTranslations('status.request');
  return <Badge variant={REQUEST[status] ?? 'outline'}>{label ?? t(status)}</Badge>;
}
export function InvoiceStatus({ status }: { status: string }) {
  const t = useTranslations('status.invoice');
  return <Badge variant={INVOICE[status] ?? 'outline'}>{t(status)}</Badge>;
}
export function CompanyStatus({ status }: { status: string }) {
  const t = useTranslations('status.company');
  return <Badge variant={COMPANY[status] ?? 'outline'}>{t(status)}</Badge>;
}
export function ApplicationStatus({ status }: { status: string }) {
  const t = useTranslations('status.application');
  return <Badge variant={APPLICATION[status] ?? 'outline'}>{t(status)}</Badge>;
}
