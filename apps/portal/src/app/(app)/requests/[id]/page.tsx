'use client';
import { useQuery } from '@tanstack/react-query';
import { Check, Download, FileText, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { use } from 'react';
import { PayPanel } from '@/components/billing/pay-panel';
import { PageHeader } from '@/components/common/page-header';
import { CancelRequest } from '@/components/requests/cancel-request';
import { ErrorBlock, LoadingBlock, Notice } from '@/components/common/states';
import { InvoiceStatus, RequestStatus } from '@/components/common/status';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api, fileUrl } from '@/lib/api';
import { localName, useFormat } from '@/lib/format';
import type { RequestDetail } from '@/lib/types';
import { cn } from '@/lib/utils';

export default function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('request');
  const locale = useLocale();
  const { date, dateTime, money } = useFormat();
  const q = useQuery({ queryKey: ['request', id], queryFn: () => api<RequestDetail>(`/portal/requests/${id}`) });

  if (q.isPending) return <LoadingBlock rows={6} />;
  if (q.isError) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data;
  const closed = ['COMPLETED', 'REJECTED', 'CANCELLED'].includes(r.status);
  const currentIdx = r.progress.current ? r.progress.labels.indexOf(r.progress.current) : closed && r.status === 'COMPLETED' ? r.progress.labels.length : -1;
  const payInvoice = r.can.payInvoiceId ? r.invoices.find((i) => i.id === r.can.payInvoiceId) : null;

  return (
    <>
      <PageHeader
        back={{ href: '/requests', label: t('back') }}
        title={`${localName(locale, r.service)}${r.company ? ` · ${r.company.name}` : ''}`}
        description={`${r.number}${r.submittedAt ? ` · ${t('submittedOn', { date: date(r.submittedAt) })}` : ''}`}
        actions={<RequestStatus status={r.status} label={r.statusLabel} />}
      />

      <div className="space-y-6">
        {r.cancelRequestedAt && !closed ? (
          <Notice title={t('cancel.pendingTitle')}>
            {r.cancelReason ? <p className="whitespace-pre-line text-foreground">“{r.cancelReason}”</p> : null}
            <p className="mt-1">{t('cancel.pendingBody', { date: dateTime(r.cancelRequestedAt) })}</p>
          </Notice>
        ) : null}
        {r.status === 'NEED_MORE_INFO' ? (
          <Notice
            title={payInvoice ? t('payAgain') : t('actionNeeded')}
            action={r.can.amend && r.applicationId ? <Link href={`/apply/${r.applicationId}?step=review`} className={buttonVariants({ size: 'sm' })}>{t('amend')}</Link> : null}
          >
            {r.returnedComment ? <p className="whitespace-pre-line text-foreground">“{r.returnedComment}”</p> : null}
            <p className="mt-1">{payInvoice ? t('payAgainBody') : t('actionNeededBody')}</p>
          </Notice>
        ) : null}

        {r.progress.labels.length && r.status !== 'REJECTED' && r.status !== 'CANCELLED' ? (
          <Card>
            <CardContent>
              <ol className="flex flex-col gap-3 sm:flex-row sm:gap-0">
                {r.progress.labels.map((l, i) => {
                  const done = i < currentIdx || r.status === 'COMPLETED';
                  const now = i === currentIdx && r.status !== 'COMPLETED';
                  return (
                    <li key={l} className="flex flex-1 items-center gap-2 sm:flex-col sm:items-start">
                      <div className="flex w-full items-center">
                        <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold', done && 'border-foreground bg-foreground text-background', now && 'border-2 border-foreground')}>
                          {done ? <Check className="size-3.5" /> : i + 1}
                        </span>
                        {i < r.progress.labels.length - 1 ? <span className={cn('mx-2 hidden h-px flex-1 sm:block', done ? 'bg-foreground' : 'bg-border')} /> : null}
                      </div>
                      <span className={cn('text-sm', now ? 'font-semibold' : done ? '' : 'text-muted-foreground')}>{l}</span>
                    </li>
                  );
                })}
              </ol>
            </CardContent>
          </Card>
        ) : null}

        {payInvoice && r.can.pay ? (
          <Card>
            <CardHeader><CardTitle>{t('payTitle', { number: payInvoice.number, amount: money(payInvoice.total) })}</CardTitle></CardHeader>
            <CardContent><PayPanel invoice={payInvoice} onSubmitted={() => void q.refetch()} /></CardContent>
          </Card>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="space-y-6">
            {r.documents.length ? (
              <Card>
                <CardHeader><CardTitle>{t('documents')}</CardTitle></CardHeader>
                <ul className="divide-y">
                  {r.documents.map((d) => (
                    <li key={d.id} className="flex items-center gap-3 px-5 py-3">
                      <FileText className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{d.name}</span>
                        {d.verifyCode ? <span className="flex items-center gap-1 text-xs text-muted-foreground"><ShieldCheck className="size-3" />{t('verifyCode', { code: d.verifyCode })}</span> : null}
                      </span>
                      <a href={fileUrl(d.fileId)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline', size: 'sm' })}><Download />{t('download')}</a>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : r.status === 'COMPLETED' ? null : (
              <p className="rounded-xl border border-dashed px-5 py-4 text-sm text-muted-foreground">{t('documentsLater')}</p>
            )}

            <Card>
              <CardHeader><CardTitle>{t('history')}</CardTitle></CardHeader>
              <ol className="px-5 py-4">
                {r.events.map((e, i) => (
                  <li key={e.id} className="relative flex gap-3 pb-4 last:pb-0">
                    {i < r.events.length - 1 ? <span className="absolute start-[5px] top-4 bottom-0 w-px bg-border" /> : null}
                    <span className={cn('mt-1.5 size-[11px] shrink-0 rounded-full border-2 border-foreground', i === 0 && 'bg-foreground')} />
                    <span>
                      <span className="block text-sm">{e.summary}</span>
                      <span className="block text-xs text-muted-foreground">{dateTime(e.at)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
          </div>

          <div className="space-y-6">
            {r.company ? (
              <Card>
                <CardHeader><CardTitle>{t('company')}</CardTitle></CardHeader>
                <CardContent className="space-y-1 text-sm">
                  <p className="font-medium">{r.company.name}</p>
                  {r.company.licenceNumber ? <p className="text-muted-foreground">{t('licence', { number: r.company.licenceNumber })}</p> : null}
                  <Link href={`/companies/${r.company.id}`} className="inline-block pt-1 underline underline-offset-4">{t('openCompany')}</Link>
                </CardContent>
              </Card>
            ) : null}
            {r.invoices.length ? (
              <Card>
                <CardHeader><CardTitle>{t('payments')}</CardTitle></CardHeader>
                <ul className="divide-y">
                  {r.invoices.map((i) => (
                    <li key={i.id} className="space-y-2 px-5 py-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{i.number}</span>
                        <InvoiceStatus status={i.status} />
                      </div>
                      <p className="tabular-nums">{money(i.total)}</p>
                      <div className="flex flex-wrap gap-3 text-xs">
                        {i.invoiceFileId ? <a href={fileUrl(i.invoiceFileId)} target="_blank" rel="noreferrer" className="underline underline-offset-4">{t('invoicePdf')}</a> : null}
                        {i.receiptFileId ? <a href={fileUrl(i.receiptFileId)} target="_blank" rel="noreferrer" className="underline underline-offset-4">{t('receiptPdf')}</a> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
            {r.applicationId ? (
              <Link href={`/apply/${r.applicationId}?step=review`} className={buttonVariants({ variant: 'outline', className: 'w-full' })}>{t('viewApplication')}</Link>
            ) : null}
            {r.can.cancel ? <CancelRequest request={r} /> : null}
          </div>
        </div>
      </div>
    </>
  );
}
