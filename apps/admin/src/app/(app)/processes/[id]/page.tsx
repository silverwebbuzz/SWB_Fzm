'use client';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowDown, ArrowUp, CircleCheck, CircleX, Flag, Plus, Trash2 } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChipsInput } from '@/components/common/chips-input';
import { Field } from '@/components/common/field';
import { PageHeader } from '@/components/common/page-header';
import { toCode } from '@/components/config/create-dialog';
import { VersionBar } from '@/components/config/version-bar';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox, Skeleton } from '@/components/ui/controls';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError } from '@/lib/api';
import type { DefinitionReport, FormDetail, HookDef, Page, ProcessDefinition, ProcessDetail, Queue, Service, Stage, StageAction, TaskTemplate, Template } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';
import { cn } from '@/lib/utils';

const NONE = '__none';
const uniqueKey = (base: string, taken: string[]) => {
  const root = toCode(base) || 'item';
  let k = root;
  for (let i = 2; taken.includes(k); i++) k = `${root}_${i}`;
  return k.slice(0, 40);
};

type Behaviour = 'complete' | 'move' | 'return';
/** System steps (hooks) the API offers, shared by every stage and action editor on the page. */
const HooksContext = createContext<HookDef[]>([]);

function HooksField({ value, on, disabled, onChange }: { value?: string[]; on: 'stage' | 'action'; disabled: boolean; onChange: (v: string[] | undefined) => void }) {
  const t = useTranslations('builder');
  const all = useContext(HooksContext).filter((h) => h.on.includes(on));
  const chosen = value ?? [];
  return (
    <div className="space-y-1">
      <ChipsInput value={chosen} suggestions={all.map((h) => ({ value: h.key, label: h.label }))} disabled={disabled} onChange={(v) => onChange(v.length ? v : undefined)} />
      {chosen.map((k) => {
        const h = all.find((x) => x.key === k);
        return <p key={k} className="text-[11px] text-muted-foreground"><span className="font-mono">{k}</span>: {h ? h.description : t('unknownHook')}</p>;
      })}
    </div>
  );
}

const behaviourOf = (a: StageAction): Behaviour => (a.returnToApplicant ? 'return' : a.to ? 'move' : 'complete');

function ActionRow({ a, stages, emails, readOnly, onChange, onRemove }: { a: StageAction; stages: Stage[]; emails: Template[]; readOnly: boolean; onChange: (a: StageAction) => void; onRemove: () => void }) {
  const t = useTranslations('builder');
  const b = behaviourOf(a);
  return (
    <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-12">
      <Input className="sm:col-span-4" value={a.label} disabled={readOnly} aria-label={t('actionLabel')} onChange={(e) => onChange({ ...a, label: e.target.value })} />
      <Select value={b} disabled={readOnly} onValueChange={(v) => onChange({ ...a, to: v === 'move' ? a.to ?? stages[0]?.key : undefined, returnToApplicant: v === 'return' ? true : undefined, requiresComment: v === 'return' ? true : a.requiresComment })}>
        <SelectTrigger className="sm:col-span-4"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="complete">{t('behaviour.complete')}</SelectItem>
          <SelectItem value="move">{t('behaviour.move')}</SelectItem>
          <SelectItem value="return">{t('behaviour.return')}</SelectItem>
        </SelectContent>
      </Select>
      {b === 'move' ? (
        <Select value={a.to ?? ''} disabled={readOnly} onValueChange={(v) => onChange({ ...a, to: v })}>
          <SelectTrigger className="sm:col-span-4"><SelectValue placeholder={t('chooseStage')} /></SelectTrigger>
          <SelectContent>{stages.map((s) => <SelectItem key={s.key} value={s.key}>{s.name}</SelectItem>)}</SelectContent>
        </Select>
      ) : <span className="hidden sm:col-span-4 sm:block" />}
      <Select value={a.style ?? 'default'} disabled={readOnly} onValueChange={(v) => onChange({ ...a, style: v as StageAction['style'] })}>
        <SelectTrigger className="sm:col-span-3"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="primary">{t('style.primary')}</SelectItem>
          <SelectItem value="default">{t('style.default')}</SelectItem>
          <SelectItem value="danger">{t('style.danger')}</SelectItem>
        </SelectContent>
      </Select>
      <label className="flex items-center gap-2 text-xs sm:col-span-3">
        <Checkbox checked={!!a.requiresComment} disabled={readOnly} onCheckedChange={(c) => onChange({ ...a, requiresComment: !!c || undefined })} />{t('requiresComment')}
      </label>
      <div className="flex min-w-0 items-center gap-2 sm:col-span-5">
        <span className="shrink-0 text-xs text-muted-foreground">{t('emailApplicant')}</span>
        <Select value={a.email ?? NONE} disabled={readOnly} onValueChange={(v) => onChange({ ...a, email: v === NONE ? undefined : v })}>
          <SelectTrigger className="h-8 w-full min-w-0"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{t('noEmail')}</SelectItem>
            {emails.map((e) => <SelectItem key={e.code} value={e.code}>{e.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <Button type="button" variant="ghost" size="icon-sm" className="justify-self-end sm:col-span-1" disabled={readOnly} onClick={onRemove} aria-label={t('remove')}><Trash2 /></Button>
      <div className="sm:col-span-12">
        <p className="mb-1 text-xs text-muted-foreground">{t('actionHooks')}</p>
        <HooksField value={a.hooks} on="action" disabled={readOnly} onChange={(v) => onChange({ ...a, hooks: v })} />
      </div>
      <p className="font-mono text-[11px] text-muted-foreground sm:col-span-12">{t('key')}: {a.key}</p>
    </div>
  );
}

function TaskEditor({ task, stages, queues, emails, readOnly, onChange, onRemove }: { task: TaskTemplate; stages: Stage[]; queues: Queue[]; emails: Template[]; readOnly: boolean; onChange: (t: TaskTemplate) => void; onRemove: () => void }) {
  const t = useTranslations('builder');
  const setAction = (i: number, a: StageAction) => onChange({ ...task, actions: task.actions.map((x, j) => (j === i ? a : x)) });
  return (
    <div className="space-y-3 rounded-lg border border-dashed p-4">
      <div className="grid gap-3 sm:grid-cols-12">
        <Field label={t('taskName')} className="sm:col-span-4"><Input value={task.name} disabled={readOnly} onChange={(e) => onChange({ ...task, name: e.target.value })} /></Field>
        <Field label={t('queue')} className="sm:col-span-3">
          <Select value={task.queue || undefined} disabled={readOnly} onValueChange={(v) => onChange({ ...task, queue: v })}>
            <SelectTrigger><SelectValue placeholder={t('chooseQueue')} /></SelectTrigger>
            <SelectContent>{queues.map((q) => <SelectItem key={q.code} value={q.code}>{q.name}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label={t('assignment')} className="sm:col-span-3">
          <Select value={task.assignment} disabled={readOnly} onValueChange={(v) => onChange({ ...task, assignment: v as TaskTemplate['assignment'] })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="AUTO">{t('auto')}</SelectItem><SelectItem value="MANUAL">{t('manual')}</SelectItem></SelectContent>
          </Select>
        </Field>
        <Field label={t('slaHours')} className="sm:col-span-2" hint={t('slaHint')}><Input type="number" min={0} step={0.5} value={task.slaHours ?? ''} disabled={readOnly} onChange={(e) => onChange({ ...task, slaHours: e.target.value ? Number(e.target.value) : undefined })} /></Field>
      </div>
      <Field label={t('instructions')}><Textarea rows={2} value={task.instructions ?? ''} disabled={readOnly} onChange={(e) => onChange({ ...task, instructions: e.target.value || undefined })} /></Field>
      <div className="space-y-2">
        <p className="text-sm font-medium">{t('actions')}</p>
        {task.actions.map((a, i) => (
          <ActionRow key={i} a={a} stages={stages} emails={emails} readOnly={readOnly} onChange={(x) => setAction(i, x)} onRemove={() => onChange({ ...task, actions: task.actions.filter((_, j) => j !== i) })} />
        ))}
        {!readOnly ? (
          <Button type="button" variant="outline" size="sm" onClick={() => onChange({ ...task, actions: [...task.actions, { key: uniqueKey('action', task.actions.map((x) => x.key)), label: t('newAction') }] })}><Plus />{t('addAction')}</Button>
        ) : null}
      </div>
      <div className="flex items-center justify-between">
        <p className="font-mono text-[11px] text-muted-foreground">{t('key')}: {task.key}</p>
        {!readOnly ? <Button type="button" variant="ghost" size="sm" onClick={onRemove}><Trash2 />{t('removeTask')}</Button> : null}
      </div>
    </div>
  );
}

function StageEditor({
  stage, index, def, queues, templates, fieldKeys, readOnly, onChange, onMove, onRemove, onMakeInitial,
}: {
  stage: Stage; index: number; def: ProcessDefinition; queues: Queue[]; templates: Template[]; fieldKeys: { value: string; label: string }[];
  readOnly: boolean; onChange: (s: Stage) => void; onMove: (d: -1 | 1) => void; onRemove: () => void; onMakeInitial: () => void;
}) {
  const t = useTranslations('builder');
  const others = def.stages.filter((s) => s.key !== stage.key);
  const tpl = (channel: Template['channel']) => templates.filter((x) => x.channel === channel).map((x) => ({ value: x.code, label: x.name }));
  const isInitial = def.initialStage === stage.key;
  return (
    <Card className={cn(stage.type === 'END' && 'border-dashed')}>
      <CardHeader className="flex-row items-center gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums">{index + 1}</span>
        <Input className="h-8 max-w-xs font-semibold" value={stage.name} disabled={readOnly} onChange={(e) => onChange({ ...stage, name: e.target.value })} aria-label={t('stageName')} />
        <Select value={stage.type} disabled={readOnly || isInitial} onValueChange={(v) => onChange(v === 'END' ? { ...stage, type: 'END', tasks: [], next: undefined, outcome: stage.outcome ?? 'COMPLETED' } : { ...stage, type: 'WORK', outcome: undefined })}>
          <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="WORK">{t('workStage')}</SelectItem><SelectItem value="END">{t('endStage')}</SelectItem></SelectContent>
        </Select>
        {isInitial ? <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-primary px-2 py-0.5 text-xs text-primary-foreground"><Flag className="size-3" />{t('firstStage')}</span> : null}
        <div className="ms-auto flex gap-1">
          {!readOnly && stage.type === 'WORK' && !isInitial ? <Button type="button" variant="ghost" size="sm" onClick={onMakeInitial}>{t('makeFirst')}</Button> : null}
          {!readOnly ? (
            <>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => onMove(-1)} aria-label={t('moveUp')}><ArrowUp /></Button>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => onMove(1)} aria-label={t('moveDown')}><ArrowDown /></Button>
              <Button type="button" variant="ghost" size="icon-sm" onClick={onRemove} disabled={isInitial} aria-label={t('removeStage')}><Trash2 /></Button>
            </>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t('customerLabel')} hint={t('customerLabelHint')}><Input value={stage.customerLabel ?? ''} disabled={readOnly} onChange={(e) => onChange({ ...stage, customerLabel: e.target.value || undefined })} /></Field>
          {stage.type === 'END' ? (
            <Field label={t('outcome')}>
              <Select value={stage.outcome ?? 'COMPLETED'} disabled={readOnly} onValueChange={(v) => onChange({ ...stage, outcome: v as Stage['outcome'] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{(['COMPLETED', 'REJECTED', 'CANCELLED'] as const).map((o) => <SelectItem key={o} value={o}>{t(`outcomeOf.${o}`)}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          ) : (
            <Field label={t('next')} hint={t('nextHint')}>
              <Select value={stage.next ?? NONE} disabled={readOnly} onValueChange={(v) => onChange({ ...stage, next: v === NONE ? undefined : v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t('noNext')}</SelectItem>
                  {others.map((s) => <SelectItem key={s.key} value={s.key}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field label={t('key')}><Input dir="ltr" className="font-mono" value={stage.key} disabled readOnly /></Field>
        </div>

        {stage.type === 'WORK' ? (
          <div className="space-y-3">
            {stage.tasks.map((task, i) => (
              <TaskEditor key={i} task={task} stages={others} queues={queues} emails={templates.filter((x) => x.channel === 'EMAIL')} readOnly={readOnly}
                onChange={(x) => onChange({ ...stage, tasks: stage.tasks.map((y, j) => (j === i ? x : y)) })}
                onRemove={() => onChange({ ...stage, tasks: stage.tasks.filter((_, j) => j !== i) })} />
            ))}
            {!readOnly ? (
              <Button type="button" variant="outline" size="sm" onClick={() => onChange({
                ...stage,
                tasks: [...stage.tasks, { key: uniqueKey('task', stage.tasks.map((x) => x.key)), name: t('newTask'), queue: queues[0]?.code ?? '', assignment: 'AUTO', actions: [{ key: 'done', label: t('defaultDone'), style: 'primary' }] }],
              })}><Plus />{t('addTask')}</Button>
            ) : null}
            {stage.tasks.length > 1 ? <p className="text-xs text-muted-foreground">{t('parallelHint')}</p> : null}
          </div>
        ) : null}

        <details className="rounded-md border px-4 py-3" open={!!(stage.hooks?.length || stage.documents?.length || stage.emails?.length || stage.whatsapp?.length || stage.editableFields?.length || stage.hiddenFields?.length)}>
          <summary className="cursor-pointer text-sm font-medium">{t('onEntry')}</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label={t('documents')} hint={t('documentsHint')}><ChipsInput value={stage.documents ?? []} suggestions={tpl('DOCUMENT')} disabled={readOnly} onChange={(v) => onChange({ ...stage, documents: v.length ? v : undefined })} /></Field>
            <Field label={t('emails')} hint={t('emailsHint')}><ChipsInput value={stage.emails ?? []} suggestions={tpl('EMAIL')} disabled={readOnly} onChange={(v) => onChange({ ...stage, emails: v.length ? v : undefined })} /></Field>
            <Field label={t('stageHooks')} hint={t('stageHooksHint')} className="sm:col-span-2"><HooksField value={stage.hooks} on="stage" disabled={readOnly} onChange={(v) => onChange({ ...stage, hooks: v })} /></Field>
            <Field label={t('whatsapp')} hint={t('whatsappHint')}><ChipsInput value={stage.whatsapp ?? []} suggestions={tpl('WHATSAPP')} disabled={readOnly} onChange={(v) => onChange({ ...stage, whatsapp: v.length ? v : undefined })} /></Field>
            {stage.type === 'WORK' ? (
              <>
                <Field label={t('editableFields')} hint={t('editableFieldsHint')}><ChipsInput value={stage.editableFields ?? []} suggestions={fieldKeys} disabled={readOnly} onChange={(v) => onChange({ ...stage, editableFields: v.length ? v : undefined })} /></Field>
                <Field label={t('hiddenFields')} hint={t('hiddenFieldsHint')}><ChipsInput value={stage.hiddenFields ?? []} suggestions={fieldKeys} disabled={readOnly} onChange={(v) => onChange({ ...stage, hiddenFields: v.length ? v : undefined })} /></Field>
              </>
            ) : null}
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

/** Text overview of where each stage can lead. */
function FlowSummary({ def }: { def: ProcessDefinition }) {
  const t = useTranslations('builder');
  const name = (k?: string) => def.stages.find((s) => s.key === k)?.name ?? k ?? '?';
  return (
    <ol className="space-y-3 text-sm">
      {def.stages.map((s) => (
        <li key={s.key}>
          <p className="font-medium">{s.name}{s.type === 'END' ? <span className="text-muted-foreground"> · {t(`outcomeOf.${s.outcome ?? 'COMPLETED'}`)}</span> : null}</p>
          {s.type === 'WORK' ? (
            <ul className="ms-3 mt-1 space-y-0.5 border-s ps-3 text-xs text-muted-foreground">
              {s.tasks.flatMap((task) => task.actions.map((a) => (
                <li key={`${task.key}.${a.key}`}>{a.label} <span className="inline-block rtl:rotate-180">→</span> {a.returnToApplicant ? t('flowApplicant') : a.to ? name(a.to) : t('flowComplete', { next: name(s.next) })}</li>
              )))}
            </ul>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export default function ProcessEditorPage() {
  const t = useTranslations('builder');
  const tc = useTranslations('config');
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const can = useCan();
  const proc = useQuery({ queryKey: ['process', id], queryFn: () => api<ProcessDetail>(`/processes/${id}`) });
  const queues = useQuery({ queryKey: ['queues'], queryFn: () => api<Queue[]>('/queues') });
  const templates = useQuery({ queryKey: ['templates', 'all'], queryFn: () => api<Page<Template>>('/templates?pageSize=100'), enabled: can('templates.view') });
  const services = useQuery({ queryKey: ['services'], queryFn: () => api<Page<Service>>('/services?pageSize=100'), enabled: can('services.view') });
  const hooks = useQuery({ queryKey: ['process-hooks'], queryFn: () => api<HookDef[]>('/processes/hooks'), staleTime: Infinity });
  const formIds = [...new Set((services.data?.items ?? []).filter((s) => s.processId === id && s.formId).map((s) => s.formId!))];
  const forms = useQueries({ queries: formIds.map((f) => ({ queryKey: ['form', f], queryFn: () => api<FormDetail>(`/forms/${f}`), enabled: can('forms.view') })) });
  const fieldKeys = useMemo(() => {
    const out = new Map<string, string>();
    for (const f of forms) {
      const v = f.data?.versions.find((x) => x.status === 'PUBLISHED') ?? f.data?.versions[0];
      v?.schema.sections.flatMap((s) => s.fields).filter((x) => x.type !== 'info').forEach((x) => out.set(x.key, x.label));
    }
    return [...out].map(([value, label]) => ({ value, label }));
  }, [forms]);

  const [versionId, setVersionId] = useState<string>('');
  const [def, setDef] = useState<ProcessDefinition | null>(null);
  const [dirty, setDirty] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [meta, setMeta] = useState({ name: '', description: '' });

  const version = proc.data?.versions.find((v) => v.id === versionId);
  useEffect(() => {
    if (!proc.data) return;
    const pick = proc.data.versions.find((v) => v.id === versionId) ?? proc.data.versions.find((v) => v.status === 'DRAFT') ?? proc.data.versions[0];
    if (pick.id !== versionId) setVersionId(pick.id);
    if (!dirty) setDef(structuredClone(pick.definition));
    setMeta({ name: proc.data.name, description: proc.data.description ?? '' });
  }, [proc.data, versionId, dirty]);

  const debounced = useDebounced(def, 500);
  const report = useQuery({
    queryKey: ['process-validate', debounced],
    queryFn: () => api<DefinitionReport>('/processes/validate', { method: 'POST', json: { definition: debounced } }),
    enabled: !!debounced,
    placeholderData: (p) => p,
  });

  const readOnly = !can('processes.manage') || version?.status !== 'DRAFT';
  const onError = (e: unknown) => toast.error(e instanceof ApiError ? e.message : tc('error'));
  const reload = () => { setDirty(false); qc.invalidateQueries({ queryKey: ['process', id] }); qc.invalidateQueries({ queryKey: ['processes'] }); };
  const save = useMutation({ mutationFn: () => api(`/processes/${id}/versions/${versionId}`, { method: 'PUT', json: { definition: def } }), onSuccess: () => { toast.success(tc('draftSaved')); reload(); }, onError });
  const publish = useMutation({
    mutationFn: async () => { if (dirty) await api(`/processes/${id}/versions/${versionId}`, { method: 'PUT', json: { definition: def } }); return api(`/processes/${id}/versions/${versionId}/publish`, { method: 'POST' }); },
    onSuccess: () => { toast.success(tc('published')); reload(); }, onError,
  });
  const newDraft = useMutation({ mutationFn: () => api<ProcessDetail>(`/processes/${id}/versions`, { method: 'POST' }), onSuccess: (p) => { setVersionId(p.versions[0].id); reload(); }, onError });
  const discard = useMutation({ mutationFn: () => api<ProcessDetail>(`/processes/${id}/versions/${versionId}`, { method: 'DELETE' }), onSuccess: (p) => { setVersionId(p.versions[0].id); reload(); }, onError });
  const saveMeta = useMutation({ mutationFn: () => api(`/processes/${id}`, { method: 'PATCH', json: meta }), onSuccess: () => { toast.success(tc('saved')); reload(); }, onError });
  const remove = useMutation({ mutationFn: () => api(`/processes/${id}`, { method: 'DELETE' }), onSuccess: () => router.push('/processes'), onError: (e) => { setDeleting(false); onError(e); } });

  if (!proc.data || !def) return <Skeleton className="h-96 w-full" />;
  const update = (d: ProcessDefinition) => { setDef(d); setDirty(true); };
  const setStage = (i: number, s: Stage) => update({ ...def, stages: def.stages.map((x, j) => (j === i ? s : x)) });
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= def.stages.length) return;
    const stages = [...def.stages];
    [stages[i], stages[j]] = [stages[j], stages[i]];
    update({ ...def, stages });
  };
  const removeStage = (i: number) => {
    const key = def.stages[i].key;
    update({
      ...def,
      stages: def.stages.filter((_, j) => j !== i).map((s) => ({ ...s, next: s.next === key ? undefined : s.next, tasks: s.tasks.map((tk) => ({ ...tk, actions: tk.actions.map((a) => (a.to === key ? { ...a, to: undefined } : a)) })) })),
    });
  };
  const addStage = (type: Stage['type']) => {
    const key = uniqueKey(type === 'END' ? 'end' : 'stage', def.stages.map((s) => s.key));
    update({ ...def, stages: [...def.stages, type === 'END' ? { key, name: t('newEndStage'), type, outcome: 'COMPLETED', tasks: [] } : { key, name: t('newStage'), type, tasks: [] }] });
  };

  const r = report.data;
  return (
    <HooksContext.Provider value={hooks.data ?? []}>
      <PageHeader back={{ href: '/processes', label: tc('processesTitle') }} title={proc.data.name} description={<span className="font-mono">{proc.data.code}</span>}
        actions={can('processes.manage') ? <Button variant="ghost" onClick={() => setDeleting(true)}><Trash2 />{tc('delete')}</Button> : null} />
      <VersionBar
        versions={proc.data.versions} selectedId={versionId} onSelect={(v) => { setDirty(false); setVersionId(v); }}
        canManage={can('processes.manage')} dirty={dirty} busy={save.isPending || publish.isPending || newDraft.isPending || discard.isPending}
        onSave={() => save.mutate()} onPublish={() => publish.mutate()} onNewDraft={() => newDraft.mutate()} onDiscard={() => discard.mutate()} publishBlocked={!!r && !r.valid}
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          {def.stages.map((s, i) => (
            <StageEditor key={s.key} stage={s} index={i} def={def} queues={queues.data ?? []} templates={templates.data?.items ?? []} fieldKeys={fieldKeys} readOnly={readOnly}
              onChange={(x) => setStage(i, x)} onMove={(d) => move(i, d)} onRemove={() => removeStage(i)} onMakeInitial={() => update({ ...def, initialStage: s.key })} />
          ))}
          {!readOnly ? (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => addStage('WORK')}><Plus />{t('addStage')}</Button>
              <Button variant="outline" onClick={() => addStage('END')}><Plus />{t('addEndStage')}</Button>
            </div>
          ) : null}
        </div>
        <div className="space-y-6">
          <Card className={cn(r && !r.valid && 'border-2 border-destructive')}>
            <CardHeader><CardTitle className="flex items-center gap-2">{r?.valid ? <CircleCheck className="size-4" /> : <CircleX className="size-4" />}{r?.valid ? t('checksPass') : t('checksFail')}</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {r?.errors.map((e) => <p key={e} className="flex gap-2 font-medium"><CircleX className="mt-0.5 size-4 shrink-0" />{e}</p>)}
              {r?.warnings.map((w) => <p key={w} className="flex gap-2 text-muted-foreground"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{w}</p>)}
              {r && !r.errors.length && !r.warnings.length ? <p className="text-muted-foreground">{t('noIssues')}</p> : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{t('flow')}</CardTitle><CardDescription>{t('flowHint')}</CardDescription></CardHeader>
            <CardContent><FlowSummary def={def} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{tc('details')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <Field label={tc('name')}><Input value={meta.name} disabled={!can('processes.manage')} onChange={(e) => setMeta({ ...meta, name: e.target.value })} /></Field>
              <Field label={tc('description')}><Textarea rows={2} value={meta.description} disabled={!can('processes.manage')} onChange={(e) => setMeta({ ...meta, description: e.target.value })} /></Field>
              {can('processes.manage') ? <Button size="sm" variant="outline" onClick={() => saveMeta.mutate()} disabled={saveMeta.isPending}>{tc('save')}</Button> : null}
              {proc.data.services.length ? <p className="text-xs text-muted-foreground">{tc('usedBy', { names: proc.data.services.map((s) => s.name).join(', ') })}</p> : null}
            </CardContent>
          </Card>
        </div>
      </div>
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={tc('deleteProcessTitle')} description={tc('deleteProcessBody', { name: proc.data.name })} confirmLabel={tc('delete')} cancelLabel={tc('cancel')} busy={remove.isPending} onConfirm={() => remove.mutate()} />
    </HooksContext.Provider>
  );
}
