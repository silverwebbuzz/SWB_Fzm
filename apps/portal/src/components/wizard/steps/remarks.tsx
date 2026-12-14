'use client';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Field } from '@/components/common/field';
import { Textarea } from '@/components/ui/input';
import { useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';
import { Section, YesNo } from '../ui';

/** Step 6: anything the customer wants the free zone to know about the application. */
export function RemarksStep() {
  const t = useTranslations('wizard.remarks');
  const w = useWizard();
  const r = w.app.data.remarks;
  const [has, setHas] = useState<boolean | undefined>(r?.hasRemarks);
  const [text, setText] = useState(r?.text ?? '');
  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <StepErrors keys={['_']} />
      <Fields className="min-w-0 space-y-8">
        <Section n={1} title={t('question')} hint={t('hint')} error={w.errors.hasRemarks}>
          <YesNo label={t('question')} value={has} onChange={setHas} invalid={!!w.errors.hasRemarks} />
          {has ? (
            <Field label={t('text')} htmlFor="remarks" error={w.errors.text} hint={t('textHint')}>
              <Textarea id="remarks" rows={5} maxLength={2000} value={text} aria-invalid={!!w.errors.text} onChange={(e) => setText(e.target.value)} />
            </Field>
          ) : null}
        </Section>
      </Fields>
      <StepFooter onSave={(exit) => void w.save({ hasRemarks: has, text: has ? text.trim() || undefined : undefined }, { exit })} />
    </form>
  );
}
