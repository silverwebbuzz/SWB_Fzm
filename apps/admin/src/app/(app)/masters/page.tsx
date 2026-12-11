'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Database, FileText, Lock, Mail, MessageCircle, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { toCode } from '@/components/config/create-dialog';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError } from '@/lib/api';
import { MASTER_SECTIONS, type MasterSection, type MasterType } from '@/lib/types';

function NewTypeDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations('masters');
  const tc = useTranslations('config');
  const router = useRouter();
  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [key, setKey] = useState('');
  const [section, setSection] = useState<MasterSection>('OTHER');
  const [touched, setTouched] = useState(false);
  const create = useMutation({
    mutationFn: () => api<MasterType>('/masters/types', { method: 'POST', json: { key, name, nameAr: nameAr || undefined, section, fields: [] } }),
    onSuccess: (m) => { onOpenChange(false); router.push(`/masters/${m.key}?tab=fields`); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tc('error')),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('newType')}</DialogTitle><DialogDescription>{t('newTypeHint')}</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <Field label={tc('name')} htmlFor="mt-name"><Input id="mt-name" required minLength={2} value={name} onChange={(e) => { setName(e.target.value); if (!touched) setKey(toCode(e.target.value).slice(0, 40)); }} /></Field>
          <Field label={tc('nameAr')} htmlFor="mt-name-ar"><Input id="mt-name-ar" dir="rtl" value={nameAr} onChange={(e) => setNameAr(e.target.value)} /></Field>
          <Field label={t('key')} htmlFor="mt-key" hint={t('keyHint')}><Input id="mt-key" dir="ltr" className="font-mono" required pattern="[a-z][a-z0-9_]{1,39}" value={key} onChange={(e) => { setKey(e.target.value); setTouched(true); }} /></Field>
          <Field label={t('sectionLabel')}>
            <Select value={section} onValueChange={(v) => setSection(v as MasterSection)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{MASTER_SECTIONS.map((s) => <SelectItem key={s} value={s}>{t(`section.${s}`)}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{tc('cancel')}</Button>
            <Button type="submit" disabled={create.isPending}>{tc('create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Tile({ href, title, description, count, locked, icon: Icon }: { href: string; title: string; description?: string | null; count?: string; locked?: boolean; icon?: React.ComponentType<{ className?: string }> }) {
  return (
    <Link href={href} className="group flex items-start justify-between gap-3 rounded-lg border bg-card px-4 py-3 outline-none transition-colors hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-medium">{Icon ? <Icon className="size-3.5" /> : null}{title}{locked ? <Lock className="size-3 text-muted-foreground" /> : null}</p>
        {description ? <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{description}</p> : null}
      </div>
      {count !== undefined ? <span className="shrink-0 text-sm tabular-nums text-muted-foreground group-hover:text-foreground">{count}</span> : null}
    </Link>
  );
}

export default function MastersPage() {
  const t = useTranslations('masters');
  const can = useCan();
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');
  const types = useQuery({ queryKey: ['master-types'], queryFn: () => api<MasterType[]>('/masters/types') });
  const needle = q.trim().toLowerCase();
  const match = (m: MasterType) => !needle || [m.name, m.nameAr ?? '', m.key, m.description ?? ''].some((x) => x.toLowerCase().includes(needle));
  const sections = MASTER_SECTIONS.map((s) => ({ key: s, items: (types.data ?? []).filter((m) => (m.section ?? 'OTHER') === s && match(m)).sort((a, b) => Number(b.isSystem) - Number(a.isSystem) || a.name.localeCompare(b.name)) })).filter((s) => s.items.length);
  const templates = [
    { channel: 'DOCUMENT', icon: FileText }, { channel: 'EMAIL', icon: Mail }, { channel: 'WHATSAPP', icon: MessageCircle },
  ].filter((x) => !needle || t(`tpl.${x.channel}`).toLowerCase().includes(needle) || 'template'.includes(needle));
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} actions={can('masters.manage') ? <Button onClick={() => setCreating(true)}><Plus />{t('newType')}</Button> : null} />
      <div className="relative mb-6 max-w-md">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="ps-9" placeholder={t('searchTypes')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('searchTypes')} />
      </div>
      {types.isPending ? <Skeleton className="h-64 w-full" /> : (
        <div className="columns-1 gap-6 lg:columns-2 2xl:columns-3">
          {sections.map((s) => (
            <section key={s.key} className="mb-6 break-inside-avoid">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t(`section.${s.key}`)}</h2>
              <div className="space-y-2">
                {s.items.map((m) => <Tile key={m.key} href={`/masters/${m.key}`} title={m.name} description={m.description} count={String(m.itemCount ?? 0)} locked={m.isSystem} />)}
              </div>
            </section>
          ))}
          {templates.length && can('templates.view') ? (
            <section className="mb-6 break-inside-avoid">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('section.TEMPLATES')}</h2>
              <div className="space-y-2">{templates.map((x) => <Tile key={x.channel} href={`/templates?channel=${x.channel}`} title={t(`tpl.${x.channel}`)} description={t('tplHint')} icon={x.icon} />)}</div>
            </section>
          ) : null}
        </div>
      )}
      {!types.isPending && !sections.length && !templates.length ? <Card><EmptyState icon={Database} title={t('noMatch')} /></Card> : null}
      <NewTypeDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}
