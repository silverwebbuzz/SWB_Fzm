'use client';
import { useQuery } from '@tanstack/react-query';
import { Receipt } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { ErrorBlock, LoadingBlock } from '@/components/common/states';
import { InvoiceStatus } from '@/components/common/status';
import { buttonVariants } from '@/components/ui/button';
import { api, fileUrl } from '@/lib/api';
import { useFormat } from '@/lib/format';
import type { Invoice } from '@/lib/types';

export default function InvoicesPage() {
  const t = useTranslations('invoices');
  const { date, money } = useFormat();
  const q = useQuery({ queryKey: ['invoices'], queryFn: () => api<Invoice[]>('/portal/invoices') });
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      {q.isPending ? <LoadingBlock /> : q.isError ? <ErrorBlock error={q.error} onRetry={() => q.refetch()} /> : q.data.length ? (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 text-start font-medium">{t('number')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('for')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('issued')}</th>
                <th className="px-4 py-2.5 text-end font-medium">{t('total')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('status')}</th>
                <th className="px-4 py-2.5"><span className="sr-only">{t('files')}</span></th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((i) => (
                <tr key={i.id} className="border-t">
                  <td className="px-4 py-3 font-medium">{i.number}</td>
                  <td className="px-4 py-3">{t(`purpose.${i.purpose}`)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{date(i.issuedAt)}</td>
                  <td className="px-4 py-3 text-end tabular-nums">{money(i.total)}</td>
                  <td className="px-4 py-3"><InvoiceStatus status={i.status} /></td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      {i.status === 'UNPAID' && (i.applicationId || i.requestId) ? (
                        <Link href={i.requestId ? `/requests/${i.requestId}` : `/apply/${i.applicationId}?step=payment`} className={buttonVariants({ size: 'sm' })}>{t('pay')}</Link>
                      ) : null}
                      {i.invoiceFileId ? <a href={fileUrl(i.invoiceFileId)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline', size: 'sm' })}>{t('invoicePdf')}</a> : null}
                      {i.receiptFileId ? <a href={fileUrl(i.receiptFileId)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline', size: 'sm' })}>{t('receiptPdf')}</a> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="rounded-xl border"><EmptyState icon={Receipt} title={t('empty')} /></div>}
    </>
  );
}
