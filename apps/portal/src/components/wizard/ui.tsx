'use client';
import { Check, Info, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ApplicationData } from '@/lib/types';
import { cn } from '@/lib/utils';

/** One numbered part of a step ("01 Formation type"), as the steps are laid out in the formation wizard. */
export function Section({ n, title, hint, children, error, action }: { n: number; title: string; hint?: string; children: React.ReactNode; error?: string; action?: React.ReactNode }) {
  return (
    <section className="grid gap-x-6 gap-y-3 border-b pb-8 last:border-0 sm:grid-cols-[40px_1fr]">
      <div className="flex items-start gap-3 sm:block">
        <span className="font-mono text-sm font-semibold tabular-nums">{String(n).padStart(2, '0')}</span>
        <span aria-hidden className="mt-2 hidden h-[calc(100%-1.5rem)] w-2 bg-[repeating-linear-gradient(135deg,var(--border)_0_2px,transparent_2px_6px)] sm:block" />
      </div>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
            {hint ? <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p> : null}
          </div>
          {action}
        </div>
        {children}
        {error ? <p role="alert" className="text-xs font-semibold text-destructive">{error}</p> : null}
      </div>
    </section>
  );
}

/** A note that explains a choice (the boxed hints of the reference screens), in black and white. */
export function InfoNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex max-w-2xl gap-3 rounded-lg border border-foreground/30 bg-muted/40 px-4 py-3 text-sm">
      <Info className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 font-medium">{children}</div>
    </div>
  );
}

/** Big radio cards (company type, primary language, translation method ...). */
export function ChoiceCards<T extends string>({ value, onChange, options, label, columns = 3, invalid }: {
  value: T | undefined; onChange: (v: T) => void; label: string; columns?: 2 | 3 | 4; invalid?: boolean;
  options: { value: T; title: string; body?: string | null; icon?: React.ReactNode; disabled?: boolean; aside?: React.ReactNode }[];
}) {
  return (
    <div role="radiogroup" aria-label={label} aria-invalid={invalid} className={cn('grid gap-3', columns === 2 ? 'sm:grid-cols-2' : columns === 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2 lg:grid-cols-3')}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value} type="button" role="radio" aria-checked={on} disabled={o.disabled} onClick={() => onChange(o.value)}
            className={cn('relative flex flex-col items-start gap-1.5 rounded-xl border p-4 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-50', on ? 'border-2 border-foreground bg-muted/30' : 'hover:border-foreground/60', invalid && !value && 'border-dashed border-destructive')}
          >
            <span className={cn('absolute end-3 top-3 flex size-5 items-center justify-center rounded-full border', on && 'border-foreground bg-foreground text-background')}>{on ? <Check className="size-3.5" /> : null}</span>
            {o.icon ? <span className="mb-1">{o.icon}</span> : null}
            <span className="pe-7 font-semibold">{o.title}</span>
            {o.body ? <span className="text-sm text-muted-foreground">{o.body}</span> : null}
            {o.aside}
          </button>
        );
      })}
    </div>
  );
}

/** A Yes / No question as two cards with a tick and a cross. */
export function YesNo({ value, onChange, label, invalid }: { value: boolean | undefined; onChange: (v: boolean) => void; label: string; invalid?: boolean }) {
  const t = useTranslations('wizard');
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-3">
      {[true, false].map((v) => {
        const on = value === v;
        return (
          <button key={String(v)} type="button" role="radio" aria-checked={on} onClick={() => onChange(v)}
            className={cn('flex w-28 flex-col items-center gap-2 rounded-xl border px-4 py-4 text-sm font-semibold transition-colors', on ? 'border-2 border-foreground bg-muted/30' : 'hover:border-foreground/60', invalid && value === undefined && 'border-dashed border-destructive')}>
            <span className={cn('flex size-6 items-center justify-center rounded-full border', on && 'border-foreground bg-foreground text-background')}>{v ? <Check className="size-3.5" /> : <X className="size-3.5" />}</span>
            {v ? t('yes') : t('no')}
          </button>
        );
      })}
    </div>
  );
}

/** A small Yes / No question in a line, for the person form. */
export function InlineYesNo({ name, value, onChange, label, error }: { name: string; value: boolean | undefined; onChange: (v: boolean) => void; label: string; error?: string }) {
  const t = useTranslations('wizard');
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex gap-5">
        {[true, false].map((v) => (
          <label key={String(v)} className="flex items-center gap-2 text-sm">
            <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} className="size-4 accent-foreground" />{v ? t('yes') : t('no')}
          </label>
        ))}
      </div>
      {error ? <p className="text-xs font-semibold text-destructive">{error}</p> : null}
    </fieldset>
  );
}

/** The company name the answers give (reserved name, or the first preferred name / own translation). */
export function companyName(c: ApplicationData['company']): string | null {
  if (!c) return null;
  if (c.useReservedName) return c.reservedName || null;
  if (c.language === 'AR' && c.translation === 'OWN' && c.translatedName) return c.translatedName;
  return c.names[0] || null;
}
