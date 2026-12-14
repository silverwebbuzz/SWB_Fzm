'use client';
import { FileText } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useDates } from '@/lib/format';
import { useMoney } from '@/lib/money';
import type { InvoiceRow } from '@/lib/types';
import { fullName } from '@/lib/utils';
import { InvoiceStatusBadge } from './registry-badges';

/** One invoice with its lines and every payment attempt (card, transfer proof, review result). */
export function InvoiceDetail({ invoice: i, showRequest }: { invoice: InvoiceRow; showRequest?: boolean }) {
  const t = useTranslations('registry');
  const money = useMoney();
  const { dateTime } = useDates();
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono font-medium">{i.number}</span>
        <InvoiceStatusBadge status={i.status} />
      </div>
      {showRequest && i.request ? <p className="text-xs"><Link href={`/requests/${i.request.id}`} className="underline underline-offset-4">{i.request.number}</Link></p> : null}
      <table className="w-full text-xs">
        <tbody>
          {i.lines.map((l) => (
            <tr key={l.code} className="border-b last:border-0"><td className="py-1">{l.description}{l.quantity > 1 ? ` × ${l.quantity}` : ''}</td><td className="py-1 ps-3 text-end tabular-nums whitespace-nowrap align-top">{money(l.amount)}</td></tr>
          ))}
          {i.discount ? <tr><td className="py-1">{t('discount', { code: i.promoCode ?? '' })}</td><td className="py-1 ps-3 text-end tabular-nums whitespace-nowrap align-top">− {money(i.discount)}</td></tr> : null}
          <tr><td className="py-1">{t('vat', { rate: Number(i.vatRate) })}</td><td className="py-1 ps-3 text-end tabular-nums whitespace-nowrap align-top">{money(i.vatAmount)}</td></tr>
          <tr className="font-semibold"><td className="py-1">{t('total')}</td><td className="py-1 ps-3 text-end tabular-nums whitespace-nowrap align-top">{money(i.total)}</td></tr>
        </tbody>
      </table>
      <div className="flex flex-wrap gap-3 text-xs">
        {i.invoiceFileId ? <a href={`/api/files/${i.invoiceFileId}/content`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4"><FileText className="size-3.5" />{t('invoicePdf')}</a> : null}
        {i.receiptFileId ? <a href={`/api/files/${i.receiptFileId}/content`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4"><FileText className="size-3.5" />{t('receiptPdf')}</a> : null}
      </div>
      {i.payments.length ? (
        <div>
          <p className="mb-1 text-xs font-semibold">{t('payments')}</p>
          <ul className="space-y-2">
            {i.payments.map((p) => (
              <li key={p.id} className="rounded-md border px-3 py-2 text-xs">
                <div className="flex justify-between gap-2"><span className="font-medium">{t(`method.${p.method}`)} · {t(`paymentStatus.${p.status}`)}</span><span className="tabular-nums whitespace-nowrap">{money(p.amount)}</span></div>
                <p className="text-muted-foreground">{dateTime(p.createdAt)}{p.reference ? ` · ${t('ref', { ref: p.reference })}` : ''}{p.gatewayRef && p.method === 'CARD' ? ` · ${p.gateway}` : ''}</p>
                {p.proofFileId ? <a href={`/api/files/${p.proofFileId}/content`} target="_blank" rel="noreferrer" className="underline underline-offset-4">{t('proof')}</a> : null}
                {p.reviewedBy ? <p className="text-muted-foreground">{t('reviewedBy', { name: fullName(p.reviewedBy), when: p.reviewedAt ? dateTime(p.reviewedAt) : '' })}</p> : null}
                {p.reviewNote ? <p>“{p.reviewNote}”</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
