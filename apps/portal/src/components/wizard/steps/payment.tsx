'use client';
import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { PayPanel } from '@/components/billing/pay-panel';
import { QuoteTable } from '@/components/common/quote-table';
import { Notice } from '@/components/common/states';
import { InvoiceStatus } from '@/components/common/status';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { api, fileUrl } from '@/lib/api';
import type { Application } from '@/lib/types';
import { useWizard } from '../context';

/** Step 9: the fees of the issued invoice and how to pay them. */
export function PaymentStep({ onDone }: { onDone: (a: Application) => void }) {
  const t = useTranslations('wizard.payment');
  const w = useWizard();
  const router = useRouter();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const a = w.app;
  const inv = a.invoice;

  const reopen = useMutation({
    mutationFn: () => api<Application>(`/portal/applications/${a.id}/reopen`, { method: 'POST' }),
    onSuccess: (r) => { onDone(r); w.go('review'); },
    onError: (e) => toast.error(e.message),
  });
  const cancel = useMutation({
    mutationFn: () => api(`/portal/applications/${a.id}`, { method: 'DELETE' }),
    onSuccess: () => { toast.success(t('cancelled')); router.push('/apply'); },
    onError: (e) => toast.error(e.message),
  });

  if (a.status === 'DRAFT' || !inv) {
    return <Notice title={t('notYet')} action={<Button size="sm" onClick={() => w.go('review')}>{t('toReview')}</Button>}>{t('notYetBody')}</Notice>;
  }

  const quote = { lines: inv.lines ?? a.quote.lines, subtotal: inv.subtotal, discount: inv.discount, vatRate: Number(inv.vatRate ?? a.quote.vatRate), vatAmount: inv.vatAmount, total: inv.total, promoCode: inv.promoCode ?? null };
  const lastTransfer = inv.payments?.find((p) => p.method === 'BANK_TRANSFER');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{t('invoice')}</p>
          <p className="text-lg font-semibold">{inv.number}</p>
        </div>
        <div className="flex items-center gap-2">
          <InvoiceStatus status={inv.status} />
          {inv.invoiceFileId ? <a href={fileUrl(inv.invoiceFileId)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline', size: 'sm' })}><Download />{t('downloadInvoice')}</a> : null}
          {inv.receiptFileId ? <a href={fileUrl(inv.receiptFileId)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline', size: 'sm' })}><Download />{t('downloadReceipt')}</a> : null}
        </div>
      </div>
      <div>
        <h3 className="mb-3 text-base font-semibold">{t('summaryTitle')}</h3>
        <QuoteTable quote={quote} />
      </div>

      {inv.status === 'UNPAID' && a.can.pay ? (
        <>
          {lastTransfer?.status === 'REJECTED' ? <Notice title={t('transferRejected')}>{lastTransfer.reviewNote}</Notice> : null}
          <h3 className="text-base font-semibold">{t('methodTitle')}</h3>
          <PayPanel invoice={inv} onSubmitted={() => void w.refresh()} />
          {a.status === 'AWAITING_PAYMENT' ? (
            <div className="flex flex-wrap gap-2 border-t pt-5">
              <Button variant="outline" disabled={reopen.isPending} onClick={() => reopen.mutate()}>{t('change')}</Button>
              <Button variant="ghost" onClick={() => setConfirmCancel(true)}>{t('cancel')}</Button>
            </div>
          ) : null}
        </>
      ) : inv.status === 'PENDING_REVIEW' ? (
        <Notice title={t('checking')}>{t('checkingBody')}</Notice>
      ) : inv.status === 'PAID' ? (
        <Notice title={t('paid')} action={a.request ? <Link href={`/requests/${a.request.id}`} className={buttonVariants({ size: 'sm' })}>{t('track')}</Link> : null}>{t('paidBody')}</Notice>
      ) : null}

      <ConfirmDialog
        open={confirmCancel} onOpenChange={setConfirmCancel}
        title={t('cancelTitle')} description={t('cancelBody')}
        confirmLabel={t('cancelConfirm')} cancelLabel={t('keep')}
        busy={cancel.isPending} onConfirm={() => cancel.mutate()}
      />
    </div>
  );
}
