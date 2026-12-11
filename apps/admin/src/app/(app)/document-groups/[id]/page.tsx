'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { MasterPicker } from '@/components/common/master-picker';
import { PageHeader } from '@/components/common/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox, Skeleton } from '@/components/ui/controls';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import type { DocumentGroup, DocumentGroupItem } from '@/lib/types';

export default function DocumentGroupPage() {
  const t = useTranslations('docs');
  const tc = useTranslations('config');
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const can = useCan();
  const editable = can('services.manage');
  const group = useQuery({ queryKey: ['document-group', id], queryFn: () => api<DocumentGroup>(`/document-groups/${id}`) });
  const [meta, setMeta] = useState({ name: '', nameAr: '', description: '' });
  const [items, setItems] = useState<DocumentGroupItem[]>([]);
  const [dirty, setDirty] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const g = group.data;
    if (g && !dirty) { setMeta({ name: g.name, nameAr: g.nameAr ?? '', description: g.description ?? '' }); setItems(g.items); }
  }, [group.data, dirty]);

  const onError = (e: unknown) => toast.error(e instanceof ApiError ? e.message : tc('error'));
  const save = useMutation({
    mutationFn: () => api<DocumentGroup>(`/document-groups/${id}`, { method: 'PATCH', json: { ...meta, items: items.filter((i) => i.documentTypeId).map(({ documentTypeId, required, note }) => ({ documentTypeId, required, note: note || undefined })) } }),
    onSuccess: (g) => { toast.success(tc('saved')); setDirty(false); qc.setQueryData(['document-group', id], g); qc.invalidateQueries({ queryKey: ['document-groups'] }); },
    onError,
  });
  const remove = useMutation({ mutationFn: () => api(`/document-groups/${id}`, { method: 'DELETE' }), onSuccess: () => { toast.success(tc('deleted')); router.push('/document-groups'); }, onError: (e) => { setDeleting(false); onError(e); } });

  const g = group.data;
  if (!g) return <Skeleton className="h-64 w-full" />;
  const change = (next: DocumentGroupItem[]) => { setItems(next); setDirty(true); };
  const set = (i: number, patch: Partial<DocumentGroupItem>) => change(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) => { const n = [...items]; [n[i], n[i + d]] = [n[i + d], n[i]]; change(n); };
  const taken = items.map((i) => i.documentTypeId);

  return (
    <>
      <PageHeader back={{ href: '/document-groups', label: t('title') }} title={g.name} description={<span className="font-mono">{g.code}</span>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle>{t('documents')}</CardTitle><CardDescription>{t('documentsHint')}</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              {items.map((it, i) => {
                const a = (it.documentType?.attributes ?? {}) as { fileTypes?: string; hasExpiry?: boolean };
                return (
                  <div key={i} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-12">
                    <Field label={t('documentType')} className="sm:col-span-6">
                      <MasterPicker type="document_type" value={it.documentTypeId || undefined} disabled={!editable}
                        onChange={(v) => { const vid = (v as string | undefined) ?? ''; if (vid && taken.includes(vid) && vid !== it.documentTypeId) { toast.error(t('duplicate')); return; } set(i, { documentTypeId: vid, documentType: undefined }); }} />
                    </Field>
                    <Field label={t('note')} className="sm:col-span-4"><Input value={it.note ?? ''} maxLength={300} disabled={!editable} placeholder={t('notePlaceholder')} onChange={(e) => set(i, { note: e.target.value })} /></Field>
                    <div className="flex items-end justify-end gap-1 sm:col-span-2">
                      {editable ? (
                        <>
                          <Button variant="ghost" size="icon-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t('moveUp')}><ArrowUp /></Button>
                          <Button variant="ghost" size="icon-sm" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={t('moveDown')}><ArrowDown /></Button>
                          <Button variant="ghost" size="icon-sm" onClick={() => change(items.filter((_, j) => j !== i))} aria-label={tc('delete')}><Trash2 /></Button>
                        </>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm sm:col-span-12">
                      <label className="flex items-center gap-2"><Checkbox checked={it.required} disabled={!editable} onCheckedChange={(c) => set(i, { required: !!c })} />{t('required')}</label>
                      {a.fileTypes ? <Badge variant="outline">{t(`accept.${a.fileTypes}`)}</Badge> : null}
                      {a.hasExpiry ? <Badge variant="outline">{t('asksExpiry')}</Badge> : null}
                      {it.documentType && !it.documentType.active ? <Badge variant="dashed">{t('inactiveType')}</Badge> : null}
                    </div>
                  </div>
                );
              })}
              {!items.length ? <p className="py-4 text-center text-sm text-muted-foreground">{t('empty')}</p> : null}
              {editable ? <Button variant="outline" size="sm" onClick={() => change([...items, { documentTypeId: '', required: true }])}><Plus />{t('addDocument')}</Button> : null}
              <p className="text-xs text-muted-foreground">{t('typesHint')} <Link href="/masters/document_type" className="underline underline-offset-4">{t('manageTypes')}</Link></p>
            </CardContent>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>{tc('details')}</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <Field label={tc('name')} htmlFor="dg-n"><Input id="dg-n" value={meta.name} disabled={!editable} onChange={(e) => { setMeta({ ...meta, name: e.target.value }); setDirty(true); }} /></Field>
              <Field label={tc('nameAr')} htmlFor="dg-na"><Input id="dg-na" dir="rtl" value={meta.nameAr} disabled={!editable} onChange={(e) => { setMeta({ ...meta, nameAr: e.target.value }); setDirty(true); }} /></Field>
              <Field label={tc('description')} htmlFor="dg-d"><Textarea id="dg-d" rows={3} value={meta.description} disabled={!editable} onChange={(e) => { setMeta({ ...meta, description: e.target.value }); setDirty(true); }} /></Field>
            </CardContent>
            {editable ? (
              <CardFooter className="justify-between">
                <Button variant="ghost" size="sm" onClick={() => setDeleting(true)}><Trash2 />{tc('delete')}</Button>
                <Button onClick={() => save.mutate()} disabled={!dirty || save.isPending}>{tc('save')}</Button>
              </CardFooter>
            ) : null}
          </Card>
          <Card>
            <CardHeader><CardTitle>{t('usedBy')}</CardTitle><CardDescription>{t('pinnedHint')}</CardDescription></CardHeader>
            <CardContent className="p-0">
              {g.services.length ? (
                <ul className="divide-y">{g.services.map((s) => <li key={s.id} className="px-5 py-2.5 text-sm"><Link href={`/services/${s.id}`} className="underline-offset-4 hover:underline">{s.name}</Link></li>)}</ul>
              ) : <p className="px-5 pb-5 text-sm text-muted-foreground">{t('notUsedHint')}</p>}
            </CardContent>
          </Card>
        </div>
      </div>
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={t('deleteTitle')} description={t('deleteBody', { name: g.name })} confirmLabel={tc('delete')} cancelLabel={tc('cancel')} busy={remove.isPending} onConfirm={() => remove.mutate()} />
    </>
  );
}
