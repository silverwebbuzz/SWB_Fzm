'use client';
import { Pencil, Trash2, UserPlus, UserRound } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { NativeSelect } from '@/components/ui/native-select';
import { localName } from '@/lib/format';
import type { Person, PersonRole } from '@/lib/types';
import { cn } from '@/lib/utils';
import { newKey, useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';
import { InfoNote, Section } from '../ui';
import { PersonDialog } from './person-dialog';
import { errorsOf, personName } from './person-fields';

type Part = 'manager' | 'directors' | 'ubo';
const ROLE: Record<Part, PersonRole> = { manager: 'MANAGER', directors: 'DIRECTOR', ubo: 'UBO' };

/** Individual shareholders owning 25% or more are beneficial owners by law: tick them the first time. */
function withOwners(people: Person[], first: boolean) {
  if (!first) return people;
  return people.map((p) => (p.kind === 'INDIVIDUAL' && p.roles.includes('SHAREHOLDER') && (p.sharePercent ?? 0) >= 25 && !p.roles.includes('UBO') ? { ...p, roles: [...p.roles, 'UBO' as const] } : p));
}

/**
 * Step 5: the manager (exactly one), the directors and the ultimate beneficial owners. Anyone already added as a
 * shareholder can be ticked; others are added here.
 */
export function ManagersStep() {
  const t = useTranslations('wizard.managers');
  const tr = useTranslations('roles');
  const w = useWizard();
  const locale = useLocale();
  const [people, setPeople] = useState<Person[]>(() => withOwners(w.app.data.people ?? [], !w.app.completed.includes('managers')));
  const [editing, setEditing] = useState<{ person: Person; part: Part | null } | null>(null);
  const individuals = people.map((p, i) => ({ p, i })).filter(({ p }) => p.kind === 'INDIVIDUAL');
  const corporates = people.filter((p) => p.kind === 'CORPORATE' && p.roles.includes('SHAREHOLDER'));
  const country = (id?: string) => localName(locale, w.countries.find((c) => c.id === id));

  const toggle = (key: string, part: Part, on: boolean) => setPeople((list) => list.map((p) => {
    const role = ROLE[part];
    if (part === 'manager') {
      const roles = p.roles.filter((r) => r !== 'MANAGER');
      return { ...p, roles: p.key === key && on ? [...roles, 'MANAGER'] : roles };
    }
    if (p.key !== key) return p;
    return { ...p, roles: on ? [...new Set([...p.roles, role])] : p.roles.filter((r) => r !== role), throughKey: part === 'ubo' && !on ? undefined : p.throughKey };
  }));
  const remove = (key: string) => setPeople((list) => list.filter((p) => p.key !== key));
  const saveDialog = (p: Person, part: Part | null) => setPeople((list) => {
    if (list.some((x) => x.key === p.key)) return list.map((x) => (x.key === p.key ? p : x));
    const rest = part === 'manager' ? list.map((x) => ({ ...x, roles: x.roles.filter((r) => r !== 'MANAGER') })) : list;
    return [...rest, p];
  });

  const list = (part: Part) => (
    <>
      {individuals.length ? (
        <ul className="divide-y rounded-xl border">
          {individuals.map(({ p, i }) => {
            const on = p.roles.includes(ROLE[part]);
            const errs = errorsOf(w.errors, i);
            const others = p.roles.filter((r) => r !== ROLE[part]);
            const label = t('choose', { name: personName(p) || t('noName') });
            return (
              <li key={p.key} className={cn('px-4 py-3', Object.keys(errs).length && 'bg-muted/40')}>
                <div className="flex flex-wrap items-center gap-3">
                  {part === 'manager'
                    ? <input type="radio" name="manager" checked={on} onChange={() => toggle(p.key, part, true)} aria-label={label} className="size-4 accent-foreground" />
                    : <Checkbox checked={on} onCheckedChange={(v) => toggle(p.key, part, v === true)} aria-label={label} />}
                  <UserRound className="size-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{personName(p) || t('noName')}</span>
                    <span className="block text-xs text-muted-foreground">{[country(p.countryId), p.email].filter(Boolean).join(' · ')}</span>
                  </span>
                  {others.map((r) => <Badge key={r} variant="muted">{tr(r)}</Badge>)}
                  {part === 'ubo' && on && corporates.length ? (
                    <NativeSelect className="h-8 w-auto" value={p.throughKey ?? ''} aria-label={t('through')} onChange={(e) => setPeople((l) => l.map((x) => (x.key === p.key ? { ...x, throughKey: e.target.value || undefined } : x)))}>
                      <option value="">{t('direct')}</option>
                      {corporates.map((c) => <option key={c.key} value={c.key}>{t('via', { name: personName(c) })}</option>)}
                    </NativeSelect>
                  ) : null}
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={t('edit', { name: personName(p) })} onClick={() => setEditing({ person: p, part: null })}><Pencil /></Button>
                  {!p.roles.includes('SHAREHOLDER') ? (
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={t('remove', { name: personName(p) })} onClick={() => remove(p.key)}><Trash2 /></Button>
                  ) : null}
                </div>
                {Object.keys(errs).length ? (
                  <ul className="mt-2 list-disc space-y-0.5 ps-12 text-xs font-semibold text-destructive">
                    {Object.entries(errs).map(([k, m]) => <li key={k}>{m}</li>)}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{t('empty')}</p>}
      <Button type="button" variant="outline" onClick={() => setEditing({ person: { key: newKey(), kind: 'INDIVIDUAL', roles: [ROLE[part]] }, part })}>
        <UserPlus />{t(`add.${part}`)}
      </Button>
    </>
  );

  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <StepErrors keys={['_', 'people']} />
      <Fields className="min-w-0 space-y-8">
        <Section n={1} title={t('managerTitle')} hint={t('managerHint')} error={w.errors.manager}>{list('manager')}</Section>
        <Section n={2} title={t('directorsTitle')} hint={t('directorsHint')} error={w.errors.directors}>{list('directors')}</Section>
        <Section n={3} title={t('uboTitle')} hint={t('uboHint')} error={w.errors.ubo}>
          <InfoNote>{corporates.length ? t('uboNoteCorporate') : t('uboNote')}</InfoNote>
          {list('ubo')}
        </Section>
      </Fields>
      {editing ? (
        <PersonDialog
          person={editing.person} countries={w.countries} rules={w.catalog.rules}
          serverErrors={(() => { const i = people.findIndex((p) => p.key === editing.person.key); return i < 0 ? {} : errorsOf(w.errors, i); })()}
          onClose={() => setEditing(null)} onSave={(p) => saveDialog(p, editing.part)}
        />
      ) : null}
      <StepFooter onSave={(exit) => void w.save({ people }, { exit })} />
    </form>
  );
}
