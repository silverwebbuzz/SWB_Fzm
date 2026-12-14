'use client';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Pencil } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { QuoteTable } from '@/components/common/quote-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, ApiError, qs } from '@/lib/api';
import { localName, useFormat } from '@/lib/format';
import type { Activity, Application, Page, StepKey } from '@/lib/types';
import { useWizard } from '../context';
import { StepErrors, StepFooter } from '../step-footer';
import { personName } from './person-fields';

/** One answered step, numbered as in the step list, with a link back to change it. */
function Part({ n, step, children }: { n: number; step: StepKey; children: React.ReactNode }) {
  const t = useTranslations('wizard.review');
  const tw = useTranslations('wizard');
  const w = useWizard();
  return (
    <section className="grid gap-x-5 border-b px-5 py-4 last:border-0 sm:grid-cols-[32px_1fr]">
      <span className="font-mono text-sm font-semibold tabular-nums">{String(n).padStart(2, '0')}</span>
      <div className="min-w-0">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{tw(`steps.${step}.title`)}</h3>
          {!w.readOnly ? <Button type="button" variant="ghost" size="sm" onClick={() => w.go(step)}><Pencil />{t('edit')}</Button> : null}
        </div>
        <div className="text-sm">{children}</div>
      </div>
    </section>
  );
}

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="grid gap-x-3 py-0.5 sm:grid-cols-[200px_1fr]"><span className="text-muted-foreground">{k}</span><span className="min-w-0 break-words">{v || '—'}</span></div>
);

/** Step 8: every answer on one page, the fees, a promo code, then checkout (or resubmit when the back office asked for changes). */
export function ReviewStep({ onStepErrors, onDone }: { onStepErrors: (e: Record<string, Record<string, string>>) => void; onDone: (a: Application) => void }) {
  const t = useTranslations('wizard.review');
  const tw = useTranslations('wizard');
  const tr = useTranslations('roles');
  const w = useWizard();
  const router = useRouter();
  const locale = useLocale();
  const { aed } = useFormat();
  const d = w.app.data;
  const [promo, setPromo] = useState(d.review?.promoCode ?? '');
  const [busy, setBusy] = useState(false);
  const ids = d.activities?.activityIds ?? [];
  const acts = useQuery({
    queryKey: ['activities', 'ids', ids.join(',')],
    queryFn: () => api<Page<Activity>>(`/portal/lookups/activities${qs({ ids: ids.join(','), pageSize: 50 })}`),
    enabled: ids.length > 0,
  });
  const pkg = w.catalog.packages.find((p) => p.id === d.package?.packageId);
  const lf = w.catalog.legalForms.find((l) => l.id === d.package?.legalFormId);
  const country = (id?: string) => localName(locale, w.countries.find((c) => c.id === id));
  const people = d.people ?? [];
  const c = d.company;
  const yesNo = (v: boolean | undefined) => (v === undefined ? null : v ? tw('yes') : tw('no'));

  async function finish() {
    setBusy(true);
    try {
      const saved = await w.save({ promoCode: promo.trim() || undefined });
      if (!saved) return;
      if (w.app.can.amend) {
        const r = await api<Application>(`/portal/applications/${w.app.id}/resubmit`, { method: 'POST' });
        onDone(r);
        toast.success(t('resubmitted'));
        router.push(`/requests/${r.request?.id ?? ''}`);
      } else {
        const r = await api<Application>(`/portal/applications/${w.app.id}/checkout`, { method: 'POST' });
        onDone(r);
        w.go('payment');
      }
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.stepErrors).length) {
        toast.error(e.message);
        onStepErrors(e.stepErrors);
      } else toast.error(e instanceof Error ? e.message : tw('saveFailed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <StepErrors />
      <div className="rounded-xl border">
        <Part n={1} step="package">
          <Row k={t('formationType')} v={d.package ? tw(`package.types.${d.package.formationType}.title`) : null} />
          <Row k={t('legalForm')} v={lf ? localName(locale, lf) : null} />
          <Row k={t('package')} v={pkg ? `${localName(locale, pkg)} · ${aed(pkg.price)}` : null} />
          <Row k={t('visas')} v={d.package ? String(d.package.visasRequested) : null} />
          <Row k={t('card')} v={yesNo(d.package?.establishmentCard)} />
          <Row k={t('addons')} v={d.package?.addonCodes.length ? d.package.addonCodes.map((code) => w.catalog.addons.find((a) => a.code === code)?.name ?? code).join(', ') : t('none')} />
        </Part>
        <Part n={2} step="activities">
          <ul className="mb-2 space-y-0.5">
            {acts.data?.items.map((a) => (
              <li key={a.id}>{localName(locale, a)} <span className="text-muted-foreground">({a.code}){a.id === d.activities?.primaryActivityId ? ` · ${t('primary')}` : ''}</span></li>
            ))}
          </ul>
          {d.activities ? (
            <>
              <Row k={t('description')} v={<span className="whitespace-pre-line">{d.activities.description}</span>} />
              <Row k={t('turnover')} v={tw(`business.turnovers.${d.activities.turnover}`)} />
              <Row k={t('funds')} v={tw(`business.fundsList.${d.activities.sourceOfFunds}`)} />
              <Row k={t('countries')} v={d.activities.countryIds.map(country).join(', ')} />
              {d.activities.website ? <Row k={t('website')} v={d.activities.website} /> : null}
            </>
          ) : null}
        </Part>
        <Part n={3} step="company">
          {c?.useReservedName ? (
            <Row k={t('reservedName')} v={c.reservedName} />
          ) : c ? (
            <>
              <Row k={t('language')} v={c.language ? tw(`company.language.${c.language}`) : null} />
              <Row k={t('names')} v={<ol className="list-decimal ps-4">{c.names.map((name, i) => <li key={i} dir={c.language === 'AR' ? 'rtl' : undefined}>{name}</li>)}</ol>} />
              <Row k={t('translation')} v={c.translation ? tw(`company.translation.${c.translation}.title`) : null} />
              {c.translatedName ? <Row k={t('translatedName')} v={c.translatedName} /> : null}
            </>
          ) : null}
          {c ? (
            <>
              <Row k={t('capital')} v={`${aed(c.shareCapital)} · ${t('shares', { count: c.shareCount })}`} />
              <Row k={t('officeType')} v={tw(`office.types.${c.officeType}.title`)} />
              <Row k={t('contact')} v={`${c.email} · ${c.phone}`} />
            </>
          ) : null}
        </Part>
        <Part n={4} step="shareholders">
          <ul className="space-y-1">
            {people.filter((p) => p.roles.includes('SHAREHOLDER')).map((p) => (
              <li key={p.key}><span className="font-medium">{personName(p)}</span><span className="text-muted-foreground"> · {p.sharePercent}%{p.countryId ? ` · ${country(p.countryId)}` : ''}</span></li>
            ))}
          </ul>
        </Part>
        <Part n={5} step="managers">
          <ul className="space-y-1">
            {people.filter((p) => p.roles.some((r) => r !== 'SHAREHOLDER')).map((p) => (
              <li key={p.key}><span className="font-medium">{personName(p)}</span><span className="text-muted-foreground"> · {p.roles.filter((r) => r !== 'SHAREHOLDER').map((r) => tr(r)).join(', ')}</span></li>
            ))}
          </ul>
        </Part>
        <Part n={6} step="remarks">
          {d.remarks?.hasRemarks ? <p className="whitespace-pre-line">{d.remarks.text}</p> : <p className="text-muted-foreground">{t('noRemarks')}</p>}
        </Part>
        <Part n={7} step="terms">
          {d.terms?.accepted ? t('termsAccepted') : <span className="font-semibold text-destructive">{t('termsNotAccepted')}</span>}
        </Part>
      </div>

      <h3 className="mt-8 mb-3 text-sm font-semibold">{t('fees')}</h3>
      <QuoteTable quote={w.app.quote} />
      {w.app.quote.promoError ? <p className="mt-2 text-xs font-semibold text-destructive">{w.app.quote.promoError}</p> : null}

      {!w.readOnly ? (
        <Field label={t('promo')} htmlFor="promo" error={w.errors.promoCode} hint={t('promoHint')} className="mt-6 max-w-xs">
          <Input id="promo" value={promo} maxLength={40} aria-invalid={!!w.errors.promoCode} onChange={(e) => setPromo(e.target.value.toUpperCase())} />
        </Field>
      ) : null}

      {w.readOnly ? <StepFooter /> : (
        <div className="mt-8 flex flex-col-reverse gap-2 border-t pt-5 sm:flex-row sm:items-center">
          <Button type="button" variant="ghost" onClick={w.back} disabled={busy}>{tw('back')}</Button>
          <Button type="button" className="sm:ms-auto" size="lg" disabled={busy} onClick={() => void finish()}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            {w.app.can.amend ? t('resubmit') : t('checkout')}
          </Button>
        </div>
      )}
    </div>
  );
}
