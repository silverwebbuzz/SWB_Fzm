'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Field } from '@/components/common/field';
import { FileInput } from '@/components/common/file-input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { localName } from '@/lib/format';
import type { Country, Person } from '@/lib/types';

type Errors = Record<string, string>;

/** Checks the browser can do before saving; the API checks everything again. */
function localCheck(p: Person, t: (k: string) => string): Errors {
  const e: Errors = {};
  if (!p.countryId) e.countryId = t(p.kind === 'CORPORATE' ? 'errors.incorporation' : 'errors.nationality');
  if (!p.email) e.email = t('errors.email');
  if (p.kind === 'INDIVIDUAL') {
    if (!p.firstName) e.firstName = t('errors.firstName');
    if (!p.lastName) e.lastName = t('errors.lastName');
    if (!p.dateOfBirth) e.dateOfBirth = t('errors.dateOfBirth');
    if (!p.passportNumber) e.passportNumber = t('errors.passportNumber');
    if (!p.passportExpiry) e.passportExpiry = t('errors.passportExpiry');
    if (!p.passportFileId) e.passportFileId = t('errors.passportFile');
  } else {
    if (!p.corporateName) e.corporateName = t('errors.corporateName');
    if (!p.registrationNumber) e.registrationNumber = t('errors.registrationNumber');
    if (!p.coiFileId) e.coiFileId = t('errors.coiFile');
  }
  return e;
}

/** Adds or edits one person's details and documents. Roles and shares are set on the step itself. */
export function PersonDialog({ open, onOpenChange, person, countries, serverErrors, onSave }: {
  open: boolean; onOpenChange: (o: boolean) => void; person: Person; countries: Country[];
  serverErrors: Errors; onSave: (p: Person) => void;
}) {
  const t = useTranslations('wizard.person');
  const locale = useLocale();
  const [p, setP] = useState(person);
  const [errors, setErrors] = useState<Errors>({});
  useEffect(() => {
    if (open) {
      setP(person);
      setErrors({});
    }
  }, [open, person]);

  const set = <K extends keyof Person>(k: K, v: Person[K]) => setP((x) => ({ ...x, [k]: v === '' ? undefined : v }));
  const err = (k: string) => errors[k] ?? serverErrors[k];
  const corp = p.kind === 'CORPORATE';

  const submit = () => {
    const clean: Person = { ...p, passportNumber: p.passportNumber?.replace(/\s+/g, '').toUpperCase() || undefined };
    const e = localCheck(clean, t);
    setErrors(e);
    if (Object.keys(e).length) return;
    onSave(clean);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{corp ? t('corporateTitle') : t('individualTitle')}</DialogTitle>
          <DialogDescription>{corp ? t('corporateBody') : t('individualBody')}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {corp ? (
            <>
              <Field label={t('corporateName')} htmlFor="p-corp" error={err('corporateName')} className="sm:col-span-2">
                <Input id="p-corp" value={p.corporateName ?? ''} aria-invalid={!!err('corporateName')} onChange={(e) => set('corporateName', e.target.value)} />
              </Field>
              <Field label={t('registrationNumber')} htmlFor="p-reg" error={err('registrationNumber')}>
                <Input id="p-reg" value={p.registrationNumber ?? ''} aria-invalid={!!err('registrationNumber')} onChange={(e) => set('registrationNumber', e.target.value)} />
              </Field>
              <Field label={t('incorporation')} htmlFor="p-country" error={err('countryId')}>
                <NativeSelect id="p-country" value={p.countryId ?? ''} aria-invalid={!!err('countryId')} onChange={(e) => set('countryId', e.target.value)}>
                  <option value="">{t('choose')}</option>
                  {countries.map((c) => <option key={c.id} value={c.id}>{localName(locale, c)}</option>)}
                </NativeSelect>
              </Field>
            </>
          ) : (
            <>
              <Field label={t('firstName')} htmlFor="p-first" error={err('firstName')}>
                <Input id="p-first" autoComplete="off" value={p.firstName ?? ''} aria-invalid={!!err('firstName')} onChange={(e) => set('firstName', e.target.value)} />
              </Field>
              <Field label={t('lastName')} htmlFor="p-last" error={err('lastName')}>
                <Input id="p-last" autoComplete="off" value={p.lastName ?? ''} aria-invalid={!!err('lastName')} onChange={(e) => set('lastName', e.target.value)} />
              </Field>
              <Field label={t('nationality')} htmlFor="p-country" error={err('countryId')}>
                <NativeSelect id="p-country" value={p.countryId ?? ''} aria-invalid={!!err('countryId')} onChange={(e) => set('countryId', e.target.value)}>
                  <option value="">{t('choose')}</option>
                  {countries.map((c) => <option key={c.id} value={c.id}>{localName(locale, c)}</option>)}
                </NativeSelect>
              </Field>
              <Field label={t('dateOfBirth')} htmlFor="p-dob" error={err('dateOfBirth')}>
                <Input id="p-dob" type="date" value={p.dateOfBirth ?? ''} aria-invalid={!!err('dateOfBirth')} onChange={(e) => set('dateOfBirth', e.target.value)} />
              </Field>
              <Field label={t('passportNumber')} htmlFor="p-pass" error={err('passportNumber')}>
                <Input id="p-pass" value={p.passportNumber ?? ''} aria-invalid={!!err('passportNumber')} onChange={(e) => set('passportNumber', e.target.value)} />
              </Field>
              <Field label={t('passportExpiry')} htmlFor="p-pexp" error={err('passportExpiry')}>
                <Input id="p-pexp" type="date" value={p.passportExpiry ?? ''} aria-invalid={!!err('passportExpiry')} onChange={(e) => set('passportExpiry', e.target.value)} />
              </Field>
            </>
          )}
          <Field label={t('email')} htmlFor="p-email" error={err('email')}>
            <Input id="p-email" type="email" value={p.email ?? ''} aria-invalid={!!err('email')} onChange={(e) => set('email', e.target.value)} />
          </Field>
          <Field label={t('phone')} htmlFor="p-phone" error={err('phone')} hint={t('optional')}>
            <Input id="p-phone" type="tel" value={p.phone ?? ''} aria-invalid={!!err('phone')} onChange={(e) => set('phone', e.target.value)} />
          </Field>
          {corp ? (
            <Field label={t('coiFile')} htmlFor="p-coi" error={err('coiFileId')} className="sm:col-span-2">
              <FileInput id="p-coi" value={p.coiFileId} invalid={!!err('coiFileId')} onChange={(v) => set('coiFileId', v)} />
            </Field>
          ) : (
            <>
              <Field label={t('passportFile')} htmlFor="p-pfile" error={err('passportFileId')} className="sm:col-span-2">
                <FileInput id="p-pfile" value={p.passportFileId} invalid={!!err('passportFileId')} onChange={(v) => set('passportFileId', v)} />
              </Field>
              <Field label={t('photoFile')} htmlFor="p-photo" error={err('photoFileId')} className="sm:col-span-2">
                <FileInput id="p-photo" value={p.photoFileId} accept="image/jpeg,image/png,image/webp" invalid={!!err('photoFileId')} onChange={(v) => set('photoFileId', v)} />
              </Field>
            </>
          )}
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('cancel')}</Button>
            <Button type="submit">{t('save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
