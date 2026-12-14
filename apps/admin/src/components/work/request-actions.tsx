'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Ban, Check, Pause, Pencil, Play, RotateCcw, Zap } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { fieldErrorsOf, FormRenderer, FormValues, visibleValues } from '@/components/common/form-renderer';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { RequestDetail, RequestTask, RulesResponse } from '@/lib/types';

/** Business rules of the tenant (Settings → Business rules), shared by every screen that needs them. */
export function useRules() {
  return useQuery({ queryKey: ['business-rules'], queryFn: () => api<RulesResponse>('/tenant/rules'), staleTime: 60_000 });
}

function useRefresh(requestId: string) {
  const qc = useQueryClient();
  return () => {
    for (const key of [['request', requestId], ['request-events', requestId], ['tasks'], ['task-counts'], ['requests'], ['cancellations'], ['reopen-stages', requestId]]) qc.invalidateQueries({ queryKey: key });
  };
}

const errText = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/** A dialog asking for a reason (required when Business rules say so), with optional extra fields above it. */
function ReasonDialog({ open, onOpenChange, title, description, confirmLabel, destructive, busy, onConfirm, children, reasonLabel, forceReason }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; confirmLabel: string; destructive?: boolean; busy?: boolean;
  onConfirm: (reason: string) => void; children?: React.ReactNode; reasonLabel?: string; forceReason?: boolean;
}) {
  const t = useTranslations('backoffice');
  const rules = useRules();
  const [reason, setReason] = useState('');
  useEffect(() => { if (open) setReason(''); }, [open]);
  const required = forceReason || (rules.data?.rules.requests.reasonRequired ?? true);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle>{description ? <DialogDescription>{description}</DialogDescription> : null}</DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!required || reason.trim()) onConfirm(reason.trim()); }}>
          {children}
          <Field label={`${reasonLabel ?? t('reason')}${required ? ' *' : ` (${t('optional')})`}`} htmlFor="reason">
            <Textarea id="reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('cancel')}</Button>
            <Button type="submit" variant={destructive ? 'destructive' : 'default'} disabled={busy || (required && !reason.trim())}>{confirmLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Header actions on a request: fast track, send back to an earlier stage, update answers. */
export function RequestBackOfficeActions({ r }: { r: RequestDetail }) {
  const t = useTranslations('backoffice');
  const refresh = useRefresh(r.id);
  const rules = useRules();
  const open = r.status === 'IN_PROGRESS' || r.status === 'NEED_MORE_INFO';
  const [dialog, setDialog] = useState<'fast' | 'reopen' | 'answers' | null>(null);
  const [stageKey, setStageKey] = useState('');
  const stages = useQuery({ queryKey: ['reopen-stages', r.id, r.stageKey], queryFn: () => api<{ key: string; name: string }[]>(`/requests/${r.id}/reopen-stages`), enabled: r.status === 'IN_PROGRESS' });
  useEffect(() => { if (dialog === 'reopen') setStageKey(stages.data?.[stages.data.length - 1]?.key ?? ''); }, [dialog, stages.data]);

  const fast = useMutation({
    mutationFn: (reason: string) => api(`/requests/${r.id}/fast-track`, { method: 'POST', json: { on: !r.fastTrack, reason: reason || undefined } }),
    onSuccess: () => { toast.success(r.fastTrack ? t('fastTrackRemoved') : t('fastTracked')); setDialog(null); refresh(); },
    onError: (e) => toast.error(errText(e, t('error'))),
  });
  const reopen = useMutation({
    mutationFn: (reason: string) => api(`/requests/${r.id}/reopen`, { method: 'POST', json: { stageKey, reason: reason || undefined } }),
    onSuccess: () => { toast.success(t('reopened')); setDialog(null); refresh(); },
    onError: (e) => toast.error(errText(e, t('error'))),
  });

  if (!open) return null;
  const share = rules.data?.rules.requests.fastTrackSlaPercent ?? 50;
  return (
    <>
      <Button variant={r.fastTrack ? 'default' : 'outline'} onClick={() => setDialog('fast')}><Zap />{r.fastTrack ? t('fastTrackOn') : t('fastTrack')}</Button>
      {stages.data?.length ? <Button variant="outline" onClick={() => setDialog('reopen')}><RotateCcw />{t('reopen')}</Button> : null}
      {r.source === 'FORM' && r.form ? <Button variant="outline" onClick={() => setDialog('answers')}><Pencil />{t('updateAnswers')}</Button> : null}

      <ReasonDialog
        open={dialog === 'fast'} onOpenChange={(o) => !o && setDialog(null)} busy={fast.isPending} onConfirm={(reason) => fast.mutate(reason)}
        title={r.fastTrack ? t('fastTrackOffTitle', { number: r.number }) : t('fastTrackTitle', { number: r.number })}
        description={r.fastTrack ? t('fastTrackOffBody') : t('fastTrackBody', { share })}
        confirmLabel={r.fastTrack ? t('removeFastTrack') : t('fastTrack')}
      />
      <ReasonDialog
        open={dialog === 'reopen'} onOpenChange={(o) => !o && setDialog(null)} busy={reopen.isPending || !stageKey} onConfirm={(reason) => reopen.mutate(reason)}
        title={t('reopenTitle', { number: r.number })} description={t('reopenBody')} confirmLabel={t('reopen')}
      >
        <Field label={t('backTo')}>
          <Select value={stageKey} onValueChange={setStageKey}>
            <SelectTrigger aria-label={t('backTo')}><SelectValue /></SelectTrigger>
            <SelectContent>{stages.data?.map((s) => <SelectItem key={s.key} value={s.key}>{s.name}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
      </ReasonDialog>
      {dialog === 'answers' ? <AnswersDialog r={r} onClose={() => setDialog(null)} onSaved={refresh} /> : null}
    </>
  );
}

/** "Update master data": staff correct any answer on an open request; each change is logged with its old value. */
function AnswersDialog({ r, onClose, onSaved }: { r: RequestDetail; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations('backoffice');
  const rules = useRules();
  const [values, setValues] = useState<FormValues>(r.data);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const required = rules.data?.rules.requests.reasonRequired ?? true;
  const save = useMutation({
    mutationFn: () => {
      const clean = visibleValues(r.form!.schema, values);
      const changed = Object.fromEntries(Object.entries(clean).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(r.data[k])));
      return api<RequestDetail>(`/requests/${r.id}/answers`, { method: 'POST', json: { data: changed, reason: reason.trim() || undefined } });
    },
    onSuccess: () => { toast.success(t('answersUpdated')); onSaved(); onClose(); },
    onError: (e) => { setErrors(fieldErrorsOf(e)); toast.error(errText(e, t('error'))); },
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>{t('answersTitle', { number: r.number })}</DialogTitle><DialogDescription>{t('answersBody')}</DialogDescription></DialogHeader>
        <FormRenderer schema={r.form!.schema} values={values} errors={errors} editable={() => true}
          onChange={(k, v) => { setValues((p) => ({ ...p, [k]: v })); setErrors((e) => { const n = { ...e }; delete n[k]; return n; }); }} />
        <Field label={`${t('reason')}${required ? ' *' : ` (${t('optional')})`}`} htmlFor="answers-reason">
          <Textarea id="answers-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t('cancel')}</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending || (required && !reason.trim())}>{t('saveAnswers')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Banner on a request whose customer asked to cancel; staff with requests.cancel accept or decline here. */
export function CancellationBanner({ r, canDecide }: { r: RequestDetail; canDecide: boolean }) {
  const t = useTranslations('backoffice');
  const { dateTime } = useDates();
  const refresh = useRefresh(r.id);
  const [dialog, setDialog] = useState<'accept' | 'decline' | null>(null);
  const decide = useMutation({
    mutationFn: ({ accept, note }: { accept: boolean; note: string }) => api(`/requests/${r.id}/cancellation`, { method: 'POST', json: { accept, note: note || undefined } }),
    onSuccess: (_, v) => { toast.success(v.accept ? t('cancelAccepted') : t('cancelDeclined')); setDialog(null); refresh(); },
    onError: (e) => toast.error(errText(e, t('error'))),
  });
  if (!r.cancelRequestedAt || !(r.status === 'IN_PROGRESS' || r.status === 'NEED_MORE_INFO')) return null;
  return (
    <Card className="border-2 border-foreground">
      <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{t('cancelAsked', { when: dateTime(r.cancelRequestedAt) })}</p>
          {r.cancelReason ? <p className="text-sm whitespace-pre-wrap">{r.cancelReason}</p> : null}
        </div>
        {canDecide ? (
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" size="sm" onClick={() => setDialog('decline')}>{t('decline')}</Button>
            <Button variant="destructive" size="sm" onClick={() => setDialog('accept')}><Ban />{t('acceptCancel')}</Button>
          </div>
        ) : null}
      </CardContent>
      <ReasonDialog open={dialog === 'accept'} onOpenChange={(o) => !o && setDialog(null)} destructive busy={decide.isPending}
        title={t('acceptTitle', { number: r.number })} description={t('acceptBody')} confirmLabel={t('acceptCancel')} reasonLabel={t('noteInternal')}
        onConfirm={(note) => decide.mutate({ accept: true, note })} />
      <ReasonDialog open={dialog === 'decline'} onOpenChange={(o) => !o && setDialog(null)} busy={decide.isPending} forceReason
        title={t('declineTitle', { number: r.number })} description={t('declineBody')} confirmLabel={t('decline')} reasonLabel={t('noteCustomer')}
        onConfirm={(note) => decide.mutate({ accept: false, note })} />
    </Card>
  );
}

/** Hold, resume and "do later" on one task, for the staff member working it (or a manager). */
export function TaskHoldActions({ task, requestId, canWork }: { task: RequestTask; requestId: string; canWork: boolean }) {
  const t = useTranslations('backoffice');
  const refresh = useRefresh(requestId);
  const rules = useRules();
  const [dialog, setDialog] = useState<'hold' | 'defer' | null>(null);
  const [until, setUntil] = useState('');
  const onError = (e: unknown) => toast.error(errText(e, t('error')));
  const hold = useMutation({ mutationFn: (reason: string) => api(`/tasks/${task.id}/hold`, { method: 'POST', json: { reason: reason || undefined } }), onSuccess: () => { toast.success(t('held')); setDialog(null); refresh(); }, onError });
  const resume = useMutation({ mutationFn: () => api(`/tasks/${task.id}/resume`, { method: 'POST' }), onSuccess: () => { toast.success(t('resumed')); refresh(); }, onError });
  const defer = useMutation({
    mutationFn: (v: string | null) => api(`/tasks/${task.id}/defer`, { method: 'POST', json: { until: v ? new Date(v).toISOString() : null } }),
    onSuccess: (_, v) => { toast.success(v ? t('deferred') : t('undeferred')); setDialog(null); refresh(); },
    onError,
  });
  if (!canWork) return null;
  const max = rules.data?.rules.requests.maxDeferDays ?? 90;
  const later = task.deferredUntil && new Date(task.deferredUntil) > new Date();
  return (
    <>
      {task.status === 'OPEN' ? <Button size="sm" variant="ghost" onClick={() => setDialog('hold')}><Pause />{t('hold')}</Button> : null}
      {task.status === 'ON_HOLD' && task.holdKind === 'STAFF' ? <Button size="sm" variant="outline" onClick={() => resume.mutate()} disabled={resume.isPending}><Play />{t('resume')}</Button> : null}
      {task.status === 'OPEN' && !later ? <Button size="sm" variant="ghost" onClick={() => { setUntil(''); setDialog('defer'); }}><CalendarClock />{t('doLater')}</Button> : null}
      {task.status === 'OPEN' && later ? <Button size="sm" variant="ghost" onClick={() => defer.mutate(null)} disabled={defer.isPending}><Check />{t('bringBack')}</Button> : null}

      <ReasonDialog open={dialog === 'hold'} onOpenChange={(o) => !o && setDialog(null)} busy={hold.isPending} onConfirm={(reason) => hold.mutate(reason)}
        title={t('holdTitle', { name: task.name })} description={t('holdBody')} confirmLabel={t('hold')} />
      <Dialog open={dialog === 'defer'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('deferTitle', { name: task.name })}</DialogTitle><DialogDescription>{t('deferBody', { days: max })}</DialogDescription></DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (until) defer.mutate(until); }}>
            <Field label={t('until')} htmlFor="defer-until"><Input id="defer-until" type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} required /></Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialog(null)}>{t('cancel')}</Button>
              <Button type="submit" disabled={!until || defer.isPending}>{t('doLater')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** One line under a task: why it is on hold, or until when it was moved to later. */
export function TaskHoldNote({ task }: { task: Pick<RequestTask, 'status' | 'holdKind' | 'holdReason' | 'deferredUntil'> }) {
  const t = useTranslations('backoffice');
  const { dateTime } = useDates();
  if (task.status === 'ON_HOLD') return <p className="text-xs">{task.holdKind === 'STAFF' ? t('heldByStaff', { reason: task.holdReason ?? '—' }) : t('waitingApplicant')}</p>;
  if (task.status === 'OPEN' && task.deferredUntil && new Date(task.deferredUntil) > new Date()) return <p className="text-xs">{t('laterUntil', { when: dateTime(task.deferredUntil) })}</p>;
  return null;
}
