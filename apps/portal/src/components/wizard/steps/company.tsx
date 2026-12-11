'use client';
import { useQuery } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Field } from '@/components/common/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { api, qs } from '@/lib/api';
import { localName, useFormat } from '@/lib/format';
import { useDebounced } from '@/lib/use-debounce';
import { useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';

/** Live check of one proposed name (format, restricted words, taken). */
function NameCheck({ name }: { name: string }) {
  const t = useTranslations('wizard.company');
  const term = useDebounced(name.trim(), 500);
  const q = useQuery({ queryKey: ['name-check', term], queryFn: () => api<{ available: boolean; problem: string | null }>(`/portal/names/check${qs({ name: term })}`), enabled: term.length >= 3, staleTime: 60_000 });
  if (term.length < 3 || !q.data) return null;
  return q.data.available
    ? <p className="mt-1.5 flex items-center gap-1 text-xs"><Check className="size-3.5" />{t('available')}</p>
    : <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold"><X className="size-3.5" />{q.data.problem}</p>;
}

export function CompanyStep() {
  const t = useTranslations('wizard.company');
  const w = useWizard();
  const locale = useLocale();
  const { aed } = useFormat();
  const c = w.app.data.company;
  const [names, setNames] = useState<string[]>([c?.names[0] ?? '', c?.names[1] ?? '', c?.names[2] ?? '']);
  const [nameAr, setNameAr] = useState(c?.nameAr ?? '');
  const [legalFormId, setLegalFormId] = useState(c?.legalFormId ?? '');
  const [capital, setCapital] = useState(String(c?.shareCapital ?? 10000));
  const [count, setCount] = useState(String(c?.shareCount ?? 10));
  const lf = w.catalog.legalForms.find((l) => l.id === legalFormId);
  const cap = Number(capital), cnt = Number(count);
  const shareValue = cap > 0 && cnt > 0 && cap % cnt === 0 ? cap / cnt : null;
  const e = w.errors;

  const submit = (exit: boolean) => void w.save({
    names: names.map((n) => n.trim()).filter(Boolean),
    nameAr: nameAr.trim() || undefined,
    legalFormId,
    shareCapital: Number.isFinite(cap) ? cap : 0,
    shareCount: Number.isFinite(cnt) ? cnt : 0,
  }, { exit });

  return (
    <form onSubmit={(ev) => ev.preventDefault()}>
      <StepErrors keys={['_']} />
      <Fields>
        <div className="space-y-4 rounded-xl border p-5">
          <p className="text-sm text-muted-foreground">{t('namesHint')}</p>
          {names.map((n, i) => (
            <Field key={i} label={t('name', { n: i + 1 })} htmlFor={`name-${i}`} error={e[`names.${i}`]} hint={i === 0 ? t('nameRequired') : t('nameOptional')}>
              <Input id={`name-${i}`} value={n} maxLength={100} aria-invalid={!!e[`names.${i}`]} onChange={(ev) => setNames(names.map((x, j) => (j === i ? ev.target.value : x)))} />
              {!e[`names.${i}`] ? <NameCheck name={n} /> : null}
            </Field>
          ))}
          <Field label={t('nameAr')} htmlFor="name-ar" error={e.nameAr} hint={t('nameArHint')}>
            <Input id="name-ar" dir="rtl" value={nameAr} maxLength={120} onChange={(ev) => setNameAr(ev.target.value)} />
          </Field>
        </div>
        <Field label={t('legalForm')} htmlFor="legal-form" error={e.legalFormId}>
          <NativeSelect id="legal-form" value={legalFormId} aria-invalid={!!e.legalFormId} onChange={(ev) => setLegalFormId(ev.target.value)}>
            <option value="">{t('choose')}</option>
            {w.catalog.legalForms.map((l) => <option key={l.id} value={l.id}>{localName(locale, l)}</option>)}
          </NativeSelect>
        </Field>
        {lf ? (
          <p className="-mt-2 text-xs text-muted-foreground">
            {lf.maxShareholders ? t('shareholdersRange', { min: lf.minShareholders, max: lf.maxShareholders }) : t('shareholdersMin', { min: lf.minShareholders })}
            {!lf.corporateShareholders ? ` · ${t('noCorporate')}` : ''}
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t('capital')} htmlFor="capital" error={e.shareCapital}>
            <Input id="capital" type="number" inputMode="numeric" min={1000} step={1} value={capital} aria-invalid={!!e.shareCapital} onChange={(ev) => setCapital(ev.target.value)} />
          </Field>
          <Field label={t('count')} htmlFor="count" error={e.shareCount}>
            <Input id="count" type="number" inputMode="numeric" min={1} step={1} value={count} aria-invalid={!!e.shareCount} onChange={(ev) => setCount(ev.target.value)} />
          </Field>
          <Field label={t('value')}>
            <p className="flex h-9 items-center text-sm tabular-nums">{shareValue !== null ? aed(shareValue) : t('valueUneven')}</p>
          </Field>
        </div>
      </Fields>
      <StepFooter onSave={submit} />
    </form>
  );
}
