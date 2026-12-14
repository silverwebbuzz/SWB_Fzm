'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronDown, Search, SearchX, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Field } from '@/components/common/field';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Input, Textarea } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { api, qs } from '@/lib/api';
import { localName, useFormat } from '@/lib/format';
import type { Activity, Named, Page } from '@/lib/types';
import { FUNDS, TURNOVER } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';
import { cn } from '@/lib/utils';
import { useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';
import { InfoNote, Section } from '../ui';

type ActivityPage = Page<Activity> & { categories: Named[] };

/** Activities grouped under their division ("62 - Computer programming ..."), each group folding open and shut. */
function Groups({ items, picked, onToggle, blocked }: { items: Activity[]; picked: string[]; onToggle: (a: Activity, on: boolean) => void; blocked: (a: Activity) => string | null }) {
  const t = useTranslations('wizard.activities');
  const locale = useLocale();
  const [closed, setClosed] = useState<string[]>([]);
  const groups = useMemo(() => {
    const m = new Map<string, { division: Named | null; items: Activity[] }>();
    for (const a of items) {
      const k = a.division?.id ?? '-';
      if (!m.has(k)) m.set(k, { division: a.division, items: [] });
      m.get(k)!.items.push(a);
    }
    return [...m.entries()];
  }, [items]);
  return (
    <div className="space-y-3">
      {groups.map(([k, g]) => {
        const open = !closed.includes(k);
        return (
          <div key={k} className="rounded-xl border">
            <button type="button" aria-expanded={open} onClick={() => setClosed(open ? [...closed, k] : closed.filter((x) => x !== k))} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start text-sm font-semibold">
              <span>{g.division ? `${g.division.code ? `${g.division.code} - ` : ''}${localName(locale, g.division)}` : t('otherGroup')}</span>
              <ChevronDown className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')} />
            </button>
            {open ? (
              <ul className="divide-y border-t">
                {g.items.map((a) => {
                  const why = blocked(a);
                  const on = picked.includes(a.id);
                  return (
                    <li key={a.id}>
                      <label className={cn('flex items-start gap-3 px-4 py-3', why && !on ? 'cursor-not-allowed text-muted-foreground' : 'cursor-pointer hover:bg-muted/40')}>
                        <Checkbox className="mt-0.5" checked={on} disabled={!!why && !on} onCheckedChange={(v) => onToggle(a, v === true)} />
                        <span className="min-w-0 flex-1 text-sm">
                          <span className={cn('block', on && 'font-semibold')}>{a.code} - {localName(locale, a)}</span>
                          {a.description ? <span className="mt-0.5 block text-xs text-muted-foreground">{a.description}</span> : null}
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {[a.approval ? t('approval', { authority: a.approval }) : null, why].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** Step 2: choose the activities (browse by sector or search), the main one, and describe the business. */
export function ActivitiesStep() {
  const t = useTranslations('wizard.activities');
  const tb = useTranslations('wizard.business');
  const w = useWizard();
  const locale = useLocale();
  const { aed } = useFormat();
  const rules = w.catalog.rules;
  const a0 = w.app.data.activities;
  const pkg = w.catalog.packages.find((p) => p.id === w.app.data.package?.packageId);
  const extraFee = w.catalog.fees.find((f) => f.code === 'EXTRA_ACTIVITY');
  const [method, setMethod] = useState<'GUIDED' | 'SEARCH'>(a0?.method ?? (rules.guidedActivitySelection ? 'GUIDED' : 'SEARCH'));
  const [ids, setIds] = useState<string[]>(a0?.activityIds ?? []);
  const [primary, setPrimary] = useState(a0?.primaryActivityId ?? '');
  const [known, setKnown] = useState<Activity[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState(a0?.description ?? '');
  const [turnover, setTurnover] = useState(a0?.turnover ?? '');
  const [funds, setFunds] = useState(a0?.sourceOfFunds ?? '');
  const [countryIds, setCountryIds] = useState<string[]>(a0?.countryIds ?? []);
  const [website, setWebsite] = useState(a0?.website ?? '');
  const term = useDebounced(search.trim());
  const e = w.errors;

  const cats = useQuery({ queryKey: ['activity-categories'], queryFn: () => api<ActivityPage>(`/portal/lookups/activities${qs({ pageSize: 1 })}`), staleTime: 5 * 60_000 });
  const tab = category || cats.data?.categories[0]?.id || '';
  const browse = useQuery({
    queryKey: ['activities', 'category', tab],
    queryFn: () => api<ActivityPage>(`/portal/lookups/activities${qs({ categoryId: tab, pageSize: 100 })}`),
    enabled: method === 'GUIDED' && !!tab, placeholderData: keepPreviousData,
  });
  const found = useQuery({
    queryKey: ['activities', 'search', term],
    queryFn: () => api<ActivityPage>(`/portal/lookups/activities${qs({ search: term, pageSize: 100 })}`),
    enabled: method === 'SEARCH' && term.length >= 2, placeholderData: keepPreviousData,
  });
  const chosen = useQuery({
    queryKey: ['activities', 'ids', (a0?.activityIds ?? []).join(',')],
    queryFn: () => api<ActivityPage>(`/portal/lookups/activities${qs({ ids: (a0?.activityIds ?? []).join(','), pageSize: 100 })}`),
    enabled: !!a0?.activityIds.length,
  });
  const byId = (id: string) => known.find((x) => x.id === id) ?? chosen.data?.items.find((x) => x.id === id) ?? browse.data?.items.find((x) => x.id === id) ?? found.data?.items.find((x) => x.id === id);
  const selected = ids.map(byId).filter((x): x is Activity => !!x);
  const extra = pkg ? Math.max(0, ids.length - pkg.includedActivities) : 0;

  const blocked = (a: Activity): string | null => {
    if (a.notOnline) return t('notOnline');
    if (pkg?.licenceType && a.licenceType && a.licenceType !== pkg.licenceType) return t('wrongType', { type: a.licenceType.toLowerCase() });
    if (ids.length >= rules.maxActivities && !ids.includes(a.id)) return t('max', { count: rules.maxActivities });
    return null;
  };
  const toggle = (a: Activity, on: boolean) => {
    if (on) {
      if (ids.includes(a.id) || blocked(a)) return;
      setKnown((k) => [...k.filter((x) => x.id !== a.id), a]);
      setIds([...ids, a.id]);
      if (!primary) setPrimary(a.id);
    } else {
      const next = ids.filter((x) => x !== a.id);
      setIds(next);
      if (primary === a.id) setPrimary(next[0] ?? '');
    }
  };
  const list = method === 'GUIDED' ? browse.data?.items : term.length >= 2 ? found.data?.items : undefined;

  const submit = (exit: boolean) => void w.save({
    method, activityIds: ids, primaryActivityId: primary || undefined, description: description.trim(), turnover: turnover || undefined,
    sourceOfFunds: funds || undefined, countryIds, website: website.trim() || undefined,
  }, { exit });

  return (
    <form onSubmit={(ev) => ev.preventDefault()}>
      <StepErrors keys={['_']} />
      <Fields className="min-w-0 space-y-8">
        <Section n={1} title={t('methodTitle')} hint={t('methodHint')} error={e.method}>
          {rules.guidedActivitySelection ? (
            <div role="radiogroup" aria-label={t('methodTitle')} className="space-y-3">
              {(['GUIDED', 'SEARCH'] as const).map((m) => (
                <label key={m} className="flex cursor-pointer items-start gap-3">
                  <input type="radio" name="method" checked={method === m} onChange={() => setMethod(m)} className="mt-1 size-4 accent-foreground" />
                  <span><span className="block text-sm font-medium">{t(`methods.${m}.title`)}</span><span className="block text-sm text-muted-foreground">{t(`methods.${m}.body`)}</span></span>
                </label>
              ))}
            </div>
          ) : null}
          {method === 'SEARCH' ? (
            <div className="relative max-w-2xl">
              <Search className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label={t('search')} value={search} onChange={(ev) => setSearch(ev.target.value)} placeholder={t('searchPlaceholder')} className="h-11 pe-9" />
            </div>
          ) : null}
        </Section>

        <Section n={2} title={t('listTitle')} hint={method === 'GUIDED' ? t('listHintGuided') : t('listHintSearch')}>
          {method === 'GUIDED' ? (
            <div role="tablist" aria-label={t('sectors')} className="flex gap-1 overflow-x-auto border-b">
              {cats.data?.categories.map((c) => (
                <button key={c.id} type="button" role="tab" aria-selected={tab === c.id} onClick={() => setCategory(c.id)}
                  className={cn('shrink-0 border-b-2 px-3 py-2 text-sm transition-colors', tab === c.id ? 'border-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground')}>
                  {localName(locale, c)}
                </button>
              ))}
            </div>
          ) : null}
          {list === undefined ? (
            method === 'SEARCH' ? <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{t('typeToSearch')}</p> : null
          ) : list.length ? (
            <Groups items={list} picked={ids} onToggle={toggle} blocked={blocked} />
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-8 text-sm text-muted-foreground"><SearchX className="size-6" />{t('noResults')}</div>
          )}
        </Section>

        <Section
          n={3} title={t('selectionsTitle')} hint={pkg ? `${t('included', { count: pkg.includedActivities })}${extraFee ? ` · ${t('extraFee', { amount: aed(extraFee.amount) })}` : ''}` : undefined}
          error={e.activityIds ?? e.primaryActivityId}
          action={ids.length ? <Button type="button" variant="outline" size="sm" onClick={() => { setIds([]); setPrimary(''); }}>{t('reset')}</Button> : null}
        >
          {selected.length ? (
            <ul className="divide-y rounded-xl border">
              {selected.map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-4 py-3">
                  <input type="radio" name="primary" checked={primary === a.id} onChange={() => setPrimary(a.id)} aria-label={t('makePrimary', { name: a.name })} className="size-4 accent-foreground" />
                  <span className="min-w-0 flex-1 text-sm font-semibold">{a.code} - {localName(locale, a)}</span>
                  {primary === a.id ? <Badge>{t('primary')}</Badge> : null}
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={t('remove', { name: a.name })} onClick={() => toggle(a, false)}><X /></Button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-8 text-sm text-muted-foreground"><SearchX className="size-6" />{t('none')}</div>
          )}
          {selected.length > 1 ? <p className="text-xs text-muted-foreground">{t('primaryHint')}</p> : null}
          {extra > 0 ? <p className="text-sm">{t('extraCount', { count: extra })}</p> : null}
          <InfoNote>
            <ul className="list-disc space-y-1 ps-4">
              <li>{t('note1')}</li>
              <li>{t('note2')}</li>
            </ul>
          </InfoNote>
        </Section>

        <Section n={4} title={tb('title')} hint={tb('hint')}>
          <Field label={tb('description')} htmlFor="b-desc" error={e.description} hint={tb('descriptionHint', { count: description.trim().length })}>
            <Textarea id="b-desc" rows={5} maxLength={2000} value={description} aria-invalid={!!e.description} onChange={(ev) => setDescription(ev.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tb('turnover')} htmlFor="b-turn" error={e.turnover && tb('chooseOne')}>
              <NativeSelect id="b-turn" value={turnover} aria-invalid={!!e.turnover} onChange={(ev) => setTurnover(ev.target.value)}>
                <option value="">{tb('choose')}</option>
                {TURNOVER.map((k) => <option key={k} value={k}>{tb(`turnovers.${k}`)}</option>)}
              </NativeSelect>
            </Field>
            <Field label={tb('funds')} htmlFor="b-funds" error={e.sourceOfFunds && tb('chooseOne')}>
              <NativeSelect id="b-funds" value={funds} aria-invalid={!!e.sourceOfFunds} onChange={(ev) => setFunds(ev.target.value)}>
                <option value="">{tb('choose')}</option>
                {FUNDS.map((k) => <option key={k} value={k}>{tb(`fundsList.${k}`)}</option>)}
              </NativeSelect>
            </Field>
          </div>
          <Field label={tb('countries')} htmlFor="b-country" error={e.countryIds} hint={tb('countriesHint')}>
            <NativeSelect id="b-country" value="" aria-invalid={!!e.countryIds} onChange={(ev) => ev.target.value && !countryIds.includes(ev.target.value) && setCountryIds([...countryIds, ev.target.value])}>
              <option value="">{tb('addCountry')}</option>
              {w.countries.filter((c) => !countryIds.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{localName(locale, c)}</option>)}
            </NativeSelect>
            {countryIds.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {countryIds.map((id) => (
                  <span key={id} className="inline-flex items-center gap-1 rounded-md border py-0.5 ps-2 pe-0.5 text-xs">
                    {localName(locale, w.countries.find((c) => c.id === id))}
                    <Button type="button" variant="ghost" size="icon-sm" className="size-5" aria-label={tb('removeCountry')} onClick={() => setCountryIds(countryIds.filter((x) => x !== id))}><X className="size-3" /></Button>
                  </span>
                ))}
              </div>
            ) : null}
          </Field>
          <Field label={tb('website')} htmlFor="b-web" error={e.website} hint={tb('optional')}>
            <Input id="b-web" type="url" value={website} placeholder="https://" onChange={(ev) => setWebsite(ev.target.value)} />
          </Field>
        </Section>
      </Fields>
      <StepFooter onSave={submit} />
    </form>
  );
}
