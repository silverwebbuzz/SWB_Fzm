'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { Field } from '@/components/common/field';
import { FileInput } from '@/components/common/file-input';
import { Input, Textarea } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { localName } from '@/lib/format';
import type { Country, Person } from '@/lib/types';
import { InlineYesNo } from '../ui';

type Errors = Record<string, string>;

/** Mobile number with the country calling code in front ("+971 50 123 4567"). */
function PhoneInput({ id, value, onChange, countries, invalid }: { id: string; value?: string; onChange: (v: string | undefined) => void; countries: Country[]; invalid?: boolean }) {
  const t = useTranslations('wizard.person');
  const codes = useMemo(() => [...new Set(countries.map((c) => c.dialCode).filter((x): x is string => !!x))].sort((a, b) => b.length - a.length), [countries]);
  const v = value ?? '';
  const dial = codes.find((c) => v.startsWith(`${c} `) || v === c) ?? '+971';
  const rest = v.startsWith(dial) ? v.slice(dial.length).trim() : v.replace(/^\+\S*\s?/, '');
  const options = useMemo(() => countries.filter((c) => c.dialCode).sort((a, b) => a.name.localeCompare(b.name)), [countries]);
  const set = (d: string, n: string) => onChange(n.trim() ? `${d} ${n.trim()}` : undefined);
  return (
    <div dir="ltr" className="flex gap-2">
      <NativeSelect aria-label={t('dialCode')} className="w-32 shrink-0" value={dial} onChange={(e) => set(e.target.value, rest)}>
        {options.map((c) => <option key={c.id} value={c.dialCode!}>{c.code} {c.dialCode}</option>)}
      </NativeSelect>
      <Input id={id} type="tel" inputMode="tel" autoComplete="off" value={rest} aria-invalid={invalid} placeholder="50 123 4567" onChange={(e) => set(dial, e.target.value)} />
    </div>
  );
}

/**
 * Every detail of one shareholder, manager or director, in the order of the passport: documents, names,
 * contact, birth, address, passport and the immigration questions. Corporate shareholders get the company fields.
 */
export function PersonFields({ person: p, onChange, errors, countries, prefix, specialPageRequired, immigrationQuestions }: {
  person: Person; onChange: (p: Person) => void; errors: Errors; countries: Country[]; prefix: string; specialPageRequired: boolean; immigrationQuestions: boolean;
}) {
  const t = useTranslations('wizard.person');
  const locale = useLocale();
  const set = <K extends keyof Person>(k: K, v: Person[K]) => onChange({ ...p, [k]: v === '' ? undefined : v });
  const id = (k: string) => `${prefix}-${k}`;
  const countrySelect = (k: 'countryId' | 'placeOfBirthId' | 'addressCountryId' | 'passportCountryId', label: string) => (
    <Field label={label} htmlFor={id(k)} error={errors[k]}>
      <NativeSelect id={id(k)} value={p[k] ?? ''} aria-invalid={!!errors[k]} onChange={(e) => set(k, e.target.value)}>
        <option value="">{t('choose')}</option>
        {countries.map((c) => <option key={c.id} value={c.id}>{localName(locale, c)}</option>)}
      </NativeSelect>
    </Field>
  );
  const text = (k: 'firstName' | 'lastName' | 'corporateName' | 'registrationNumber' | 'city' | 'passportNumber' | 'passportIssuePlace' | 'email', label: string, extra: React.ComponentProps<typeof Input> = {}) => (
    <Field label={label} htmlFor={id(k)} error={errors[k]}>
      <Input id={id(k)} autoComplete="off" value={p[k] ?? ''} aria-invalid={!!errors[k]} onChange={(e) => set(k, e.target.value)} {...extra} />
    </Field>
  );
  const date = (k: 'dateOfBirth' | 'passportIssueDate' | 'passportExpiry', label: string) => (
    <Field label={label} htmlFor={id(k)} error={errors[k]}>
      <Input id={id(k)} type="date" value={p[k] ?? ''} aria-invalid={!!errors[k]} onChange={(e) => set(k, e.target.value)} />
    </Field>
  );
  const contact = (
    <>
      {text('email', t('email'), { type: 'email' })}
      <Field label={t('mobile')} htmlFor={id('phone')} error={errors.phone}>
        <PhoneInput id={id('phone')} value={p.phone} countries={countries} invalid={!!errors.phone} onChange={(v) => set('phone', v)} />
      </Field>
    </>
  );
  const address = (
    <>
      <Field label={t('address')} htmlFor={id('address')} error={errors.address} className="sm:col-span-2">
        <Textarea id={id('address')} rows={2} maxLength={300} value={p.address ?? ''} aria-invalid={!!errors.address} onChange={(e) => set('address', e.target.value)} />
      </Field>
      {countrySelect('addressCountryId', t('addressCountry'))}
      {text('city', t('city'))}
    </>
  );

  if (p.kind === 'CORPORATE') {
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('coiFile')} htmlFor={id('coi')} error={errors.coiFileId} className="sm:col-span-2">
          <FileInput id={id('coi')} value={p.coiFileId} invalid={!!errors.coiFileId} onChange={(v) => set('coiFileId', v)} />
        </Field>
        <div className="sm:col-span-2">{text('corporateName', t('corporateName'))}</div>
        {text('registrationNumber', t('registrationNumber'))}
        {countrySelect('countryId', t('incorporation'))}
        {contact}
        {address}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('passportFile')} htmlFor={id('pfile')} error={errors.passportFileId}>
          <FileInput id={id('pfile')} value={p.passportFileId} invalid={!!errors.passportFileId} onChange={(v) => set('passportFileId', v)} />
        </Field>
        <Field label={specialPageRequired ? t('specialFile') : t('specialFileOptional')} htmlFor={id('sfile')} error={errors.passportSpecialFileId} hint={t('specialFileHint')}>
          <FileInput id={id('sfile')} value={p.passportSpecialFileId} invalid={!!errors.passportSpecialFileId} onChange={(v) => set('passportSpecialFileId', v)} />
        </Field>
        <Field label={t('photoFile')} htmlFor={id('photo')} error={errors.photoFileId}>
          <FileInput id={id('photo')} value={p.photoFileId} accept="image/jpeg,image/png,image/webp" invalid={!!errors.photoFileId} onChange={(v) => set('photoFileId', v)} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {text('firstName', t('firstName'))}
        {text('lastName', t('lastName'))}
        <Field label={t('fullNameAr')} htmlFor={id('ar')} error={errors.fullNameAr} hint={t('optional')} className="sm:col-span-2">
          <Input id={id('ar')} dir="rtl" autoComplete="off" value={p.fullNameAr ?? ''} aria-invalid={!!errors.fullNameAr} onChange={(e) => set('fullNameAr', e.target.value)} />
        </Field>
        {contact}
        {date('dateOfBirth', t('dateOfBirth'))}
        {countrySelect('countryId', t('nationality'))}
        {countrySelect('placeOfBirthId', t('placeOfBirth'))}
        <span className="hidden sm:block" />
        {address}
        {text('passportNumber', t('passportNumber'))}
        {text('passportIssuePlace', t('passportIssuePlace'))}
        {date('passportIssueDate', t('passportIssueDate'))}
        {date('passportExpiry', t('passportExpiry'))}
        {countrySelect('passportCountryId', t('passportCountry'))}
      </div>
      {immigrationQuestions ? (
        <div className="space-y-4 rounded-xl border p-4">
          <p className="text-sm font-semibold">{t('accuracyNote')}</p>
          <InlineYesNo name={id('visited')} label={t('visitedUae')} value={p.visitedUae} error={errors.visitedUae} onChange={(v) => set('visitedUae', v)} />
          <InlineYesNo name={id('visa')} label={t('hasResidenceVisa')} value={p.hasResidenceVisa} error={errors.hasResidenceVisa} onChange={(v) => set('hasResidenceVisa', v)} />
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">{t('insideUae')}</legend>
            <div className="flex gap-5">
              {[true, false].map((v) => (
                <label key={String(v)} className="flex items-center gap-2 text-sm">
                  <input type="radio" name={id('inside')} checked={p.insideUae === v} onChange={() => set('insideUae', v)} className="size-4 accent-foreground" />{v ? t('inside') : t('outside')}
                </label>
              ))}
            </div>
            {errors.insideUae ? <p className="text-xs font-semibold text-destructive">{errors.insideUae}</p> : null}
          </fieldset>
        </div>
      ) : null}
    </div>
  );
}

/** Checks the browser can do before a person is added; the API checks everything again on save. */
export function missingFields(p: Person, t: (k: string) => string, specialPageRequired: boolean, immigrationQuestions: boolean): Errors {
  const e: Errors = {};
  const need = (k: keyof Person, msg: string) => { if (p[k] === undefined || p[k] === '') e[k] = t(msg); };
  need('countryId', p.kind === 'CORPORATE' ? 'errors.incorporation' : 'errors.nationality');
  need('email', 'errors.email');
  need('phone', 'errors.phone');
  need('address', 'errors.address');
  need('addressCountryId', 'errors.addressCountry');
  need('city', 'errors.city');
  if (p.kind === 'INDIVIDUAL') {
    need('firstName', 'errors.firstName');
    need('lastName', 'errors.lastName');
    need('dateOfBirth', 'errors.dateOfBirth');
    need('placeOfBirthId', 'errors.placeOfBirth');
    need('passportNumber', 'errors.passportNumber');
    need('passportIssuePlace', 'errors.passportIssuePlace');
    need('passportIssueDate', 'errors.passportIssueDate');
    need('passportExpiry', 'errors.passportExpiry');
    need('passportCountryId', 'errors.passportCountry');
    need('passportFileId', 'errors.passportFile');
    if (specialPageRequired) need('passportSpecialFileId', 'errors.specialFile');
    if (immigrationQuestions) {
      need('visitedUae', 'errors.answer');
      need('hasResidenceVisa', 'errors.answer');
      need('insideUae', 'errors.answer');
    }
  } else {
    need('corporateName', 'errors.corporateName');
    need('registrationNumber', 'errors.registrationNumber');
    need('coiFileId', 'errors.coiFile');
  }
  return e;
}

export const personName = (p: Person) => (p.kind === 'CORPORATE' ? p.corporateName ?? '' : `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim());

/** The server's problems for person `i` ("people.2.email" → "email"). */
export function errorsOf(errors: Errors, i: number): Errors {
  const p = `people.${i}.`;
  return Object.fromEntries(Object.entries(errors).filter(([k]) => k.startsWith(p)).map(([k, v]) => [k.slice(p.length), v]));
}
