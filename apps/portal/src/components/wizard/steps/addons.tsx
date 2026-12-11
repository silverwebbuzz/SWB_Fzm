'use client';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Checkbox } from '@/components/ui/controls';
import { useFormat } from '@/lib/format';
import { useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';

export function AddonsStep() {
  const t = useTranslations('wizard.addons');
  const w = useWizard();
  const { aed } = useFormat();
  const [codes, setCodes] = useState<string[]>(w.app.data.addons?.codes ?? []);
  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <StepErrors />
      <Fields className="min-w-0 grid gap-3 md:grid-cols-2">
        {w.catalog.addons.map((a) => (
          <label key={a.code} className="flex cursor-pointer items-start gap-3 rounded-xl border p-4 has-[[data-state=checked]]:border-2 has-[[data-state=checked]]:border-foreground">
            <Checkbox className="mt-0.5" checked={codes.includes(a.code)} onCheckedChange={(v) => setCodes(v === true ? [...codes, a.code] : codes.filter((c) => c !== a.code))} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{a.name}</span>
                <span className="shrink-0 text-sm tabular-nums">{aed(a.amount)}</span>
              </span>
              {a.description ? <span className="mt-1 block text-sm text-muted-foreground">{a.description}</span> : null}
            </span>
          </label>
        ))}
        {!w.catalog.addons.length ? <p className="text-sm text-muted-foreground">{t('none')}</p> : null}
      </Fields>
      <StepFooter onSave={(exit) => void w.save({ codes }, { exit })} nextLabel={t('next')} />
    </form>
  );
}
