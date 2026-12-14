'use client';
import { Building, Building2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Field } from '@/components/common/field';
import { Checkbox } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { localName, useFormat } from '@/lib/format';
import type { FormationType } from '@/lib/types';
import { useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';
import { ChoiceCards, InfoNote, Section } from '../ui';

/** Step 1: formation type, company type, licence package, visas with the establishment card, optional services. */
export function PackageStep() {
  const t = useTranslations('wizard.package');
  const w = useWizard();
  const locale = useLocale();
  const { aed } = useFormat();
  const p = w.app.data.package;
  const types = w.catalog.rules.formationTypes;
  const [formationType, setFormationType] = useState<FormationType | undefined>(p?.formationType ?? (types.includes(w.app.type) ? w.app.type : types[0]));
  const [legalFormId, setLegalFormId] = useState(p?.legalFormId ?? '');
  const [packageId, setPackageId] = useState(p?.packageId ?? '');
  const [visas, setVisas] = useState(String(p?.visasRequested ?? 0));
  const [card, setCard] = useState(p?.establishmentCard ?? false);
  const [addons, setAddons] = useState<string[]>(p?.addonCodes ?? []);
  const pkg = w.catalog.packages.find((x) => x.id === packageId);
  const quota = pkg?.visaQuota ?? 0;
  const cardFee = w.catalog.fees.find((f) => f.code === 'IMMIGRATION_CARD');
  const typeFee = (k: FormationType) => w.catalog.fees.find((f) => f.code === k);
  const e = w.errors;
  const nVisas = Math.max(0, Math.trunc(Number(visas) || 0));
  const legalForm = w.catalog.legalForms.find((l) => l.id === legalFormId);

  const submit = (exit: boolean) => void w.save({
    formationType, legalFormId: legalFormId || undefined, packageId: packageId || undefined, visasRequested: nVisas, establishmentCard: card || nVisas > 0, addonCodes: addons,
  }, { exit });

  return (
    <form onSubmit={(ev) => ev.preventDefault()}>
      <StepErrors keys={['_']} />
      <Fields className="min-w-0 space-y-8">
        <Section n={1} title={t('typeTitle')} error={e.formationType}>
          <div role="radiogroup" aria-label={t('typeTitle')} className="space-y-2">
            {types.map((k) => (
              <label key={k} className="flex cursor-pointer items-start gap-3 rounded-lg px-1 py-1">
                <input type="radio" name="formationType" checked={formationType === k} onChange={() => setFormationType(k)} className="mt-1 size-4 accent-foreground" />
                <span>
                  <span className="block text-sm font-medium">{t(`types.${k}.title`)}{typeFee(k) ? <span className="font-normal text-muted-foreground"> · {t('extra', { amount: aed(typeFee(k)!.amount) })}</span> : null}</span>
                  <span className="block text-sm text-muted-foreground">{t(`types.${k}.body`)}</span>
                </span>
              </label>
            ))}
          </div>
          <InfoNote>{t('typeNote')}</InfoNote>
        </Section>

        <Section n={2} title={t('companyTypeTitle')} error={e.legalFormId}>
          <ChoiceCards
            label={t('companyTypeTitle')} value={legalFormId || undefined} onChange={setLegalFormId} invalid={!!e.legalFormId}
            options={w.catalog.legalForms.map((l) => ({
              value: l.id, title: localName(locale, l),
              icon: l.code.startsWith('BR') ? <Building className="size-6" /> : <Building2 className="size-6" />,
              body: l.description ?? (l.maxShareholders === l.minShareholders ? t('shareholdersExact', { count: l.minShareholders }) : l.maxShareholders ? t('shareholdersRange', { min: l.minShareholders, max: l.maxShareholders }) : t('shareholdersMin', { min: l.minShareholders })),
            }))}
          />
          {legalForm && !legalForm.corporateShareholders ? <p className="text-xs text-muted-foreground">{t('noCorporate')}</p> : null}
          <InfoNote>{t('companyTypeNote')}</InfoNote>
        </Section>

        <Section n={3} title={t('packageTitle')} hint={t('packageHint')} error={e.packageId}>
          <ChoiceCards
            label={t('packageTitle')} value={packageId || undefined} onChange={setPackageId} columns={2} invalid={!!e.packageId}
            options={w.catalog.packages.map((x) => ({
              value: x.id, title: localName(locale, x),
              body: x.description,
              aside: (
                <span className="mt-1 space-y-0.5 text-sm">
                  <span className="block text-xl font-semibold tabular-nums">{aed(x.price)}</span>
                  <span className="block">{t('visas', { count: x.visaQuota })} · {t('activities', { count: x.includedActivities })} · {t('duration', { months: x.durationMonths })}</span>
                </span>
              ),
            }))}
          />
          {p && packageId !== p.packageId ? <p className="text-sm text-muted-foreground">{t('changeWarning')}</p> : null}
        </Section>

        <Section n={4} title={t('visaTitle')} hint={pkg ? (quota ? t('quota', { count: quota }) : t('noQuota')) : t('choosePackageFirst')}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('visasRequested')} htmlFor="visas" error={e.visasRequested} hint={t('visasHint')}>
              <Input id="visas" type="number" inputMode="numeric" min={0} max={quota} value={visas} disabled={!quota} aria-invalid={!!e.visasRequested} onChange={(ev) => { setVisas(ev.target.value); if (Number(ev.target.value) > 0) setCard(true); }} />
            </Field>
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border p-4">
            <Checkbox checked={card || nVisas > 0} disabled={nVisas > 0} onCheckedChange={(v) => setCard(v === true)} className="mt-0.5" />
            <span>
              <span className="block text-sm font-medium">{t('card')}{cardFee ? ` · ${aed(cardFee.amount)}` : ''}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{nVisas > 0 ? t('cardNeeded') : t('cardOptional')}</span>
            </span>
          </label>
          {e.establishmentCard ? <p className="text-xs font-semibold text-destructive">{e.establishmentCard}</p> : null}
        </Section>

        {w.catalog.addons.length ? (
          <Section n={5} title={t('addonsTitle')} hint={t('addonsHint')} error={e.addonCodes}>
            <div className="grid gap-3 md:grid-cols-2">
              {w.catalog.addons.map((a) => (
                <label key={a.code} className="flex cursor-pointer items-start gap-3 rounded-xl border p-4 has-[[data-state=checked]]:border-2 has-[[data-state=checked]]:border-foreground">
                  <Checkbox className="mt-0.5" checked={addons.includes(a.code)} onCheckedChange={(v) => setAddons(v === true ? [...addons, a.code] : addons.filter((c) => c !== a.code))} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2"><span className="font-medium">{a.name}</span><span className="shrink-0 text-sm tabular-nums">{aed(a.amount)}</span></span>
                    {a.description ? <span className="mt-1 block text-sm text-muted-foreground">{a.description}</span> : null}
                  </span>
                </label>
              ))}
            </div>
          </Section>
        ) : null}
      </Fields>
      <StepFooter onSave={submit} hideBack />
    </form>
  );
}
