'use client';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/common/page-header';
import { RequestStatusBadge } from '@/components/work/badges';
import { CompanySummary } from '@/components/work/company-panel';
import { InvoiceStatusBadge } from '@/components/work/registry-badges';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/controls';
import { api, ApiError } from '@/lib/api';
import { useDates } from '@/lib/format';
import { useMoney } from '@/lib/money';
import type { CompanyDetail } from '@/lib/types';

export default function CompanyPage() {
  const t = useTranslations('registry');
  const { id } = useParams<{ id: string }>();
  const { date, dateTime } = useDates();
  const money = useMoney();
  const q = useQuery({ queryKey: ['company', id], queryFn: () => api<CompanyDetail>(`/companies/${id}`) });
  if (q.isError) return <p className="text-sm text-destructive">{q.error instanceof ApiError ? q.error.message : t('error')}</p>;
  if (!q.data) return <div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-64 w-full" /></div>;
  const c = q.data;
  return (
    <>
      <PageHeader back={{ href: '/companies', label: t('companiesTitle') }} title={c.name} description={c.licenceNumber ?? t(`companyStatus.${c.status}`)} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>{t('profile')}</CardTitle></CardHeader>
          <CardContent><CompanySummary c={c} /></CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>{t('requests')}</CardTitle></CardHeader>
            <ul className="divide-y">
              {c.requests.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                  <Link href={`/requests/${r.id}`} className="underline-offset-4 hover:underline"><span className="font-mono">{r.number}</span><span className="block text-xs text-muted-foreground">{r.service.name}{r.submittedAt ? ` · ${date(r.submittedAt)}` : ''}</span></Link>
                  <RequestStatusBadge status={r.status} />
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader><CardTitle>{t('documents')}</CardTitle></CardHeader>
            {c.documents.length ? (
              <ul className="divide-y">
                {c.documents.map((d) => (
                  <li key={d.id} className="px-5 py-2.5 text-sm">
                    <a href={`/api/files/${d.fileId}/content`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-medium underline-offset-4 hover:underline"><FileText className="size-4" />{d.name}</a>
                    <p className="text-xs text-muted-foreground">{d.requestNumber} · {dateTime(d.createdAt)}{d.verifyCode ? ` · ${d.verifyCode}` : ''}</p>
                    {d.revokedAt ? <Badge variant="muted">{t('revoked')}</Badge> : null}
                  </li>
                ))}
              </ul>
            ) : <CardContent><p className="text-sm text-muted-foreground">{t('noDocuments')}</p></CardContent>}
          </Card>
          <Card>
            <CardHeader><CardTitle>{t('invoicesTitle')}</CardTitle></CardHeader>
            <ul className="divide-y">
              {c.invoices.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                  <span><span className="font-mono">{i.number}</span><span className="block text-xs text-muted-foreground">{money(i.total)} · {date(i.issuedAt)}</span></span>
                  <InvoiceStatusBadge status={i.status} />
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader><CardTitle>{t('portalUsers')}</CardTitle></CardHeader>
            <ul className="divide-y">
              {c.users.map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                  <span>{u.customer ? `${u.customer.firstName} ${u.customer.lastName}` : u.invitedEmail}<span className="block text-xs text-muted-foreground">{u.customer?.email ?? t('invited')}</span></span>
                  <Badge variant="outline">{t(`companyRole.${u.role}`)}</Badge>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
