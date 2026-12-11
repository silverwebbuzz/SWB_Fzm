'use client';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Field } from '@/components/common/field';
import { Input, Textarea } from '@/components/ui/input';
import { OFFICE_TYPES, type OfficeType } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';

export function OfficeStep() {
  const t = useTranslations('wizard.office');
  const w = useWizard();
  const o = w.app.data.office;
  const [type, setType] = useState<OfficeType | ''>(o?.officeType ?? '');
  const [email, setEmail] = useState(o?.email ?? '');
  const [phone, setPhone] = useState(o?.phone ?? '');
  const [address, setAddress] = useState(o?.address ?? '');
  const e = w.errors;
  return (
    <form onSubmit={(ev) => ev.preventDefault()}>
      <StepErrors keys={['_']} />
      <Fields>
        <div role="radiogroup" aria-label={t('type')} className="grid gap-3 sm:grid-cols-3">
          {OFFICE_TYPES.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={type === k} onClick={() => setType(k)}
              className={cn('rounded-xl border p-4 text-start transition-colors', type === k ? 'border-2 border-foreground' : 'hover:border-foreground/60')}>
              <span className="block font-medium">{t(`types.${k}.title`)}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{t(`types.${k}.body`)}</span>
            </button>
          ))}
        </div>
        {e.officeType ? <p className="text-xs font-semibold">{t('chooseType')}</p> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('email')} htmlFor="o-email" error={e.email}>
            <Input id="o-email" type="email" autoComplete="email" value={email} aria-invalid={!!e.email} onChange={(ev) => setEmail(ev.target.value)} />
          </Field>
          <Field label={t('phone')} htmlFor="o-phone" error={e.phone}>
            <Input id="o-phone" type="tel" autoComplete="tel" value={phone} placeholder="+971 50 000 0000" aria-invalid={!!e.phone} onChange={(ev) => setPhone(ev.target.value)} />
          </Field>
        </div>
        <Field label={t('address')} htmlFor="o-address" error={e.address} hint={t('addressHint')}>
          <Textarea id="o-address" value={address} maxLength={300} onChange={(ev) => setAddress(ev.target.value)} />
        </Field>
      </Fields>
      <StepFooter onSave={(exit) => void w.save({ officeType: type || undefined, email: email.trim(), phone: phone.trim(), address: address.trim() || undefined }, { exit })} />
    </form>
  );
}
