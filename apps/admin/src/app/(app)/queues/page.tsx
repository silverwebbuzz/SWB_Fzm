'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, Rows3 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/common/data-table';
import { Field } from '@/components/common/field';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { useRoles } from '@/components/common/role-picker';
import { toCode } from '@/components/config/create-dialog';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/controls';
import { ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import type { Queue } from '@/lib/types';

function QueueDialog({ queue, open, onOpenChange }: { queue: Queue | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations('config');
  const qc = useQueryClient();
  const roles = useRoles();
  const [name, setName] = useState(queue?.name ?? '');
  const [code, setCode] = useState(queue?.code ?? '');
  const [description, setDescription] = useState(queue?.description ?? '');
  const [roleIds, setRoleIds] = useState<string[]>(queue?.roleIds ?? []);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const done = (msg: string) => { toast.success(msg); qc.invalidateQueries({ queryKey: ['queues'] }); onOpenChange(false); };
  const onError = (e: unknown) => toast.error(e instanceof ApiError ? e.message : t('error'));
  const save = useMutation({
    mutationFn: () => (queue ? api(`/queues/${queue.id}`, { method: 'PATCH', json: { name, description, roleIds } }) : api('/queues', { method: 'POST', json: { name, code, description, roleIds } })),
    onSuccess: () => done(t('saved')), onError,
  });
  const remove = useMutation({ mutationFn: () => api(`/queues/${queue!.id}`, { method: 'DELETE' }), onSuccess: () => done(t('deleted')), onError: (e) => { setConfirmDelete(false); onError(e); } });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader><DialogTitle>{queue ? queue.name : t('newQueue')}</DialogTitle><DialogDescription>{t('queueHint')}</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('name')} htmlFor="qn"><Input id="qn" value={name} required minLength={2} onChange={(e) => { setName(e.target.value); if (!queue) setCode(toCode(e.target.value)); }} /></Field>
            <Field label={t('code')} htmlFor="qc" hint={queue ? t('codeLocked') : undefined}><Input id="qc" dir="ltr" className="font-mono" value={code} disabled={!!queue} required onChange={(e) => setCode(e.target.value)} /></Field>
          </div>
          <Field label={t('description')} htmlFor="qd"><Textarea id="qd" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <Field label={t('queueRoles')} hint={t('queueRolesHint')}>
            <div className="grid max-h-56 gap-2 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
              {roles.data?.map((r) => (
                <label key={r.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={roleIds.includes(r.id)} onCheckedChange={(c) => setRoleIds((p) => (c ? [...p, r.id] : p.filter((x) => x !== r.id)))} />{r.name}
                </label>
              ))}
            </div>
          </Field>
          <DialogFooter className="sm:justify-between">
            {queue ? <Button type="button" variant="ghost" onClick={() => setConfirmDelete(true)}>{t('delete')}</Button> : <span />}
            <div className="flex gap-2"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('cancel')}</Button><Button type="submit" disabled={save.isPending}>{t('save')}</Button></div>
          </DialogFooter>
        </form>
        {queue ? <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} title={t('deleteQueueTitle')} description={t('deleteQueueBody', { name: queue.name })} confirmLabel={t('delete')} cancelLabel={t('cancel')} busy={remove.isPending} onConfirm={() => remove.mutate()} /> : null}
      </DialogContent>
    </Dialog>
  );
}

export default function QueuesPage() {
  const t = useTranslations('config');
  const can = useCan();
  const queues = useQuery({ queryKey: ['queues'], queryFn: () => api<Queue[]>('/queues') });
  const [editing, setEditing] = useState<Queue | null | 'new'>(null);
  const columns = useMemo<ColumnDef<Queue, unknown>[]>(() => [
    { id: 'name', header: t('col.queue'), cell: ({ row: { original: q } }) => <div><p className="font-medium">{q.name}</p><p className="font-mono text-xs text-muted-foreground">{q.code}</p></div> },
    { id: 'roles', header: t('queueRoles'), cell: ({ row: { original: q } }) => (q.roles.length ? q.roles.map((r) => r.name).join(', ') : <span className="font-semibold">{t('noRoles')}</span>) },
    { id: 'members', header: t('col.members'), cell: ({ row: { original: q } }) => <span className="tabular-nums">{q.memberCount}</span> },
    { id: 'open', header: t('col.openTasks'), cell: ({ row: { original: q } }) => <span className="tabular-nums">{q.openTasks}</span> },
  ], [t]);
  return (
    <>
      <PageHeader title={t('queuesTitle')} description={t('queuesSubtitle')} actions={can('processes.manage') ? <Button onClick={() => setEditing('new')}><Plus />{t('newQueue')}</Button> : null} />
      <Card>
        <DataTable columns={columns} data={queues.data ?? []} loading={queues.isPending} onRowClick={can('processes.manage') ? (q) => setEditing(q) : undefined} empty={<EmptyState icon={Rows3} title={t('noQueues')} />} />
      </Card>
      {editing ? <QueueDialog key={editing === 'new' ? 'new' : editing.id} queue={editing === 'new' ? null : editing} open onOpenChange={(o) => !o && setEditing(null)} /> : null}
    </>
  );
}
