'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Check, FileText, Hand, Send, StickyNote, Trash2, Undo2, UserRoundCog, Zap } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { fieldErrorsOf, FormRenderer, FormValues, visibleValues } from '@/components/common/form-renderer';
import { PageHeader } from '@/components/common/page-header';
import { useCan, useMe } from '@/components/session';
import { Due, RequestStatusBadge, TaskStatusBadge } from '@/components/work/badges';
import { CompanySummary } from '@/components/work/company-panel';
import { InvoiceDetail } from '@/components/work/invoice-card';
import { CancellationBanner, RequestBackOfficeActions, TaskHoldActions, TaskHoldNote } from '@/components/work/request-actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox, Skeleton } from '@/components/ui/controls';
import { ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError, qs } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { CompanyDetail, InvoiceRow, MasterItem, MasterOption, Page, RequestDetail, RequestEvent, RequestTask, TaskAction } from '@/lib/types';
import { cn, fullName } from '@/lib/utils';

function NoteForm({ requestId }: { requestId: string }) {
  const t = useTranslations('work');
  const qc = useQueryClient();
  const [body, setBody] = useState('');
  const [categoryId, setCategoryId] = useState('none');
  const [subcategoryId, setSubcategoryId] = useState('none');
  const cats = useQuery({ queryKey: ['master-options', 'note_category'], queryFn: () => api<MasterOption[]>('/masters/note_category/options'), staleTime: 5 * 60_000 });
  const subs = useQuery({
    queryKey: ['note-subcategories', categoryId],
    queryFn: () => api<Page<MasterItem>>(`/masters/note_subcategory/items${qs({ filterField: 'categoryId', filterValue: categoryId, active: true, pageSize: 100 })}`),
    enabled: categoryId !== 'none',
  });
  const add = useMutation({
    mutationFn: () => api(`/requests/${requestId}/notes`, { method: 'POST', json: { body, categoryId: categoryId === 'none' ? undefined : categoryId, subcategoryId: subcategoryId === 'none' ? undefined : subcategoryId } }),
    onSuccess: () => { setBody(''); toast.success(t('noteAdded')); qc.invalidateQueries({ queryKey: ['request-events', requestId] }); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t('error')),
  });
  return (
    <form className="space-y-2 border-b px-5 py-4" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
      <Textarea rows={2} placeholder={t('notePlaceholder')} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} aria-label={t('addNote')} />
      <div className="flex flex-wrap items-center gap-2">
        <Select value={categoryId} onValueChange={(v) => { setCategoryId(v); setSubcategoryId('none'); }}>
          <SelectTrigger className="h-8 w-44" aria-label={t('noteCategory')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t('noCategory')}</SelectItem>
            {cats.data?.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {categoryId !== 'none' && subs.data?.items.length ? (
          <Select value={subcategoryId} onValueChange={setSubcategoryId}>
            <SelectTrigger className="h-8 w-44" aria-label={t('noteSubcategory')}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t('noSubcategory')}</SelectItem>
              {subs.data.items.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : null}
        <Button type="submit" size="sm" className="ms-auto" disabled={body.trim().length < 2 || add.isPending}><StickyNote />{t('addNote')}</Button>
      </div>
      <p className="text-[11px] text-muted-foreground">{t('noteHint')}</p>
    </form>
  );
}

interface Candidate { id: string; firstName: string; lastName: string; availability: string; performsTasks: boolean; onLeave: boolean; openTasks: number }

function StageStrip({ r }: { r: RequestDetail }) {
  const work = r.process.stages.filter((s) => s.type === 'WORK');
  const end = r.process.stages.find((s) => s.key === r.stageKey && s.type === 'END');
  return (
    <ol className="mb-6 flex flex-wrap items-center gap-2 text-sm">
      {work.map((s, i) => (
        <li key={s.key} className="flex items-center gap-2">
          <span className={cn('rounded-full border px-3 py-1', s.key === r.stageKey ? 'border-foreground bg-primary text-primary-foreground' : 'text-muted-foreground')}>{s.name}</span>
          {i < work.length - 1 || end ? <span className="text-muted-foreground">→</span> : null}
        </li>
      ))}
      {end ? <li className="rounded-full border-2 border-foreground px-3 py-1 font-semibold">{end.name}</li> : null}
    </ol>
  );
}

function ReassignDialog({ task, onClose }: { task: RequestTask | null; onClose: () => void }) {
  const t = useTranslations('work');
  const qc = useQueryClient();
  const candidates = useQuery({ queryKey: ['candidates', task?.id], queryFn: () => api<Candidate[]>(`/tasks/${task!.id}/candidates`), enabled: !!task });
  const assign = useMutation({
    mutationFn: (userId: string | null) => api(`/tasks/${task!.id}/assign`, { method: 'POST', json: { userId } }),
    onSuccess: () => { toast.success(t('reassigned')); qc.invalidateQueries({ queryKey: ['request'] }); qc.invalidateQueries({ queryKey: ['request-events'] }); onClose(); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t('error')),
  });
  return (
    <Dialog open={!!task} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('reassignTitle')}</DialogTitle><DialogDescription>{task?.name} · {task?.queue?.name}</DialogDescription></DialogHeader>
        <ul className="max-h-80 divide-y overflow-y-auto rounded-md border">
          {candidates.data?.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <div>
                <p className="font-medium">{fullName(c)}</p>
                <p className="text-xs text-muted-foreground">
                  {t('openCount', { count: c.openTasks })}{c.onLeave ? ` · ${t('onLeave')}` : c.availability === 'AWAY' ? ` · ${t('away')}` : ''}
                </p>
              </div>
              <Button size="sm" variant={task?.assigneeId === c.id ? 'default' : 'outline'} disabled={assign.isPending || task?.assigneeId === c.id} onClick={() => assign.mutate(c.id)}>{task?.assigneeId === c.id ? t('current') : t('assign')}</Button>
            </li>
          ))}
          {candidates.data?.length === 0 ? <li className="px-3 py-4 text-sm text-muted-foreground">{t('noCandidates')}</li> : null}
        </ul>
        <DialogFooter>
          {task?.assigneeId ? <Button variant="ghost" onClick={() => assign.mutate(null)} disabled={assign.isPending}>{t('backToQueue')}</Button> : null}
          <Button variant="outline" onClick={onClose}>{t('close')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function RequestPage() {
  const t = useTranslations('work');
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const can = useCan();
  const { dateTime, relative } = useDates();

  const req = useQuery({ queryKey: ['request', id], queryFn: () => api<RequestDetail>(`/requests/${id}`) });
  const events = useQuery({ queryKey: ['request-events', id], queryFn: () => api<RequestEvent[]>(`/requests/${id}/events`) });
  const r = req.data;
  // Formation requests carry a company and an invoice instead of form answers.
  const company = useQuery({ queryKey: ['request-company', id, r?.status, r?.stageKey], queryFn: () => api<CompanyDetail | null>(`/requests/${id}/company`), enabled: !!r?.companyId });
  const billing = useQuery({ queryKey: ['request-billing', id, r?.status, r?.stageKey], queryFn: () => api<InvoiceRow[]>(`/requests/${id}/billing`), enabled: !!r && r.source !== 'FORM' });

  const [values, setValues] = useState<FormValues>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [action, setAction] = useState<TaskAction | null>(null);
  const [comment, setComment] = useState('');
  const [returned, setReturned] = useState<string[]>([]);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [reassign, setReassign] = useState<RequestTask | null>(null);

  useEffect(() => {
    if (r && !dirty) setValues(r.data);
  }, [r, dirty]);

  const myTask = r?.tasks.find((x) => x.id === r.myTaskId) ?? null;
  const mode: 'draft' | 'resubmit' | 'task' | 'view' = !r ? 'view' : r.can.editDraft ? 'draft' : r.can.resubmit ? 'resubmit' : myTask && r.stage?.editableFields.length ? 'task' : 'view';
  const editable = useMemo(() => {
    if (!r) return () => false;
    if (mode === 'draft') return () => true;
    if (mode === 'resubmit') return (k: string) => !r.returnedFields.length || r.returnedFields.includes(k);
    if (mode === 'task') return (k: string) => r.stage!.editableFields.includes(k);
    return () => false;
  }, [r, mode]);
  const lastReturn = events.data?.find((e) => e.type === 'returned');

  const refresh = () => {
    setDirty(false);
    setErrors({});
    qc.invalidateQueries({ queryKey: ['request', id] });
    qc.invalidateQueries({ queryKey: ['request-events', id] });
    qc.invalidateQueries({ queryKey: ['tasks'] });
    qc.invalidateQueries({ queryKey: ['task-counts'] });
  };
  const onError = (e: unknown) => {
    const fe = fieldErrorsOf(e);
    setErrors(fe);
    toast.error(e instanceof ApiError ? e.message : t('error'));
  };

  const clean = () => (r?.form ? visibleValues(r.form.schema, values) : values);
  const saveDraft = useMutation({ mutationFn: () => api(`/requests/${id}/data`, { method: 'PUT', json: { data: clean() } }), onSuccess: () => { toast.success(t('draftSaved')); refresh(); }, onError });
  const submit = useMutation({
    mutationFn: async () => { await api(`/requests/${id}/data`, { method: 'PUT', json: { data: clean() } }); return api(`/requests/${id}/submit`, { method: 'POST' }); },
    onSuccess: () => { toast.success(t('submitted')); refresh(); }, onError,
  });
  const resubmit = useMutation({ mutationFn: () => api(`/requests/${id}/resubmit`, { method: 'POST', json: { data: clean() } }), onSuccess: () => { toast.success(t('resubmitted')); refresh(); }, onError });
  const complete = useMutation({
    mutationFn: () => {
      const edits = mode === 'task' ? Object.fromEntries(r!.stage!.editableFields.filter((k) => JSON.stringify(values[k]) !== JSON.stringify(r!.data[k])).map((k) => [k, values[k]])) : undefined;
      return api(`/tasks/${myTask!.id}/complete`, { method: 'POST', json: { action: action!.key, comment: comment || undefined, data: edits && Object.keys(edits).length ? edits : undefined, returnedFields: action!.returnToApplicant ? returned : undefined } });
    },
    onSuccess: () => { toast.success(t('taskDone')); setAction(null); setComment(''); setReturned([]); refresh(); },
    onError,
  });
  const claim = useMutation({ mutationFn: (taskId: string) => api(`/tasks/${taskId}/claim`, { method: 'POST' }), onSuccess: () => { toast.success(t('claimed')); refresh(); }, onError });
  const release = useMutation({ mutationFn: (taskId: string) => api(`/tasks/${taskId}/assign`, { method: 'POST', json: { userId: null } }), onSuccess: () => { toast.success(t('released')); refresh(); }, onError });
  const cancel = useMutation({ mutationFn: () => api(`/requests/${id}/cancel`, { method: 'POST', json: { reason: cancelReason } }), onSuccess: () => { toast.success(t('cancelled')); setCancelOpen(false); refresh(); }, onError });
  const remove = useMutation({ mutationFn: () => api(`/requests/${id}`, { method: 'DELETE' }), onSuccess: () => { toast.success(t('draftDeleted')); router.push('/requests'); }, onError });

  if (req.isError) return <p className="text-sm text-destructive">{req.error instanceof ApiError ? req.error.message : t('error')}</p>;
  if (!r) return <div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-64 w-full" /></div>;

  const fields = r.form?.schema.sections.flatMap((s) => s.fields).filter((f) => f.type !== 'info') ?? [];

  return (
    <>
      <PageHeader
        back={{ href: can('tasks.work') && !can('requests.view') ? '/tasks' : '/requests', label: t('back') }}
        title={<span className="flex flex-wrap items-center gap-3"><span className="font-mono">{r.number}</span><RequestStatusBadge status={r.status} />{r.fastTrack ? <Badge><Zap className="size-3" />{t('fastTrackBadge')}</Badge> : null}</span>}
        description={`${r.service.name} · ${r.applicantName}${r.service.active ? '' : ` · ${t('testRun')}`}`}
        actions={
          <>
            {r.can.deleteDraft ? <Button variant="ghost" onClick={() => setDeleteOpen(true)}><Trash2 />{t('deleteDraft')}</Button> : null}
            {can('requests.update') ? <RequestBackOfficeActions r={r} /> : null}
            {r.can.cancel ? <Button variant="destructive" onClick={() => setCancelOpen(true)}><Ban />{t('cancelRequest')}</Button> : null}
          </>
        }
      />
      {r.status !== 'DRAFT' ? <StageStrip r={r} /> : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <CancellationBanner r={r} canDecide={can('requests.cancel')} />
          {mode === 'resubmit' ? (
            <Card className="border-2 border-foreground">
              <CardContent className="space-y-1 py-4">
                <p className="text-sm font-semibold">{t('infoRequested')}</p>
                {lastReturn ? <p className="text-sm whitespace-pre-wrap">{(lastReturn.data as { comment?: string } | null)?.comment ?? lastReturn.summary}</p> : null}
                <p className="text-xs text-muted-foreground">{r.returnedFields.length ? t('fixMarked') : t('fixAny')}</p>
              </CardContent>
            </Card>
          ) : null}

          {r.source !== 'FORM' ? (
            <Card>
              <CardHeader>
                <CardTitle>{t('companyApplication')}</CardTitle>
                <CardDescription>{t('companyApplicationHint')}</CardDescription>
              </CardHeader>
              <CardContent>
                {company.data ? <CompanySummary c={company.data} link /> : company.isPending ? <Skeleton className="h-40 w-full" /> : <p className="text-sm text-muted-foreground">{t('noCompany')}</p>}
              </CardContent>
            </Card>
          ) : (
          <Card>
            <CardHeader>
              <CardTitle>{t('application')}</CardTitle>
              <CardDescription>{r.form?.name ? t('formVersion', { name: r.form.name, version: r.form.version ?? 0 }) : r.form ? t('documentsOnly') : t('noForm')}</CardDescription>
            </CardHeader>
            <CardContent>
              {r.form ? (
                <FormRenderer
                  schema={r.form.schema}
                  values={values}
                  errors={errors}
                  hidden={r.stage?.hiddenFields ?? []}
                  highlight={mode === 'resubmit' ? r.returnedFields : []}
                  editable={editable}
                  onChange={mode === 'view' ? undefined : (k, v) => { setValues((p) => ({ ...p, [k]: v })); setDirty(true); setErrors((e) => { const n = { ...e }; delete n[k]; return n; }); }}
                />
              ) : <p className="text-sm text-muted-foreground">{t('noForm')}</p>}
            </CardContent>
            {mode === 'draft' ? (
              <CardFooter className="justify-end">
                <Button variant="outline" onClick={() => saveDraft.mutate()} disabled={saveDraft.isPending || submit.isPending}>{t('saveDraft')}</Button>
                <Button onClick={() => submit.mutate()} disabled={submit.isPending}><Send />{t('submit')}</Button>
              </CardFooter>
            ) : mode === 'resubmit' ? (
              <CardFooter className="justify-end"><Button onClick={() => resubmit.mutate()} disabled={resubmit.isPending}><Send />{t('resubmit')}</Button></CardFooter>
            ) : mode === 'task' ? (
              <CardFooter><p className="text-xs text-muted-foreground">{t('editableHint')}</p></CardFooter>
            ) : null}
          </Card>
          )}

          <Card>
            <CardHeader><CardTitle>{t('documents')}</CardTitle></CardHeader>
            <CardContent className="p-0">
              {r.documents.length ? (
                <ul className="divide-y">
                  {r.documents.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                      <a href={`/api/files/${d.fileId}/content`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-medium underline-offset-4 hover:underline"><FileText className="size-4" />{d.name}</a>
                      <span className="text-xs text-muted-foreground">{t('templateVersion', { version: d.templateVersion })} · {dateTime(d.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-5 py-4 text-sm text-muted-foreground">{t('noDocuments')}</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{t('activity')}</CardTitle></CardHeader>
            <CardContent className="p-0">
              {can('requests.view') || can('tasks.work') || can('tasks.manage') ? <NoteForm requestId={r.id} /> : null}
              <ol className="divide-y">
                {events.data?.map((e) => (
                  <li key={e.id} className="flex gap-3 px-5 py-3">
                    <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', e.public ? 'bg-foreground' : 'border border-foreground')} title={e.public ? t('visibleToApplicant') : t('internal')} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">{e.type === 'note' ? <Badge variant="outline" className="me-2 align-middle"><StickyNote className="size-3" />{t('note')}</Badge> : null}{e.summary}</p>
                      <p className="text-xs text-muted-foreground">{e.actorName ?? t('system')} · <span title={dateTime(e.at)}>{relative(e.at)}</span></p>
                    </div>
                  </li>
                ))}
              </ol>
              <p className="flex items-center gap-4 border-t px-5 py-2 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-foreground" />{t('visibleToApplicant')}</span>
                <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full border border-foreground" />{t('internal')}</span>
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          {myTask ? (
            <Card className="border-2 border-foreground">
              <CardHeader>
                <CardTitle>{t('yourTask')}: {myTask.name}</CardTitle>
                <CardDescription className="flex items-center gap-2">{myTask.assigneeId !== me.id && myTask.assignee ? t('actingFor', { name: fullName(myTask.assignee) }) : null}<Due dueAt={myTask.dueAt} /></CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {myTask.instructions ? <p className="rounded-md bg-muted p-3 text-sm whitespace-pre-wrap">{myTask.instructions}</p> : null}
                <div className="flex flex-wrap gap-2">
                  {myTask.actions.map((a) => (
                    <Button key={a.key} variant={action?.key === a.key ? 'default' : a.style === 'danger' ? 'destructive' : a.style === 'primary' ? 'default' : 'outline'} size="sm"
                      className={action && action.key !== a.key ? 'opacity-60' : undefined} onClick={() => setAction(a)}>
                      {a.returnToApplicant ? <Undo2 /> : a.style === 'danger' ? <Ban /> : <Check />}{a.label}
                    </Button>
                  ))}
                </div>
                {action ? (
                  <div className="space-y-3 border-t pt-4">
                    <label className="block text-sm font-medium" htmlFor="comment">{t('comment')}{action.requiresComment ? ' *' : ` (${t('optional')})`}</label>
                    <Textarea id="comment" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={action.returnToApplicant ? t('commentForApplicant') : undefined} />
                    {action.returnToApplicant && fields.length ? (
                      <div>
                        <p className="mb-2 text-sm font-medium">{t('fieldsToFix')}</p>
                        <div className="max-h-48 space-y-1.5 overflow-y-auto">
                          {fields.map((f) => (
                            <label key={f.key} className="flex items-center gap-2 text-sm">
                              <Checkbox checked={returned.includes(f.key)} onCheckedChange={(c) => setReturned((p) => (c ? [...p, f.key] : p.filter((x) => x !== f.key)))} />{f.label}
                            </label>
                          ))}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{t('fieldsToFixHint')}</p>
                      </div>
                    ) : null}
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setAction(null)}>{t('cancel')}</Button>
                      <Button size="sm" disabled={complete.isPending || (action.requiresComment && !comment.trim())} onClick={() => complete.mutate()}>{t('confirmAction', { action: action.label })}</Button>
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {billing.data?.length ? (
            <Card>
              <CardHeader><CardTitle>{t('billing')}</CardTitle></CardHeader>
              <CardContent className="space-y-5">
                {billing.data.map((i) => <InvoiceDetail key={i.id} invoice={i} />)}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader><CardTitle>{t('tasks')}</CardTitle></CardHeader>
            <CardContent className="p-0">
              {r.tasks.length ? (
                <ul className="divide-y">
                  {[...r.tasks].reverse().map((task) => (
                    <li key={task.id} className="space-y-1.5 px-5 py-3 text-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div><p className="font-medium">{task.name}</p><p className="text-xs text-muted-foreground">{task.stageName} · {task.queue?.name ?? '—'}</p></div>
                        <TaskStatusBadge status={task.status} />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {task.status === 'COMPLETED' && task.completedBy ? t('doneBy', { name: fullName(task.completedBy), when: task.completedAt ? dateTime(task.completedAt) : '' })
                          : task.assignee ? t('assignedTo', { name: fullName(task.assignee) }) : t('unassigned')}
                      </p>
                      {task.outcome && task.status !== 'OPEN' ? <p className="text-xs">{task.actions.find((a) => a.key === task.outcome)?.label ?? task.outcome}{task.comment ? ` — ${task.comment}` : ''}</p> : null}
                      {task.status === 'OPEN' ? <Due dueAt={task.dueAt} /> : null}
                      <TaskHoldNote task={task} />
                      {task.status === 'OPEN' || task.status === 'ON_HOLD' ? (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {r.can.claim.includes(task.id) ? <Button size="sm" variant="outline" onClick={() => claim.mutate(task.id)} disabled={claim.isPending}><Hand />{t('claim')}</Button> : null}
                          {task.assigneeId === me.id && task.status === 'OPEN' ? <Button size="sm" variant="ghost" onClick={() => release.mutate(task.id)}>{t('release')}</Button> : null}
                          {r.can.reassign ? <Button size="sm" variant="ghost" onClick={() => setReassign(task)}><UserRoundCog />{t('reassign')}</Button> : null}
                          <TaskHoldActions task={task} requestId={r.id} canWork={task.assigneeId === me.id || can('tasks.manage')} />
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : <p className="px-5 py-4 text-sm text-muted-foreground">{r.status === 'DRAFT' ? t('noTasksDraft') : t('noTasks')}</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{t('details')}</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">{t('applicantName')}</dt><dd>{r.applicantName}</dd>
                <dt className="text-muted-foreground">{t('applicantEmail')}</dt><dd className="break-all">{r.applicantEmail ?? '—'}</dd>
                <dt className="text-muted-foreground">{t('col.service')}</dt><dd>{r.service.name}{r.service.active ? null : <Badge variant="dashed" className="ms-2">{t('testRun')}</Badge>}</dd>
                <dt className="text-muted-foreground">{t('process')}</dt><dd>{r.process.name} v{r.process.version}</dd>
                <dt className="text-muted-foreground">{t('col.stage')}</dt><dd>{r.stage?.name ?? '—'}</dd>
                <dt className="text-muted-foreground">{t('created')}</dt><dd>{dateTime(r.createdAt)}</dd>
                <dt className="text-muted-foreground">{t('col.submitted')}</dt><dd>{r.submittedAt ? dateTime(r.submittedAt) : '—'}</dd>
                {r.closedAt ? <><dt className="text-muted-foreground">{t('closed')}</dt><dd>{dateTime(r.closedAt)}</dd></> : null}
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('cancelTitle', { number: r.number })}</DialogTitle><DialogDescription>{t('cancelBody')}</DialogDescription></DialogHeader>
          <Textarea rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder={t('cancelReason')} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>{t('keep')}</Button>
            <Button variant="destructive" disabled={cancel.isPending || cancelReason.trim().length < 3} onClick={() => cancel.mutate()}>{t('cancelRequest')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={deleteOpen} onOpenChange={setDeleteOpen} title={t('deleteDraftTitle')} description={t('deleteDraftBody')} confirmLabel={t('deleteDraft')} cancelLabel={t('keep')} busy={remove.isPending} onConfirm={() => remove.mutate()} />
      <ReassignDialog task={reassign} onClose={() => setReassign(null)} />
    </>
  );
}
