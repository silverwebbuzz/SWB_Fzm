'use client';
import { X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Field } from '@/components/common/field';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { localName } from '@/lib/format';
import { FUNDS, TURNOVER } from '@/lib/types';
import { useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';

export function BusinessStep() {
  const t = useTranslations('wizard.business');
  const w = useWizard();
  const locale = useLocale();
  const b = w.app.data.business;
  const [description, setDescription] = useState(b?.description ?? '');
  const [turnover, setTurnover] = useState(b?.turnover ?? '');
  const [funds, setFunds] = useState(b?.sourceOfFunds ?? '');
  const [countryIds, setCountryIds] = useState<string[]>(b?.countryIds ?? []);
  const [website, setWebsite] = useState(b?.website ?? '');
  const e = w.errors;

  return (
    <form onSubmit={(ev) => ev.preventDefault()}>
      <StepErrors keys={['_']} />
      <Fields>
        <Field label={t('description')} htmlFor="b-desc" error={e.description} hint={t('descriptionHint', { count: description.trim().length })}>
          <Textarea id="b-desc" rows={5} maxLength={2000} value={description} aria-invalid={!!e.description} onChange={(ev) => setDescription(ev.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('turnover')} htmlFor="b-turn" error={e.turnover && t('chooseOne')}>
            <NativeSelect id="b-turn" value={turnover} aria-invalid={!!e.turnover} onChange={(ev) => setTurnover(ev.target.value)}>
              <option value="">{t('choose')}</option>
              {TURNOVER.map((k) => <option key={k} value={k}>{t(`turnovers.${k}`)}</option>)}
            </NativeSelect>
          </Field>
          <Field label={t('funds')} htmlFor="b-funds" error={e.sourceOfFunds && t('chooseOne')}>
            <NativeSelect id="b-funds" value={funds} aria-invalid={!!e.sourceOfFunds} onChange={(ev) => setFunds(ev.target.value)}>
              <option value="">{t('choose')}</option>
              {FUNDS.map((k) => <option key={k} value={k}>{t(`fundsList.${k}`)}</option>)}
            </NativeSelect>
          </Field>
        </div>
        <Field label={t('countries')} htmlFor="b-country" error={e.countryIds} hint={t('countriesHint')}>
          <NativeSelect id="b-country" value="" aria-invalid={!!e.countryIds} onChange={(ev) => ev.target.value && !countryIds.includes(ev.target.value) && setCountryIds([...countryIds, ev.target.value])}>
            <option value="">{t('addCountry')}</option>
            {w.countries.filter((c) => !countryIds.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{localName(locale, c)}</option>)}
          </NativeSelect>
          {countryIds.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {countryIds.map((id) => (
                <span key={id} className="inline-flex items-center gap-1 rounded-md border py-0.5 ps-2 pe-0.5 text-xs">
                  {localName(locale, w.countries.find((c) => c.id === id))}
                  <Button type="button" variant="ghost" size="icon-sm" className="size-5" aria-label={t('removeCountry')} onClick={() => setCountryIds(countryIds.filter((x) => x !== id))}><X className="size-3" /></Button>
                </span>
              ))}
            </div>
          ) : null}
        </Field>
        <Field label={t('website')} htmlFor="b-web" error={e.website} hint={t('optional')}>
          <Input id="b-web" type="url" value={website} placeholder="https://" onChange={(ev) => setWebsite(ev.target.value)} />
        </Field>
      </Fields>
      <StepFooter onSave={(exit) => void w.save({ description: description.trim(), turnover: turnover || undefined, sourceOfFunds: funds || undefined, countryIds, website: website.trim() || undefined }, { exit })} />
    </form>
  );
}
