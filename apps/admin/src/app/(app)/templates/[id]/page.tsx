'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { PageHeader } from '@/components/common/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton, Switch, Tabs, TabsList, TabsTrigger } from '@/components/ui/controls';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import type { Template } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';

/** Form answers are unknown here, so show each data.<key> as [key]. */
const sampleData = (text: string) => Object.fromEntries([...text.matchAll(/\{\{\s*data\.([A-Za-z0-9_]+)/g)].map((m) => [m[1], `[${m[1]}]`]));

interface Preview { subject?: string; body: string; html?: string; missing: string[]; variables: string[] }
interface Variables { variables: { path: string; description: string }[]; filters: string[] }

export default function TemplateEditorPage() {
  const t = useTranslations('templates');
  const tc = useTranslations('config');
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const can = useCan();
  const readOnly = !can('templates.manage');
  const tpl = useQuery({ queryKey: ['template', id], queryFn: () => api<Template>(`/templates/${id}`) });
  const vars = useQuery({ queryKey: ['template-variables'], queryFn: () => api<Variables>('/templates/variables'), staleTime: Infinity });
  const [form, setForm] = useState<{ name: string; description: string; subject: string; subjectAr: string; body: string; bodyAr: string; active: boolean } | null>(null);
  const [lang, setLang] = useState<'en' | 'ar'>('en');
  const [deleting, setDeleting] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (tpl.data) setForm({ name: tpl.data.name, description: tpl.data.description ?? '', subject: tpl.data.subject ?? '', subjectAr: tpl.data.subjectAr ?? '', body: tpl.data.body, bodyAr: tpl.data.bodyAr ?? '', active: tpl.data.active });
  }, [tpl.data]);

  const body = lang === 'ar' ? form?.bodyAr || form?.body : form?.body;
  const subject = lang === 'ar' ? form?.subjectAr || form?.subject : form?.subject;
  const debounced = useDebounced({ body, subject, channel: tpl.data?.channel }, 400);
  const preview = useQuery({
    queryKey: ['template-preview', debounced],
    queryFn: () => api<Preview>('/templates/preview', { method: 'POST', json: { body: debounced.body || ' ', subject: debounced.subject || undefined, channel: debounced.channel, context: { data: sampleData(`${debounced.subject ?? ''} ${debounced.body ?? ''}`) } } }),
    enabled: !!debounced.channel,
    placeholderData: (p) => p,
  });

  const onError = (e: unknown) => toast.error(e instanceof ApiError ? e.message : tc('error'));
  const save = useMutation({
    mutationFn: () => api<Template>(`/templates/${id}`, { method: 'PATCH', json: { ...form, description: form!.description || undefined, subject: form!.subject || undefined, subjectAr: form!.subjectAr || undefined, bodyAr: form!.bodyAr || undefined } }),
    onSuccess: (x) => { toast.success(tc('saved')); qc.setQueryData(['template', id], x); qc.invalidateQueries({ queryKey: ['templates'] }); },
    onError,
  });
  const remove = useMutation({ mutationFn: () => api(`/templates/${id}`, { method: 'DELETE' }), onSuccess: () => router.push('/templates'), onError: (e) => { setDeleting(false); onError(e); } });

  if (!tpl.data || !form) return <Skeleton className="h-96 w-full" />;
  const x = tpl.data;
  const bodyKey = lang === 'ar' ? 'bodyAr' : 'body';
  const subjectKey = lang === 'ar' ? 'subjectAr' : 'subject';
  const dirty = form.name !== x.name || form.description !== (x.description ?? '') || form.subject !== (x.subject ?? '') || form.subjectAr !== (x.subjectAr ?? '') || form.body !== x.body || form.bodyAr !== (x.bodyAr ?? '') || form.active !== x.active;

  /** Inserts `{{ path }}` at the cursor of the body editor. */
  const insert = (path: string) => {
    if (readOnly) return;
    const el = bodyRef.current;
    const token = `{{ ${path} }}`;
    const cur = form[bodyKey];
    const at = el?.selectionStart ?? cur.length;
    const end = el?.selectionEnd ?? at;
    setForm({ ...form, [bodyKey]: cur.slice(0, at) + token + cur.slice(end) });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + token.length, at + token.length); });
  };
  const missing = (preview.data?.missing ?? []).filter((m) => !m.startsWith('data.'));
  const dataVars = (preview.data?.variables ?? []).filter((v) => v.startsWith('data.'));

  return (
    <>
      <PageHeader back={{ href: '/templates', label: tc('templatesTitle') }} title={x.name}
        description={<span className="flex items-center gap-2"><span className="font-mono">{x.code}</span><Badge variant="outline">{tc(`channel.${x.channel}`)}</Badge><span>v{x.version}</span></span>}
        actions={!readOnly ? (
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setDeleting(true)}><Trash2 />{tc('delete')}</Button>
            <Button onClick={() => save.mutate()} disabled={!dirty || save.isPending}>{tc('save')}</Button>
          </div>
        ) : null} />
      <div className="grid gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-3">
          <Card>
            <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
              <Field label={tc('name')}><Input value={form.name} disabled={readOnly} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label={tc('description')}><Input value={form.description} disabled={readOnly} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
              <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={form.active} disabled={readOnly} onCheckedChange={(c) => setForm({ ...form, active: c })} />{t('activeHint')}</label>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <div><CardTitle>{t('content')}</CardTitle><CardDescription>{t(`contentHint.${x.channel}`)}</CardDescription></div>
              <Tabs value={lang} onValueChange={(v) => setLang(v as 'en' | 'ar')}>
                <TabsList className="w-auto border-b-0"><TabsTrigger value="en">English</TabsTrigger><TabsTrigger value="ar">العربية</TabsTrigger></TabsList>
              </Tabs>
            </CardHeader>
            <CardContent className="space-y-4">
              {x.channel === 'EMAIL' ? (
                <Field label={t('subject')}><Input dir={lang === 'ar' ? 'rtl' : 'ltr'} value={form[subjectKey]} disabled={readOnly} placeholder={lang === 'ar' ? form.subject : undefined} onChange={(e) => setForm({ ...form, [subjectKey]: e.target.value })} /></Field>
              ) : null}
              <Field label={t('body')} hint={lang === 'ar' ? t('arabicFallback') : undefined}>
                <Textarea ref={bodyRef} rows={18} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="font-mono text-xs leading-relaxed" value={form[bodyKey]} disabled={readOnly} onChange={(e) => setForm({ ...form, [bodyKey]: e.target.value })} />
              </Field>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{t('variables')}</CardTitle><CardDescription>{t('variablesHint')}</CardDescription></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="grid gap-1 sm:grid-cols-2">
                {vars.data?.variables.map((v) => (
                  <button key={v.path} type="button" disabled={readOnly} onClick={() => insert(v.path)} className="flex flex-col rounded-md px-2 py-1.5 text-start hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent">
                    <span className="font-mono text-xs">{`{{ ${v.path} }}`}</span>
                    <span className="text-xs text-muted-foreground">{v.description}</span>
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{t('dataHint')}</p>
              <p className="text-xs text-muted-foreground">{t('filtersHint', { filters: vars.data?.filters.join(', ') ?? '' })}</p>
            </CardContent>
          </Card>
        </div>
        <div className="space-y-4 xl:sticky xl:top-6 xl:col-span-2 xl:self-start">
          {missing.length ? (
            <div className="flex gap-2 rounded-lg border-2 border-destructive p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <p>{t('unknownVariables', { names: missing.join(', ') })}</p>
            </div>
          ) : null}
          <Card>
            <CardHeader><CardTitle>{t('preview')}</CardTitle><CardDescription>{t('previewHint')}{dataVars.length ? ` ${t('formFieldsUsed', { names: dataVars.join(', ') })}` : ''}</CardDescription></CardHeader>
            <CardContent>
              {!preview.data ? <Skeleton className="h-64 w-full" /> : x.channel === 'DOCUMENT' ? (
                <iframe title={t('preview')} sandbox="" className="h-[70vh] w-full rounded-md border bg-white" srcDoc={preview.data.html} />
              ) : x.channel === 'EMAIL' ? (
                <div className="space-y-3 rounded-md border">
                  <p className="border-b px-4 py-2 text-sm"><span className="text-muted-foreground">{t('subject')}: </span><span className="font-medium">{preview.data.subject}</span></p>
                  <iframe title={t('preview')} sandbox="" className="h-[50vh] w-full bg-white" srcDoc={preview.data.html} />
                </div>
              ) : (
                <div className="flex justify-end rounded-md bg-muted p-4">
                  <p className="max-w-[85%] whitespace-pre-wrap rounded-lg border bg-background px-3 py-2 text-sm" dir={lang === 'ar' ? 'rtl' : 'ltr'}>{preview.data.body}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={t('deleteTitle')} description={t('deleteBody', { name: x.name })} confirmLabel={tc('delete')} cancelLabel={tc('cancel')} busy={remove.isPending} onConfirm={() => remove.mutate()} />
    </>
  );
}
