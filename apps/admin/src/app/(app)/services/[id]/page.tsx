'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CircleDashed, CircleX, FlaskConical, Power, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { PageHeader } from '@/components/common/page-header';
import { CATEGORIES } from '@/components/config/constants';
import { useCan } from '@/components/session';
import { NewRequestDialog } from '@/components/work/new-request-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/controls';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError } from '@/lib/api';
import type { DocumentGroup, FormSummary, Page, ProcessSummary, Readiness, Service, ServiceCategory } from '@/lib/types';

export default function ServicePage() {
  const t = useTranslations('config');
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const can = useCan();
  const editable = can('services.manage');
  const svc = useQuery({ queryKey: ['service', id], queryFn: () => api<Service>(`/services/${id}`) });
  const readiness = useQuery({ queryKey: ['service-readiness', id], queryFn: () => api<Readiness>(`/services/${id}/readiness`) });
  const forms = useQuery({ queryKey: ['forms', 'all'], queryFn: () => api<Page<FormSummary>>('/forms?pageSize=100'), enabled: can('forms.view') });
  const processes = useQuery({ queryKey: ['processes', 'all'], queryFn: () => api<Page<ProcessSummary>>('/processes?pageSize=100'), enabled: can('processes.view') });
  const groups = useQuery({ queryKey: ['document-groups'], queryFn: () => api<DocumentGroup[]>('/document-groups') });
  const [v, setV] = useState({ name: '', nameAr: '', description: '', category: 'CORPORATE' as ServiceCategory, formId: 'none', processId: 'none', documentGroupId: 'none', sortOrder: 0 });
  const [dirty, setDirty] = useState(false);
  const [testing, setTesting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const s = svc.data;
    if (s && !dirty) setV({ name: s.name, nameAr: s.nameAr ?? '', description: s.description ?? '', category: s.category, formId: s.formId ?? 'none', processId: s.processId ?? 'none', documentGroupId: s.documentGroupId ?? 'none', sortOrder: s.sortOrder });
  }, [svc.data, dirty]);

  const refresh = () => { setDirty(false); qc.invalidateQueries({ queryKey: ['service', id] }); qc.invalidateQueries({ queryKey: ['service-readiness', id] }); qc.invalidateQueries({ queryKey: ['services'] }); };
  const onError = (e: unknown) => toast.error(e instanceof ApiError ? e.message : t('error'));
  const save = useMutation({
    mutationFn: () => api(`/services/${id}`, { method: 'PATCH', json: { name: v.name, nameAr: v.nameAr, description: v.description, category: v.category, formId: v.formId === 'none' ? null : v.formId, processId: v.processId === 'none' ? null : v.processId, documentGroupId: v.documentGroupId === 'none' ? null : v.documentGroupId, sortOrder: v.sortOrder } }),
    onSuccess: () => { toast.success(t('saved')); refresh(); }, onError,
  });
  const toggle = useMutation({ mutationFn: (active: boolean) => api(`/services/${id}`, { method: 'PATCH', json: { active } }), onSuccess: () => { toast.success(t('saved')); refresh(); }, onError });
  const remove = useMutation({ mutationFn: () => api(`/services/${id}`, { method: 'DELETE' }), onSuccess: () => { toast.success(t('deleted')); router.push('/services'); }, onError: (e) => { setDeleting(false); onError(e); } });

  const s = svc.data;
  if (!s) return <Skeleton className="h-64 w-full" />;
  const set = (patch: Partial<typeof v>) => { setV((p) => ({ ...p, ...patch })); setDirty(true); };

  return (
    <>
      <PageHeader
        back={{ href: '/services', label: t('servicesTitle') }}
        title={<span className="flex items-center gap-3">{s.name}{s.active ? <Badge>{t('active')}</Badge> : <Badge variant="dashed">{t('inactive')}</Badge>}</span>}
        description={<span className="font-mono">{s.code}</span>}
        actions={
          <>
            {can('requests.create') && s.processId ? <Button variant="outline" onClick={() => setTesting(true)}><FlaskConical />{s.active ? t('startRequest') : t('testRun')}</Button> : null}
            {editable ? <Button variant={s.active ? 'outline' : 'default'} onClick={() => toggle.mutate(!s.active)} disabled={toggle.isPending || dirty}><Power />{s.active ? t('deactivate') : t('activate')}</Button> : null}
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>{t('serviceDetails')}</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label={t('name')} htmlFor="n"><Input id="n" value={v.name} disabled={!editable} onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label={t('nameAr')} htmlFor="na"><Input id="na" dir="rtl" value={v.nameAr} disabled={!editable} onChange={(e) => set({ nameAr: e.target.value })} /></Field>
            <Field label={t('col.category')}>
              <Select value={v.category} onValueChange={(c) => set({ category: c as ServiceCategory })} disabled={!editable}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{t(`category.${c}`)}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label={t('sortOrder')} htmlFor="so"><Input id="so" type="number" value={v.sortOrder} disabled={!editable} onChange={(e) => set({ sortOrder: Number(e.target.value) })} /></Field>
            <Field label={t('col.form')} hint={s.active ? t('linksLocked') : t('formHint')}>
              <Select value={v.formId} onValueChange={(x) => set({ formId: x })} disabled={!editable || s.active}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('noFormOption')}</SelectItem>
                  {forms.data?.items.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}{f.published ? ` · v${f.published}` : ` · ${t('unpublished')}`}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label={t('col.process')} hint={s.active ? t('linksLocked') : undefined}>
              <Select value={v.processId} onValueChange={(x) => set({ processId: x })} disabled={!editable || s.active}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('noProcessOption')}</SelectItem>
                  {processes.data?.items.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.published ? ` · v${p.published}` : ` · ${t('unpublished')}`}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label={t('documentGroup')} hint={t('documentGroupHint')} className="sm:col-span-2">
              <Select value={v.documentGroupId} onValueChange={(x) => set({ documentGroupId: x })} disabled={!editable}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('noDocumentGroup')}</SelectItem>
                  {groups.data?.map((g) => <SelectItem key={g.id} value={g.id}>{g.name} · {t('documentCount', { n: g.itemCount ?? g.items.length })}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label={t('description')} htmlFor="d" className="sm:col-span-2"><Textarea id="d" rows={3} value={v.description} disabled={!editable} onChange={(e) => set({ description: e.target.value })} /></Field>
          </CardContent>
          {editable ? (
            <CardFooter className="justify-between">
              <Button variant="ghost" size="sm" onClick={() => setDeleting(true)}><Trash2 />{t('delete')}</Button>
              <Button onClick={() => save.mutate()} disabled={!dirty || save.isPending}>{t('save')}</Button>
            </CardFooter>
          ) : null}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('readiness')}</CardTitle>
            <CardDescription>{readiness.data?.ready ? t('readyYes') : t('readyNo')}</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {readiness.data?.checks.map((c) => (
                <li key={c.label} className="flex gap-3 px-5 py-2.5 text-sm">
                  {c.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" /> : c.blocking ? <CircleX className="mt-0.5 size-4 shrink-0" /> : <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                  <div><p className={c.ok ? undefined : 'font-medium'}>{c.label}</p>{c.detail ? <p className="text-xs text-muted-foreground">{c.detail}</p> : null}</div>
                </li>
              ))}
            </ul>
          </CardContent>
          <CardFooter className="flex-wrap gap-3 text-xs">
            {s.formId ? <Link className="underline underline-offset-4" href={`/forms/${s.formId}`}>{t('openForm')}</Link> : null}
            {s.processId ? <Link className="underline underline-offset-4" href={`/processes/${s.processId}`}>{t('openProcess')}</Link> : null}
            {s.documentGroupId ? <Link className="underline underline-offset-4" href={`/document-groups/${s.documentGroupId}`}>{t('openDocumentGroup')}</Link> : null}
          </CardFooter>
        </Card>
      </div>
      <NewRequestDialog open={testing} onOpenChange={setTesting} serviceId={s.id} />
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={t('deleteServiceTitle')} description={t('deleteServiceBody', { name: s.name })} confirmLabel={t('delete')} cancelLabel={t('cancel')} busy={remove.isPending} onConfirm={() => remove.mutate()} />
    </>
  );
}
