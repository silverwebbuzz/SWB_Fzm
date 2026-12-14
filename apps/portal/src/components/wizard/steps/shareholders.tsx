'use client';
import { useQuery } from '@tanstack/react-query';
import { Building2, ChevronDown, Plus, Trash2, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Field } from '@/components/common/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { api } from '@/lib/api';
import type { KnownPerson, Person } from '@/lib/types';
import { cn } from '@/lib/utils';
import { newKey, useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';
import { ChoiceCards, InfoNote, InlineYesNo, Section } from '../ui';
import { errorsOf, missingFields, PersonFields, personName } from './person-fields';

const blank = (): Person => ({ key: newKey(), kind: 'INDIVIDUAL', roles: ['SHAREHOLDER'] });

/**
 * Step 4: how many shareholders, then one panel per shareholder with their details and share.
 * People already on the customer's other companies can be picked instead of typed again.
 */
export function ShareholdersStep() {
  const t = useTranslations('wizard.shareholders');
  const tp = useTranslations('wizard.person');
  const w = useWizard();
  const rules = w.catalog.rules;
  const legalForm = w.catalog.legalForms.find((l) => l.id === w.app.data.package?.legalFormId);
  const initial = w.app.data.people ?? [];
  const [people, setPeople] = useState<Person[]>(initial.some((p) => p.roles.includes('SHAREHOLDER')) ? initial : [...initial, blank()]);
  const [open, setOpen] = useState<Set<string>>(() => new Set(people.filter((p) => p.roles.includes('SHAREHOLDER')).slice(0, 1).map((p) => p.key)));
  const [existing, setExisting] = useState<Record<string, boolean>>({});
  const [local, setLocal] = useState<Record<string, Record<string, string>>>({});
  const known = useQuery({ queryKey: ['known-people'], queryFn: () => api<KnownPerson[]>('/portal/people/known'), staleTime: 60_000 });

  const holders = people.map((p, i) => ({ p, i })).filter(({ p }) => p.roles.includes('SHAREHOLDER'));
  const total = holders.reduce((s, { p }) => s + (p.sharePercent ?? 0), 0);
  const max = legalForm?.maxShareholders ?? 30;

  const update = (key: string, fn: (p: Person) => Person) => setPeople((list) => list.map((p) => (p.key === key ? fn(p) : p)));
  const toggle = (key: string) => setOpen((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  /** Removes the shareholder; someone who also manages or directs keeps those roles. */
  const remove = (key: string) => setPeople((list) => list.flatMap((p) => {
    if (p.key !== key) return p.throughKey === key ? [{ ...p, throughKey: undefined }] : [p];
    const roles = p.roles.filter((r) => r !== 'SHAREHOLDER');
    return roles.length ? [{ ...p, roles, sharePercent: undefined }] : [];
  }));
  const setCount = (n: number) => {
    if (!Number.isInteger(n) || n < 1 || n > max) return;
    if (n > holders.length) {
      const extra = Array.from({ length: n - holders.length }, blank);
      setPeople((list) => [...list, ...extra]);
      setOpen((s) => new Set([...s, extra[0].key]));
    } else holders.slice(n).forEach(({ p }) => remove(p.key));
  };
  const pick = (key: string, k: KnownPerson | undefined) => update(key, (p) => (k ? { ...k, key: p.key, roles: p.roles, sharePercent: p.sharePercent } : { key: p.key, kind: p.kind, roles: p.roles, sharePercent: p.sharePercent }));

  const submit = (exit: boolean) => {
    const found: Record<string, Record<string, string>> = {};
    for (const { p } of holders) {
      const e = missingFields(p, tp, rules.passportSpecialPageRequired, rules.immigrationQuestions);
      if (!p.sharePercent || p.sharePercent <= 0) e.sharePercent = t('shareNeeded');
      if (Object.keys(e).length) found[p.key] = e;
    }
    setLocal(found);
    if (!exit && Object.keys(found).length) {
      setOpen(new Set(Object.keys(found)));
      return;
    }
    const clean = people.map((p) => ({ ...p, passportNumber: p.passportNumber?.replace(/\s+/g, '').toUpperCase() || undefined }));
    void w.save({ people: clean }, { exit });
  };

  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <StepErrors keys={['_', 'people', 'shares']} />
      <Fields className="min-w-0 space-y-8">
        <Section n={1} title={t('countTitle')} hint={legalForm ? t('countHint', { min: legalForm.minShareholders, max }) : undefined}>
          <Field label={t('count')} htmlFor="sh-count" className="max-w-56">
            <Input id="sh-count" type="number" min={1} max={max} value={holders.length} onChange={(e) => setCount(Number(e.target.value))} />
          </Field>
          <InfoNote>{t('countNote')}</InfoNote>
        </Section>

        <Section n={2} title={t('listTitle')} hint={t('listHint')}>
          <div className="space-y-3">
            {holders.map(({ p, i }, n) => {
              const errs = { ...errorsOf(w.errors, i), ...local[p.key] };
              const isOpen = open.has(p.key);
              const bad = Object.keys(errs).length > 0;
              const usable = (known.data ?? []).filter((k) => k.kind === p.kind);
              return (
                <div key={p.key} className={cn('rounded-xl border', bad && 'border-2 border-destructive')}>
                  <div className="flex items-center gap-3 px-4 py-3">
                    <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-start" aria-expanded={isOpen} onClick={() => toggle(p.key)}>
                      {p.kind === 'CORPORATE' ? <Building2 className="size-4 shrink-0" /> : <UserRound className="size-4 shrink-0" />}
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">{t('holder', { n: n + 1 })}</span>
                        <span className="block truncate text-xs text-muted-foreground">{[personName(p) || t('noName'), p.sharePercent ? `${p.sharePercent}%` : null].filter(Boolean).join(' · ')}</span>
                      </span>
                      <ChevronDown className={cn('ms-auto size-4 shrink-0 transition-transform', isOpen && 'rotate-180')} />
                    </button>
                    <Button type="button" variant="ghost" size="sm" disabled={holders.length <= 1} onClick={() => remove(p.key)} aria-label={t('remove', { n: n + 1 })}>
                      <Trash2 />{t('delete')}
                    </Button>
                  </div>
                  {bad && !isOpen ? <p className="px-4 pb-3 text-xs font-semibold text-destructive">{t('hasProblems')}</p> : null}
                  {isOpen ? (
                    <div className="space-y-6 border-t px-4 py-5">
                      {usable.length ? (
                        <div className="space-y-3">
                          <InlineYesNo name={`${p.key}-existing`} label={t('existing')} value={existing[p.key] ?? false} onChange={(v) => { setExisting((x) => ({ ...x, [p.key]: v })); if (!v) pick(p.key, undefined); }} />
                          {existing[p.key] ? (
                            <Field label={t('choosePerson')} htmlFor={`${p.key}-known`} hint={t('choosePersonHint')}>
                              <NativeSelect id={`${p.key}-known`} defaultValue="" onChange={(e) => pick(p.key, usable[Number(e.target.value)])}>
                                <option value="" disabled>{tp('choose')}</option>
                                {usable.map((k, j) => <option key={j} value={j}>{personName(k as Person)}{k.email ? ` · ${k.email}` : ''}</option>)}
                              </NativeSelect>
                            </Field>
                          ) : null}
                        </div>
                      ) : null}
                      <ChoiceCards
                        label={t('kind')} columns={2} value={p.kind} invalid={!!errs.kind}
                        onChange={(kind) => update(p.key, (x) => ({ key: x.key, roles: x.roles, sharePercent: x.sharePercent, kind }))}
                        options={[
                          { value: 'INDIVIDUAL', title: t('individual'), body: t('individualBody'), icon: <UserRound className="size-5" /> },
                          { value: 'CORPORATE', title: t('corporate'), body: legalForm?.corporateShareholders === false ? t('noCorporate') : t('corporateBody'), icon: <Building2 className="size-5" />, disabled: legalForm?.corporateShareholders === false },
                        ]}
                      />
                      {errs.kind ? <p className="text-xs font-semibold text-destructive">{errs.kind}</p> : null}
                      <PersonFields
                        person={p} prefix={p.key} countries={w.countries} errors={errs}
                        specialPageRequired={rules.passportSpecialPageRequired} immigrationQuestions={rules.immigrationQuestions}
                        onChange={(x) => update(p.key, () => x)}
                      />
                      <Field label={t('share')} htmlFor={`${p.key}-share`} error={errs.sharePercent} className="max-w-40">
                        <div className="flex items-center gap-2">
                          <Input
                            id={`${p.key}-share`} type="number" inputMode="decimal" min={0} max={100} step="0.01" className="text-end" value={p.sharePercent ?? ''} aria-invalid={!!errs.sharePercent}
                            onChange={(e) => update(p.key, (x) => ({ ...x, sharePercent: e.target.value === '' ? undefined : Number(e.target.value) }))}
                          />%
                        </div>
                      </Field>
                      {errs.roles ? <p className="text-xs font-semibold text-destructive">{errs.roles}</p> : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button type="button" variant="outline" disabled={holders.length >= max} onClick={() => setCount(holders.length + 1)}><Plus />{t('add')}</Button>
            <p className={cn('text-sm tabular-nums', Math.abs(total - 100) > 0.001 ? 'font-semibold text-destructive' : 'text-muted-foreground')}>{t('total', { total: Math.round(total * 100) / 100 })}</p>
          </div>
        </Section>
      </Fields>
      <StepFooter onSave={submit} />
    </form>
  );
}
