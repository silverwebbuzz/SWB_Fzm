'use client';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Checkbox } from '@/components/ui/controls';
import { useFormat } from '@/lib/format';
import { useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';

export function ImmigrationStep() {
  const t = useTranslations('wizard.immigration');
  const w = useWizard();
  const { aed } = useFormat();
  const visas = w.app.data.visas?.visasRequested ?? 0;
  const fee = w.catalog.fees.find((f) => f.code === 'IMMIGRATION_CARD');
  const [card, setCard] = useState(w.app.data.immigration?.establishmentCard ?? visas > 0);
  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <StepErrors keys={['_']} />
      <Fields>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border p-5">
          <Checkbox checked={card} onCheckedChange={(v) => setCard(v === true)} className="mt-0.5" />
          <span>
            <span className="block font-medium">{t('label')}{fee ? ` · ${aed(fee.amount)}` : ''}</span>
            <span className="mt-1 block text-sm text-muted-foreground">{visas > 0 ? t('needed', { count: visas }) : t('optional')}</span>
          </span>
        </label>
        {w.errors.establishmentCard ? <p className="text-xs font-semibold">{w.errors.establishmentCard}</p> : null}
      </Fields>
      <StepFooter onSave={(exit) => void w.save({ establishmentCard: card }, { exit })} />
    </form>
  );
}
