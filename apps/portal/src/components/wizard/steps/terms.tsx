'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Checkbox } from '@/components/ui/controls';
import { useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';
import { Section } from '../ui';

/** Step 7: the formation terms (set by the free zone in Business rules), to read and accept. */
export function TermsStep() {
  const t = useTranslations('wizard.terms');
  const w = useWizard();
  const locale = useLocale();
  const rules = w.catalog.rules;
  const text = locale === 'ar' && rules.termsTextAr ? rules.termsTextAr : rules.termsText;
  const [accepted, setAccepted] = useState(w.app.data.terms?.accepted === true);
  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <StepErrors keys={['_']} />
      <Fields className="min-w-0 space-y-8">
        <Section n={1} title={t('title')} hint={t('hint')} error={w.errors.accepted}>
          <div tabIndex={0} aria-label={t('title')} className="max-h-96 space-y-3 overflow-y-auto rounded-xl border px-5 py-4 text-sm leading-relaxed">
            {text.split(/\n{2,}/).map((para, i) => <p key={i} className="whitespace-pre-line">{para}</p>)}
          </div>
          <label className="flex items-start gap-3 text-sm font-medium">
            <Checkbox checked={accepted} onCheckedChange={(v) => setAccepted(v === true)} className="mt-0.5" />
            {t('accept')}
          </label>
        </Section>
      </Fields>
      <StepFooter onSave={(exit) => void w.save(accepted ? { accepted: true } : {}, { exit })} />
    </form>
  );
}
