'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus, Search, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Field } from '@/components/common/field';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { api, qs } from '@/lib/api';
import { localName, useFormat } from '@/lib/format';
import type { Activity, Page } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';
import { useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';

type ActivityPage = Page<Activity> & { categories: { id: string; name: string; nameAr: string | null }[] };

export function ActivitiesStep() {
  const t = useTranslations('wizard.activities');
  const w = useWizard();
  const locale = useLocale();
  const { aed } = useFormat();
  const pkg = w.catalog.packages.find((p) => p.id === w.app.data.package?.packageId);
  const extraFee = w.catalog.fees.find((f) => f.code === 'EXTRA_ACTIVITY');
  const [ids, setIds] = useState<string[]>(w.app.data.activities?.activityIds ?? []);
  const [primary, setPrimary] = useState(w.app.data.activities?.primaryActivityId ?? '');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const term = useDebounced(search);

  const results = useQuery({
    queryKey: ['activities', term, category, page],
    queryFn: () => api<ActivityPage>(`/portal/lookups/activities${qs({ search: term, categoryId: category, page, pageSize: 20 })}`),
    placeholderData: keepPreviousData,
  });
  const chosen = useQuery({
    queryKey: ['activities', 'ids', ids.join(',')],
    queryFn: () => api<ActivityPage>(`/portal/lookups/activities${qs({ ids: ids.join(','), pageSize: 50 })}`),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
  });
  const chosenList = ids.map((id) => chosen.data?.items.find((a) => a.id === id) ?? results.data?.items.find((a) => a.id === id)).filter((a): a is Activity => !!a);
  const extra = pkg ? Math.max(0, ids.length - pkg.includedActivities) : 0;

  const add = (a: Activity) => {
    if (ids.includes(a.id) || ids.length >= 10) return;
    setIds([...ids, a.id]);
    if (!primary) setPrimary(a.id);
  };
  const remove = (id: string) => {
    const next = ids.filter((x) => x !== id);
    setIds(next);
    if (primary === id) setPrimary(next[0] ?? '');
  };

  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <StepErrors />
      <Fields>
        <div className="rounded-xl border">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <p className="text-sm font-semibold">{t('chosen', { count: ids.length })}</p>
            {pkg ? <p className="text-xs text-muted-foreground">{t('included', { count: pkg.includedActivities })}{extraFee ? ` · ${t('extraFee', { amount: aed(extraFee.amount) })}` : ''}</p> : null}
          </div>
          {chosenList.length ? (
            <ul className="divide-y">
              {chosenList.map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-4 py-2.5">
                  <input type="radio" name="primary" checked={primary === a.id} onChange={() => setPrimary(a.id)} aria-label={t('makePrimary', { name: a.name })} className="size-4 accent-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{localName(locale, a)}</span>
                    <span className="block text-xs text-muted-foreground">{a.code}{a.approval ? ` · ${t('approval', { authority: a.approval })}` : ''}</span>
                  </span>
                  {primary === a.id ? <Badge>{t('primary')}</Badge> : null}
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={t('remove', { name: a.name })} onClick={() => remove(a.id)}><X /></Button>
                </li>
              ))}
            </ul>
          ) : <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t('none')}</p>}
          {extra > 0 ? <p className="border-t px-4 py-2.5 text-sm">{t('extraCount', { count: extra })}</p> : null}
        </div>
        {w.errors.activityIds || w.errors.primaryActivityId ? <p className="text-xs font-semibold">{w.errors.activityIds ?? w.errors.primaryActivityId}</p> : null}

        <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
          <Field label={t('search')} htmlFor="act-search">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="act-search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('searchPlaceholder')} className="ps-9" />
            </div>
          </Field>
          <Field label={t('category')} htmlFor="act-cat">
            <NativeSelect id="act-cat" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
              <option value="">{t('allCategories')}</option>
              {results.data?.categories.map((c) => <option key={c.id} value={c.id}>{localName(locale, c)}</option>)}
            </NativeSelect>
          </Field>
        </div>
        <ul className="divide-y rounded-xl border">
          {results.data?.items.map((a) => {
            const wrongType = !!pkg?.licenceType && !!a.licenceType && a.licenceType !== pkg.licenceType;
            const picked = ids.includes(a.id);
            return (
              <li key={a.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{localName(locale, a)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {a.code}{a.category ? ` · ${localName(locale, a.category)}` : ''}{a.approval ? ` · ${t('approval', { authority: a.approval })}` : ''}{wrongType ? ` · ${t('wrongType', { type: (a.licenceType ?? '').toLowerCase() })}` : ''}
                  </span>
                </span>
                <Button type="button" variant={picked ? 'secondary' : 'outline'} size="sm" disabled={picked || wrongType || ids.length >= 10} onClick={() => add(a)}>
                  {picked ? t('added') : <><Plus />{t('add')}</>}
                </Button>
              </li>
            );
          })}
          {results.data && !results.data.items.length ? <li className="px-4 py-6 text-center text-sm text-muted-foreground">{t('noResults')}</li> : null}
        </ul>
        {results.data && results.data.total > results.data.pageSize ? (
          <div className="flex items-center justify-end gap-2 text-sm">
            <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('prev')}</Button>
            <span className="tabular-nums text-muted-foreground">{page} / {Math.ceil(results.data.total / results.data.pageSize)}</span>
            <Button type="button" variant="outline" size="sm" disabled={page * results.data.pageSize >= results.data.total} onClick={() => setPage(page + 1)}>{t('next')}</Button>
          </div>
        ) : null}
      </Fields>
      <StepFooter onSave={(exit) => void w.save({ activityIds: ids, primaryActivityId: primary }, { exit })} />
    </form>
  );
}
