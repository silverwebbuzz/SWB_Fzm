'use client';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/lib/format';
import type { Quote } from '@/lib/types';

/** Fee lines and totals of a quote or invoice (amounts in fils). */
export function QuoteTable({ quote }: { quote: Pick<Quote, 'lines' | 'subtotal' | 'discount' | 'vatRate' | 'vatAmount' | 'total' | 'promoCode'> }) {
  const t = useTranslations('quote');
  const { money } = useFormat();
  return (
    <div className="overflow-hidden rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-2 text-start font-medium">{t('item')}</th>
            <th className="px-4 py-2 text-end font-medium">{t('qty')}</th>
            <th className="px-4 py-2 text-end font-medium">{t('amount')}</th>
          </tr>
        </thead>
        <tbody>
          {quote.lines.map((l) => (
            <tr key={l.code} className="border-t">
              <td className="px-4 py-2">{l.description}{!l.vatable ? <span className="ms-2 text-xs text-muted-foreground">{t('noVat')}</span> : null}</td>
              <td className="px-4 py-2 text-end tabular-nums">{l.quantity}</td>
              <td className="px-4 py-2 text-end tabular-nums">{money(l.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t text-sm">
          <tr><td className="px-4 pt-3" colSpan={2}>{t('subtotal')}</td><td className="px-4 pt-3 text-end tabular-nums">{money(quote.subtotal)}</td></tr>
          {quote.discount ? <tr><td className="px-4 pt-1" colSpan={2}>{t('discount', { code: quote.promoCode ?? '' })}</td><td className="px-4 pt-1 text-end tabular-nums">− {money(quote.discount)}</td></tr> : null}
          <tr><td className="px-4 pt-1" colSpan={2}>{t('vat', { rate: quote.vatRate })}</td><td className="px-4 pt-1 text-end tabular-nums">{money(quote.vatAmount)}</td></tr>
          <tr className="font-semibold"><td className="px-4 py-3" colSpan={2}>{t('total')}</td><td className="px-4 py-3 text-end text-base tabular-nums">{money(quote.total)}</td></tr>
        </tfoot>
      </table>
    </div>
  );
}
