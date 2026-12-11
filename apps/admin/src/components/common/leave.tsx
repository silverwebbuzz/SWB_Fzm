'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { CalendarOff, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError, qs } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { Leave, LeaveType, Page, StaffUser } from '@/lib/types';
import { fullName } from '@/lib/utils';
import { DataTable } from './data-table';
import { Field } from './field';
import { EmptyState } from './page-header';

const TYPES: LeaveType[] = ['ANNUAL', 'SICK', 'PUBLIC_DUTY', 'OTHER'];

export function dubaiToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
}

const days = (l: Leave) => Math.round((Date.parse(l.endDate) - Date.parse(l.startDate)) / 864e5) + 1;

export function LeaveTable({ filters, showUser = true }: { filters: { userId?: string; search?: string; from?: string; to?: string }; showUser?: boolean }) {
  const t = useTranslations('leaves');
  const tc = useTranslations('common');
  const can = useCan();
  const qc = useQueryClient();
  const { date } = useDates();
  const [page, setPage] = useState(1);
  const [toDelete, setToDelete] = useState<Leave | null>(null);

  const query = useQuery({
    queryKey: ['leaves', filters, page],
    queryFn: () => api<Page<Leave>>(`/leaves${qs({ ...filters, page, pageSize: 20 })}`),
    placeholderData: (prev) => prev,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/leaves/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success(t('removed'));
      setToDelete(null);
      qc.invalidateQueries({ queryKey: ['leaves'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tc('error')),
  });

  const columns = useMemo<ColumnDef<Leave, unknown>[]>(() => {
    const cols: ColumnDef<Leave, unknown>[] = [];
    if (showUser) cols.push({ id: 'user', header: t('col.staff'), cell: ({ row: { original: l } }) => <div><p className="font-medium">{fullName(l.user)}</p><p className="text-xs text-muted-foreground">{l.user.email}</p></div> });
    cols.push(
      { id: 'type', header: t('col.type'), cell: ({ row: { original: l } }) => t(`type.${l.type}`) },
      { id: 'from', header: t('col.from'), cell: ({ row: { original: l } }) => <span className="tabular-nums">{date(l.startDate)}</span> },
      { id: 'to', header: t('col.to'), cell: ({ row: { original: l } }) => <span className="tabular-nums">{date(l.endDate)}</span> },
      { id: 'days', header: t('col.days'), cell: ({ row: { original: l } }) => <span className="tabular-nums">{days(l)}</span> },
      { id: 'note', header: t('col.note'), cell: ({ row: { original: l } }) => <span className="line-clamp-1 text-muted-foreground">{l.note ?? '—'}</span> },
    );
    if (can('leaves.manage')) {
      cols.push({
        id: 'actions', header: '', size: 48,
        cell: ({ row: { original: l } }) => <Button variant="ghost" size="icon-sm" aria-label={t('remove')} onClick={() => setToDelete(l)}><Trash2 /></Button>,
      });
    }
    return cols;
  }, [t, can, date, showUser]);

  return (
    <>
      <DataTable
        columns={columns}
        data={query.data?.items ?? []}
        total={query.data?.total}
        page={page}
        pageSize={20}
        onPageChange={setPage}
        loading={query.isPending}
        empty={<EmptyState icon={CalendarOff} title={t('emptyTitle')} description={t('emptyBody')} />}
      />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t('removeTitle')}
        description={toDelete ? t('removeBody', { name: fullName(toDelete.user), from: date(toDelete.startDate), to: date(toDelete.endDate) }) : ''}
        confirmLabel={t('remove')}
        cancelLabel={tc('cancel')}
        busy={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete.id)}
      />
    </>
  );
}

const schema = z
  .object({
    userId: z.string().min(1),
    type: z.enum(['ANNUAL', 'SICK', 'PUBLIC_DUTY', 'OTHER']),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    note: z.string().max(300),
  })
  .refine((v) => v.endDate >= v.startDate, { path: ['endDate'] });
type Form = z.infer<typeof schema>;

export function AddLeaveDialog({ open, onOpenChange, userId }: { open: boolean; onOpenChange: (o: boolean) => void; userId?: string }) {
  const t = useTranslations('leaves');
  const tf = useTranslations('form');
  const qc = useQueryClient();
  const today = dubaiToday();
  const form = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { userId: userId ?? '', type: 'ANNUAL', startDate: today, endDate: today, note: '' } });
  const { errors } = form.formState;
  const staff = useQuery({
    queryKey: ['users', 'picker'],
    queryFn: () => api<Page<StaffUser>>('/users?pageSize=100&status=ACTIVE'),
    enabled: open && !userId,
  });

  const create = useMutation({
    mutationFn: (v: Form) => api('/leaves', { method: 'POST', json: { ...v, note: v.note || undefined } }),
    onSuccess: () => {
      toast.success(t('added'));
      qc.invalidateQueries({ queryKey: ['leaves'] });
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      form.reset({ userId: userId ?? '', type: 'ANNUAL', startDate: today, endDate: today, note: '' });
      onOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tf('genericError')),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('add')}</DialogTitle>
          <DialogDescription>{t('addHint')}</DialogDescription>
        </DialogHeader>
        <form id="add-leave" onSubmit={form.handleSubmit((v) => create.mutate(v))} className="grid gap-4 sm:grid-cols-2">
          {!userId ? (
            <Field label={t('col.staff')} error={errors.userId && tf('required')} className="sm:col-span-2">
              <Controller control={form.control} name="userId" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger aria-invalid={!!errors.userId}><SelectValue placeholder={t('pickStaff')} /></SelectTrigger>
                  <SelectContent>{staff.data?.items.map((u) => <SelectItem key={u.id} value={u.id}>{fullName(u)} · {u.email}</SelectItem>)}</SelectContent>
                </Select>
              )} />
            </Field>
          ) : null}
          <Field label={t('col.type')} className="sm:col-span-2">
            <Controller control={form.control} name="type" render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{TYPES.map((ty) => <SelectItem key={ty} value={ty}>{t(`type.${ty}`)}</SelectItem>)}</SelectContent>
              </Select>
            )} />
          </Field>
          <Field label={t('col.from')} htmlFor="startDate"><Input id="startDate" type="date" {...form.register('startDate')} /></Field>
          <Field label={t('col.to')} htmlFor="endDate" error={errors.endDate && t('endBeforeStart')}><Input id="endDate" type="date" {...form.register('endDate')} aria-invalid={!!errors.endDate} /></Field>
          <Field label={t('col.note')} htmlFor="note" className="sm:col-span-2"><Textarea id="note" rows={2} {...form.register('note')} /></Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{tf('cancel')}</Button>
          <Button type="submit" form="add-leave" disabled={create.isPending}>{create.isPending ? tf('saving') : t('add')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
