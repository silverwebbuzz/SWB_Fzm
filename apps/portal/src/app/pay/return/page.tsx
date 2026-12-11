'use client';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense } from 'react';
import { ErrorBlock } from '@/components/common/states';
import { PublicFrame } from '@/components/shell/public-frame';
import { buttonVariants } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useFormat } from '@/lib/format';

interface PaymentView { id: string; status: string; method: string; amount: number; invoice: { id: string; number: string; status: string; applicationId: string | null; requestId: string | null } }

function PaymentResult() {
  const t = useTranslations('payReturn');
  const id = useSearchParams().get('payment') ?? '';
  const { money } = useFormat();
  const q = useQuery({
    queryKey: ['payment', id],
    queryFn: () => api<PaymentView>(`/portal/payments/${encodeURIComponent(id)}`),
    enabled: /^[0-9a-f-]{36}$/i.test(id),
    // The gateway may report back a moment after the customer returns.
    refetchInterval: (query) => (query.state.data?.status === 'PENDING' ? 2000 : false),
  });
  if (!id) return <ErrorBlock error={new Error(t('missing'))} />;
  if (q.isPending) return <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin" /></div>;
  if (q.isError) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const p = q.data;
  const ok = p.status === 'SUCCEEDED';
  const pending = p.status === 'PENDING';
  const next = p.invoice.requestId ? `/requests/${p.invoice.requestId}` : p.invoice.applicationId ? `/apply/${p.invoice.applicationId}?step=payment` : '/invoices';
  return (
    <div className="space-y-6 text-center">
      {ok ? <CheckCircle2 className="mx-auto size-12" /> : pending ? <Loader2 className="mx-auto size-12 animate-spin" /> : <XCircle className="mx-auto size-12" />}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{ok ? t('success') : pending ? t('pending') : t('failed')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{ok ? t('successBody', { amount: money(p.amount), number: p.invoice.number }) : pending ? t('pendingBody') : t('failedBody')}</p>
      </div>
      {!pending ? (
        <div className="flex justify-center gap-2">
          <Link href={next} className={buttonVariants()}>{ok && p.invoice.requestId ? t('track') : ok ? t('continue') : t('tryAgain')}</Link>
          <Link href="/dashboard" className={buttonVariants({ variant: 'outline' })}>{t('dashboard')}</Link>
        </div>
      ) : null}
    </div>
  );
}

export default function PayReturnPage() {
  return <PublicFrame><Suspense fallback={null}><PaymentResult /></Suspense></PublicFrame>;
}
