'use client';
import { Check } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { localName, useFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';

export function PackageStep() {
  const t = useTranslations('wizard.package');
  const w = useWizard();
  const locale = useLocale();
  const { aed } = useFormat();
  const [packageId, setPackageId] = useState(w.app.data.package?.packageId ?? '');
  const changing = !!w.app.data.package && packageId !== w.app.data.package.packageId;

  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <StepErrors />
      <Fields>
        <div role="radiogroup" aria-label={t('label')} className="grid gap-3 md:grid-cols-2">
          {w.catalog.packages.map((p) => {
            const on = p.id === packageId;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPackageId(p.id)}
                className={cn('relative flex flex-col items-start gap-2 rounded-xl border p-5 text-start transition-colors', on ? 'border-2 border-foreground' : 'hover:border-foreground/60')}
              >
                {on ? <span className="absolute end-4 top-4 flex size-5 items-center justify-center rounded-full bg-foreground text-background"><Check className="size-3.5" /></span> : null}
                <span className="font-semibold">{localName(locale, p)}</span>
                <span className="text-2xl font-semibold tabular-nums">{aed(p.price)}</span>
                {p.description ? <span className="text-sm text-muted-foreground">{p.description}</span> : null}
                <ul className="mt-1 space-y-1 text-sm">
                  <li>{t('visas', { count: p.visaQuota })}</li>
                  <li>{t('activities', { count: p.includedActivities })}</li>
                  <li>{t('duration', { months: p.durationMonths })}</li>
                  {p.licenceType ? <li>{t('licence', { type: p.licenceType.toLowerCase() })}</li> : null}
                </ul>
              </button>
            );
          })}
        </div>
        {changing ? <p className="text-sm text-muted-foreground">{t('changeWarning')}</p> : null}
      </Fields>
      <StepFooter onSave={(exit) => void w.save({ packageId }, { exit })} />
    </form>
  );
}
