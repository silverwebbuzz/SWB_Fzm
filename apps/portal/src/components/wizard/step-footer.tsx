'use client';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useWizard } from './context';

/**
 * Back / Save and continue later / Save and continue. `onSave(exit)` collects the step's answers and calls save().
 * In read-only mode the buttons only move between steps.
 */
export function StepFooter({ onSave, nextLabel, hideBack, extra }: { onSave?: (exit: boolean) => void; nextLabel?: string; hideBack?: boolean; extra?: React.ReactNode }) {
  const t = useTranslations('wizard');
  const w = useWizard();
  return (
    <div className="mt-8 flex flex-col-reverse gap-2 border-t pt-5 sm:flex-row sm:items-center">
      {!hideBack ? (
        <Button type="button" variant="ghost" onClick={w.back} disabled={w.busy}>
          <ArrowLeft className="rtl:rotate-180" />{t('back')}
        </Button>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:ms-auto sm:flex-row">
        {extra}
        {w.readOnly || !onSave ? (
          <Button type="button" onClick={w.next}>{t('next')}<ArrowRight className="rtl:rotate-180" /></Button>
        ) : (
          <>
            <Button type="button" variant="outline" disabled={w.busy} onClick={() => onSave(true)}>{t('saveExit')}</Button>
            <Button type="submit" disabled={w.busy} onClick={(e) => { e.preventDefault(); onSave(false); }}>
              {w.busy ? <Loader2 className="animate-spin" /> : null}
              {nextLabel ?? t('saveNext')}
              <ArrowRight className="rtl:rotate-180" />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** Lists the problems not shown next to a field (rules about the whole step). */
export function StepErrors({ keys }: { keys?: string[] }) {
  const w = useWizard();
  const entries = Object.entries(w.errors).filter(([k]) => (keys ? keys.includes(k) : true));
  if (!entries.length) return null;
  return (
    <div role="alert" className="mb-6 rounded-lg border-2 border-destructive px-4 py-3 text-sm text-destructive">
      <ul className="list-disc space-y-1 ps-4">
        {entries.map(([k, m]) => <li key={k} className="font-medium">{m}</li>)}
      </ul>
    </div>
  );
}

/** Wraps a step's inputs: disabled when the answers can no longer change. */
export function Fields({ children, className }: { children: React.ReactNode; className?: string }) {
  const w = useWizard();
  return <fieldset disabled={w.readOnly || w.busy} className={className ?? 'min-w-0 space-y-5'}>{children}</fieldset>;
}
