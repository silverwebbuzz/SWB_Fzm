'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Database, Lock, Plus } from 'lucide-react';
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import type { MasterType } from '@/lib/types';

function NewTypeDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations('masters');
  const tc = useTranslations('config');
  const router = useRouter();
  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [key, setKey] = useState('');
  const [touched, setTouched] = useState(false);
  const create = useMutation({
    mutationFn: () => api<MasterType>('/masters/types', { method: 'POST', json: { key, name, nameAr: nameAr || undefined, fields: [] } }),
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
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{tc('cancel')}</Button>
            <Button type="submit" disabled={create.isPending}>{tc('create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function MastersPage() {
  const t = useTranslations('masters');
  const can = useCan();
  const [creating, setCreating] = useState(false);
  const types = useQuery({ queryKey: ['master-types'], queryFn: () => api<MasterType[]>('/masters/types') });
  const groups = [
    { title: t('builtIn'), items: (types.data ?? []).filter((m) => m.isSystem) },
    { title: t('custom'), items: (types.data ?? []).filter((m) => !m.isSystem) },
  ];
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} actions={can('masters.manage') ? <Button onClick={() => setCreating(true)}><Plus />{t('newType')}</Button> : null} />
      {types.isPending ? <Skeleton className="h-64 w-full" /> : groups.map((g) => (
        <section key={g.title} className="mb-8">
          <h2 className="mb-3 text-sm font-semibold text-muted-foreground">{g.title}</h2>
          {g.items.length ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {g.items.map((m) => (
                <Link key={m.key} href={`/masters/${m.key}`} className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Card className="h-full transition-colors hover:border-foreground">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">{m.name}{m.isSystem ? <Lock className="size-3.5 text-muted-foreground" aria-label={t('builtIn')} /> : null}</CardTitle>
                      <CardDescription className="line-clamp-2">{m.description ?? <span className="font-mono">{m.key}</span>}</CardDescription>
                    </CardHeader>
                    <CardContent className="flex items-baseline justify-between text-sm">
                      <span><span className="text-2xl font-semibold tabular-nums">{m.itemCount ?? 0}</span> <span className="text-muted-foreground">{t('items')}</span></span>
                      <span className="text-xs text-muted-foreground">{t('fieldCount', { n: m.fields.length })}</span>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          ) : <Card><EmptyState icon={Database} title={t('noCustom')} description={t('noCustomHint')} /></Card>}
        </section>
      ))}
      <NewTypeDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}
