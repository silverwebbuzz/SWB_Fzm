'use client';
import { Building2, Pencil, Trash2, UserPlus, UserRound } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { localName } from '@/lib/format';
import type { Person, PersonRole } from '@/lib/types';
import { cn } from '@/lib/utils';
import { newKey, useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';
import { PersonDialog } from './person-dialog';

type Focus = 'shareholders' | 'manager' | 'directors' | 'ubo';
const ROLE: Record<Focus, PersonRole> = { shareholders: 'SHAREHOLDER', manager: 'MANAGER', directors: 'DIRECTOR', ubo: 'UBO' };
const TOP_LEVEL = ['_', 'people', 'shares', 'manager', 'directors', 'ubo'];

export const personName = (p: Person) => (p.kind === 'CORPORATE' ? p.corporateName ?? '' : `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim());

/**
 * One list of people is shared by the four steps: someone added as a shareholder can be ticked as manager,
 * director or beneficial owner later without typing their details again.
 */
export function PeopleStep({ focus }: { focus: Focus }) {
  const t = useTranslations('wizard.people');
  const tr = useTranslations('roles');
  const w = useWizard();
  const locale = useLocale();
  const role = ROLE[focus];
  const [people, setPeople] = useState<Person[]>(w.app.data.people ?? []);
  const [editing, setEditing] = useState<{ index: number | null; person: Person } | null>(null);
  const legalForm = w.catalog.legalForms.find((l) => l.id === w.app.data.company?.legalFormId);
  const corporates = people.filter((p) => p.kind === 'CORPORATE' && p.roles.includes('SHAREHOLDER'));
  const eligible = people.map((p, i) => ({ p, i })).filter(({ p }) => focus === 'shareholders' || p.kind === 'INDIVIDUAL');
  const shareTotal = people.filter((p) => p.roles.includes('SHAREHOLDER')).reduce((s, p) => s + (p.sharePercent ?? 0), 0);
  const country = (id?: string) => localName(locale, w.countries.find((c) => c.id === id));

  const update = (i: number, fn: (p: Person) => Person) => setPeople((list) => list.map((p, j) => (j === i ? fn(p) : p)));
  const toggle = (i: number, on: boolean) => {
    setPeople((list) => list.map((p, j) => {
      if (focus === 'manager') {
        // Exactly one manager: choosing one clears the others.
        const roles = p.roles.filter((r) => r !== 'MANAGER');
        return { ...p, roles: j === i && on ? [...roles, 'MANAGER'] : roles };
      }
      if (j !== i) return p;
      const roles = on ? [...new Set([...p.roles, role])] : p.roles.filter((r) => r !== role);
      return { ...p, roles, sharePercent: role === 'SHAREHOLDER' && !on ? undefined : p.sharePercent, throughKey: role === 'UBO' && !on ? undefined : p.throughKey };
    }));
  };
  const removePerson = (i: number) => {
    const key = people[i].key;
    setPeople((list) => list.filter((_, j) => j !== i).map((p) => (p.throughKey === key ? { ...p, throughKey: undefined } : p)));
  };
  const add = (kind: Person['kind']) => setEditing({ index: null, person: { key: newKey(), kind, roles: [role] } });
  const errorsOf = (i: number) => Object.fromEntries(Object.entries(w.errors).filter(([k]) => k.startsWith(`people.${i}.`)).map(([k, v]) => [k.slice(`people.${i}.`.length), v]));

  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <StepErrors keys={TOP_LEVEL} />
      <p className="mb-5 rounded-xl border px-5 py-4 text-sm text-muted-foreground">{t(`intro.${focus}`)}</p>
      <Fields>
        {eligible.length ? (
          <ul className="divide-y rounded-xl border">
            {eligible.map(({ p, i }) => {
              const on = p.roles.includes(role);
              const errs = errorsOf(i);
              const others = p.roles.filter((r) => r !== role);
              return (
                <li key={p.key} className={cn('px-4 py-3', Object.keys(errs).length && 'bg-muted/40')}>
                  <div className="flex flex-wrap items-center gap-3">
                    {focus === 'manager' ? (
                      <input type="radio" name="manager" checked={on} onChange={() => toggle(i, true)} aria-label={t('choose', { name: personName(p) })} className="size-4 accent-foreground" />
                    ) : (
                      <Checkbox checked={on} onCheckedChange={(v) => toggle(i, v === true)} aria-label={t('choose', { name: personName(p) })} />
                    )}
                    {p.kind === 'CORPORATE' ? <Building2 className="size-4 text-muted-foreground" /> : <UserRound className="size-4 text-muted-foreground" />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{personName(p) || t('unnamed')}</span>
                      <span className="block text-xs text-muted-foreground">{[country(p.countryId), p.email].filter(Boolean).join(' · ')}</span>
                    </span>
                    {others.map((r) => <Badge key={r} variant="muted">{tr(r)}</Badge>)}
                    {focus === 'shareholders' && on ? (
                      <label className="flex items-center gap-2 text-sm">
                        <span className="sr-only">{t('share')}</span>
                        <Input
                          type="number" inputMode="decimal" min={0} max={100} step="0.01" className="h-8 w-24 text-end"
                          value={p.sharePercent ?? ''} aria-invalid={!!errs.sharePercent}
                          onChange={(e) => update(i, (x) => ({ ...x, sharePercent: e.target.value === '' ? undefined : Number(e.target.value) }))}
                        />
                        %
                      </label>
                    ) : null}
                    {focus === 'ubo' && on && corporates.length ? (
                      <NativeSelect className="h-8 w-auto" value={p.throughKey ?? ''} aria-label={t('through')} onChange={(e) => update(i, (x) => ({ ...x, throughKey: e.target.value || undefined }))}>
                        <option value="">{t('direct')}</option>
                        {corporates.map((c) => <option key={c.key} value={c.key}>{t('via', { name: personName(c) })}</option>)}
                      </NativeSelect>
                    ) : null}
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={t('edit', { name: personName(p) })} onClick={() => setEditing({ index: i, person: p })}><Pencil /></Button>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={t('remove', { name: personName(p) })} onClick={() => removePerson(i)}><Trash2 /></Button>
                  </div>
                  {Object.keys(errs).length ? (
                    <ul className="mt-2 list-disc space-y-0.5 ps-12 text-xs font-semibold">
                      {Object.entries(errs).map(([k, m]) => <li key={k}>{m}</li>)}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{t('empty')}</p>}

        {focus === 'shareholders' ? (
          <p className={cn('text-sm tabular-nums', Math.abs(shareTotal - 100) > 0.001 ? 'font-semibold' : 'text-muted-foreground')}>{t('total', { total: Math.round(shareTotal * 100) / 100 })}</p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => add('INDIVIDUAL')}><UserPlus />{t(`add.${focus}`)}</Button>
          {focus === 'shareholders' && legalForm?.corporateShareholders !== false ? (
            <Button type="button" variant="outline" onClick={() => add('CORPORATE')}><Building2 />{t('addCorporate')}</Button>
          ) : null}
        </div>
      </Fields>

      {editing ? (
        <PersonDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          person={editing.person}
          countries={w.countries}
          serverErrors={editing.index === null ? {} : errorsOf(editing.index)}
          onSave={(p) => setPeople((list) => {
            if (editing.index !== null) return list.map((x, j) => (j === editing.index ? p : x));
            // A new manager replaces the current one.
            const rest = focus === 'manager' ? list.map((x) => ({ ...x, roles: x.roles.filter((r) => r !== 'MANAGER') })) : list;
            return [...rest, p];
          })}
        />
      ) : null}
      <StepFooter onSave={(exit) => void w.save({ people }, { exit })} />
    </form>
  );
}
