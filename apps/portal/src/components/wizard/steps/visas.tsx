'use client';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Field } from '@/components/common/field';
import { Input } from '@/components/ui/input';
import { useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';

export function VisasStep() {
  const t = useTranslations('wizard.visas');
  const w = useWizard();
  const quota = w.catalog.packages.find((p) => p.id === w.app.data.package?.packageId)?.visaQuota ?? 0;
  const [n, setN] = useState(String(w.app.data.visas?.visasRequested ?? 0));
  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <StepErrors keys={['_']} />
      <Fields>
        <p className="rounded-xl border px-5 py-4 text-sm">{quota ? t('quota', { count: quota }) : t('noQuota')}</p>
        <Field label={t('label')} htmlFor="visas" error={w.errors.visasRequested} hint={t('hint')} className="max-w-xs">
          <Input id="visas" type="number" inputMode="numeric" min={0} max={quota} value={n} aria-invalid={!!w.errors.visasRequested} onChange={(e) => setN(e.target.value)} />
        </Field>
      </Fields>
      <StepFooter onSave={(exit) => void w.save({ visasRequested: Math.max(0, Math.trunc(Number(n) || 0)) }, { exit })} />
    </form>
  );
}
