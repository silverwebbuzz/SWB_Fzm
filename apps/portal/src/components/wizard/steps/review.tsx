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
import { Checkbox } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { api, ApiError, qs } from '@/lib/api';
import { localName, useFormat } from '@/lib/format';
import type { Activity, Application, Page, StepKey } from '@/lib/types';
import { useWizard } from '../context';
import { StepErrors, StepFooter } from '../step-footer';
import { personName } from './people';

function Section({ title, step, children }: { title: string; step: StepKey; children: React.ReactNode }) {
  const t = useTranslations('wizard.review');
  const w = useWizard();
  return (
    <div className="border-b px-5 py-4 last:border-0">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {!w.readOnly ? <Button type="button" variant="ghost" size="sm" onClick={() => w.go(step)}><Pencil />{t('edit')}</Button> : null}
      </div>
      <div className="text-sm">{children}</div>
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="grid grid-cols-[180px_1fr] gap-3 py-0.5"><span className="text-muted-foreground">{k}</span><span className="min-w-0 break-words">{v || '—'}</span></div>
);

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
  const [declared, setDeclared] = useState(!!d.review?.declaration);
  const [busy, setBusy] = useState(false);
  const acts = useQuery({
    queryKey: ['activities', 'ids', (d.activities?.activityIds ?? []).join(',')],
    queryFn: () => api<Page<Activity>>(`/portal/lookups/activities${qs({ ids: (d.activities?.activityIds ?? []).join(','), pageSize: 50 })}`),
    enabled: !!d.activities?.activityIds.length,
  });
  const pkg = w.catalog.packages.find((p) => p.id === d.package?.packageId);
  const lf = w.catalog.legalForms.find((l) => l.id === d.company?.legalFormId);
  const country = (id?: string) => localName(locale, w.countries.find((c) => c.id === id));
  const people = d.people ?? [];

  async function finish() {
    setBusy(true);
    try {
      const saved = await w.save({ promoCode: promo.trim() || undefined, declaration: declared || undefined });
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
        <Section title={tw('steps.package.title')} step="package">
          <Row k={t('package')} v={pkg ? `${localName(locale, pkg)} · ${aed(pkg.price)}` : null} />
          <Row k={t('type')} v={tw(`typeLine.${w.app.type}`)} />
        </Section>
        <Section title={tw('steps.activities.title')} step="activities">
          <ul className="space-y-0.5">
            {acts.data?.items.map((a) => <li key={a.id}>{localName(locale, a)} <span className="text-muted-foreground">({a.code}){a.id === d.activities?.primaryActivityId ? ` · ${t('primary')}` : ''}</span></li>)}
          </ul>
        </Section>
        <Section title={tw('steps.company.title')} step="company">
          <Row k={t('names')} v={d.company?.names.join(' / ')} />
          {d.company?.nameAr ? <Row k={t('nameAr')} v={<span dir="rtl">{d.company.nameAr}</span>} /> : null}
          <Row k={t('legalForm')} v={lf ? localName(locale, lf) : null} />
          <Row k={t('capital')} v={d.company ? `${aed(d.company.shareCapital)} · ${t('shares', { count: d.company.shareCount })}` : null} />
        </Section>
        <Section title={`${tw('steps.visas.title')} · ${tw('steps.immigration.title')}`} step="visas">
          <Row k={t('visas')} v={String(d.visas?.visasRequested ?? 0)} />
          <Row k={t('card')} v={d.immigration?.establishmentCard ? t('yes') : t('no')} />
        </Section>
        <Section title={tw('steps.office.title')} step="office">
          <Row k={t('officeType')} v={d.office ? tw(`office.types.${d.office.officeType}.title`) : null} />
          <Row k={t('contact')} v={d.office ? `${d.office.email} · ${d.office.phone}` : null} />
        </Section>
        <Section title={t('people')} step="shareholders">
          <ul className="space-y-1">
            {people.map((p) => (
              <li key={p.key}>
                <span className="font-medium">{personName(p)}</span>
                <span className="text-muted-foreground"> · {p.roles.map((r) => tr(r)).join(', ')}{p.sharePercent ? ` · ${p.sharePercent}%` : ''}{p.countryId ? ` · ${country(p.countryId)}` : ''}</span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title={tw('steps.business.title')} step="business">
          <p className="whitespace-pre-line">{d.business?.description}</p>
          <p className="mt-1 text-muted-foreground">{d.business?.countryIds.map(country).join(', ')}</p>
        </Section>
        <Section title={tw('steps.addons.title')} step="addons">
          {d.addons?.codes.length ? d.addons.codes.map((c) => w.catalog.addons.find((a) => a.code === c)?.name ?? c).join(', ') : t('noAddons')}
        </Section>
      </div>

      <h3 className="mt-8 mb-3 text-sm font-semibold">{t('fees')}</h3>
      <QuoteTable quote={w.app.quote} />
      {w.app.quote.promoError ? <p className="mt-2 text-xs font-semibold">{w.app.quote.promoError}</p> : null}

      {!w.readOnly ? (
        <div className="mt-6 space-y-4">
          <Field label={t('promo')} htmlFor="promo" error={w.errors.promoCode} hint={t('promoHint')} className="max-w-xs">
            <Input id="promo" value={promo} maxLength={40} aria-invalid={!!w.errors.promoCode} onChange={(e) => setPromo(e.target.value.toUpperCase())} />
          </Field>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border p-4">
            <Checkbox className="mt-0.5" checked={declared} onCheckedChange={(v) => setDeclared(v === true)} />
            <span className="text-sm">{t('declaration')}</span>
          </label>
          {w.errors.declaration ? <p className="text-xs font-semibold">{w.errors.declaration}</p> : null}
        </div>
      ) : null}

      {w.readOnly ? <StepFooter /> : (
        <div className="mt-8 flex flex-col-reverse gap-2 border-t pt-5 sm:flex-row sm:items-center">
          <Button type="button" variant="ghost" onClick={w.back} disabled={busy}>{tw('back')}</Button>
          <Button type="button" className="sm:ms-auto" size="lg" disabled={busy || !declared} onClick={() => void finish()}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            {w.app.can.amend ? t('resubmit') : t('checkout')}
          </Button>
        </div>
      )}
    </div>
  );
}
