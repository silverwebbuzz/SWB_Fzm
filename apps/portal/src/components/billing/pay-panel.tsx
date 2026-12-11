'use client';
import { useQuery } from '@tanstack/react-query';
import { CreditCard, Landmark, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { FileInput } from '@/components/common/file-input';
import { FormAlert } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import { useFormat } from '@/lib/format';
import type { Help } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Pay one invoice: by card on the payment page, or by bank transfer with a proof of payment. */
export function PayPanel({ invoice, onSubmitted }: { invoice: { id: string; number: string; total: number }; onSubmitted: () => void }) {
  const t = useTranslations('pay');
  const { money } = useFormat();
  const [method, setMethod] = useState<'CARD' | 'BANK_TRANSFER'>('CARD');
  const [proof, setProof] = useState<string | undefined>();
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const help = useQuery({ queryKey: ['help'], queryFn: () => api<Help>('/portal/help'), staleTime: 5 * 60_000 });
  const bank = help.data?.bank;

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ redirectUrl: string | null }>(`/portal/invoices/${invoice.id}/pay`, { method: 'POST', json: method === 'CARD' ? { method } : { method, proofFileId: proof, reference: reference.trim() || undefined } });
      if (r.redirectUrl) {
        window.location.href = r.redirectUrl;
        return;
      }
      toast.success(t('proofSent'));
      onSubmitted();
    } catch (e) {
      setError(e instanceof ApiError ? Object.values(e.fieldErrors)[0] ?? e.message : t('failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label={t('method')} className="grid gap-3 sm:grid-cols-2">
        {([['CARD', CreditCard], ['BANK_TRANSFER', Landmark]] as const).map(([m, Icon]) => (
          <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)}
            className={cn('flex items-start gap-3 rounded-xl border p-4 text-start', method === m ? 'border-2 border-foreground' : 'hover:border-foreground/60')}>
            <Icon className="mt-0.5 size-5 shrink-0" />
            <span>
              <span className="block font-medium">{t(`methods.${m}.title`)}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{t(`methods.${m}.body`)}</span>
            </span>
          </button>
        ))}
      </div>

      {method === 'BANK_TRANSFER' ? (
        <div className="space-y-4 rounded-xl border p-5">
          {bank?.iban ? (
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[160px_1fr]">
              <dt className="text-muted-foreground">{t('bank.name')}</dt><dd className="font-medium">{bank.name}</dd>
              <dt className="text-muted-foreground">{t('bank.accountName')}</dt><dd className="font-medium">{bank.accountName}</dd>
              <dt className="text-muted-foreground">{t('bank.iban')}</dt><dd className="font-mono font-medium">{bank.iban}</dd>
              {bank.swift ? <><dt className="text-muted-foreground">{t('bank.swift')}</dt><dd className="font-mono font-medium">{bank.swift}</dd></> : null}
              <dt className="text-muted-foreground">{t('bank.amount')}</dt><dd className="font-medium tabular-nums">{money(invoice.total)}</dd>
              <dt className="text-muted-foreground">{t('bank.reference')}</dt><dd className="font-mono font-medium">{invoice.number}</dd>
            </dl>
          ) : help.isPending ? <Loader2 className="size-4 animate-spin" /> : <p className="text-sm text-muted-foreground">{t('bank.missing')}</p>}
          <Field label={t('proof')} htmlFor="proof">
            <FileInput id="proof" value={proof} onChange={setProof} />
          </Field>
          <Field label={t('transferRef')} htmlFor="tref" hint={t('optional')}>
            <Input id="tref" value={reference} maxLength={80} onChange={(e) => setReference(e.target.value)} />
          </Field>
        </div>
      ) : null}

      <FormAlert>{error}</FormAlert>
      <Button size="lg" className="w-full sm:w-auto" disabled={busy || (method === 'BANK_TRANSFER' && !proof)} onClick={() => void pay()}>
        {busy ? <Loader2 className="animate-spin" /> : null}
        {method === 'CARD' ? t('payCard', { amount: money(invoice.total) }) : t('sendProof')}
      </Button>
    </div>
  );
}
