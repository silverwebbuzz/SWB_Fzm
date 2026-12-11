'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, KeyRound, MailPlus, MoreHorizontal, UserCheck, UserX } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { AuditTable } from '@/components/common/audit-table';
import { Field } from '@/components/common/field';
import { AddLeaveDialog, LeaveTable } from '@/components/common/leave';
import { PageHeader } from '@/components/common/page-header';
import { RolePicker } from '@/components/common/role-picker';
import { AvailabilityLabel, StaffStatusBadge } from '@/components/common/status';
import { avatarUrl, useCan, useMe } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, Skeleton, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { ConfirmDialog } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { StaffUser } from '@/lib/types';
import { fullName, initials } from '@/lib/utils';

const schema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: z.union([z.literal(''), z.string().trim().regex(/^\+?[0-9 ()-]{6,20}$/)]),
  designation: z.string().trim().max(120),
  performsTasks: z.boolean(),
  availability: z.enum(['AVAILABLE', 'AWAY']),
});
type Form = z.infer<typeof schema>;

function DetailsTab({ user }: { user: StaffUser }) {
  const t = useTranslations('users');
  const tf = useTranslations('form');
  const ta = useTranslations('availability');
  const can = useCan();
  const qc = useQueryClient();
  const editable = can('users.update') && user.status !== 'INACTIVE';
  const toForm = (u: StaffUser): Form => ({ firstName: u.firstName, lastName: u.lastName, phone: u.phone ?? '', designation: u.designation ?? '', performsTasks: u.performsTasks, availability: u.availability });
  const form = useForm<Form>({ resolver: zodResolver(schema), defaultValues: toForm(user) });
  useEffect(() => form.reset(toForm(user)), [user, form]);
  const { errors, isDirty } = form.formState;

  const save = useMutation({
    mutationFn: (v: Form) => api<StaffUser>(`/users/${user.id}`, { method: 'PATCH', json: { ...v, phone: v.phone || null, designation: v.designation || null } }),
    onSuccess: (u) => {
      qc.setQueryData(['user', user.id], u);
      qc.invalidateQueries({ queryKey: ['users'] });
      toast.success(tf('saved'));
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tf('genericError')),
  });

  return (
    <form onSubmit={form.handleSubmit((v) => save.mutate(v))}>
      <Card>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label={t('field.firstName')} htmlFor="firstName" error={errors.firstName && tf('required')}><Input id="firstName" disabled={!editable} {...form.register('firstName')} /></Field>
          <Field label={t('field.lastName')} htmlFor="lastName" error={errors.lastName && tf('required')}><Input id="lastName" disabled={!editable} {...form.register('lastName')} /></Field>
          <Field label={t('field.email')} hint={t('emailLocked')}><Input value={user.email} disabled dir="ltr" /></Field>
          <Field label={t('field.phone')} htmlFor="phone" error={errors.phone && tf('invalidPhone')}><Input id="phone" dir="ltr" disabled={!editable} {...form.register('phone')} /></Field>
          <Field label={t('field.designation')} htmlFor="designation"><Input id="designation" disabled={!editable} {...form.register('designation')} /></Field>
          <Field label={t('col.availability')}>
            <Controller control={form.control} name="availability" render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange} disabled={!editable}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="AVAILABLE">{ta('AVAILABLE')}</SelectItem>
                  <SelectItem value="AWAY">{ta('AWAY')}</SelectItem>
                </SelectContent>
              </Select>
            )} />
          </Field>
          <Controller control={form.control} name="performsTasks" render={({ field }) => (
            <label className="flex items-start justify-between gap-4 rounded-lg border p-3 text-sm sm:col-span-2">
              <span><span className="font-medium">{t('field.performsTasks')}</span><span className="block text-xs text-muted-foreground">{t('performsTasksHint')}</span></span>
              <Switch checked={field.value} onCheckedChange={field.onChange} disabled={!editable} />
            </label>
          )} />
        </CardContent>
        {editable ? (
          <CardFooter className="justify-end">
            <Button type="button" variant="outline" disabled={!isDirty} onClick={() => form.reset(toForm(user))}>{tf('discard')}</Button>
            <Button type="submit" disabled={!isDirty || save.isPending}>{save.isPending ? tf('saving') : tf('save')}</Button>
          </CardFooter>
        ) : null}
      </Card>
    </form>
  );
}

function RolesTab({ user }: { user: StaffUser }) {
  const t = useTranslations('users');
  const tf = useTranslations('form');
  const can = useCan();
  const qc = useQueryClient();
  const initial = user.roles.map((r) => r.id);
  const [value, setValue] = useState(initial);
  useEffect(() => setValue(user.roles.map((r) => r.id)), [user]);
  const dirty = [...value].sort().join() !== [...initial].sort().join();

  const save = useMutation({
    mutationFn: () => api<StaffUser>(`/users/${user.id}/roles`, { method: 'PUT', json: { roleIds: value } }),
    onSuccess: (u) => {
      qc.setQueryData(['user', user.id], u);
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['roles'] });
      qc.invalidateQueries({ queryKey: ['me'] });
      toast.success(t('rolesSaved'));
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tf('genericError')),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('section.roles')}</CardTitle>
        <CardDescription>{t('rolesHint')}</CardDescription>
      </CardHeader>
      <CardContent>
        <RolePicker value={value} onChange={setValue} disabled={!can('users.assign_roles') || user.status === 'INACTIVE'} />
      </CardContent>
      {can('users.assign_roles') ? (
        <CardFooter className="justify-end">
          <Button variant="outline" disabled={!dirty} onClick={() => setValue(initial)}>{tf('discard')}</Button>
          <Button disabled={!dirty || save.isPending} onClick={() => save.mutate()}>{save.isPending ? tf('saving') : tf('save')}</Button>
        </CardFooter>
      ) : null}
    </Card>
  );
}

export default function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations('users');
  const tc = useTranslations('common');
  const me = useMe();
  const can = useCan();
  const qc = useQueryClient();
  const { dateTime, relative } = useDates();
  const [confirm, setConfirm] = useState<null | 'deactivate' | 'activate'>(null);
  const [addLeave, setAddLeave] = useState(false);
  const query = useQuery({ queryKey: ['user', id], queryFn: () => api<StaffUser>(`/users/${id}`) });

  const action = useMutation({
    mutationFn: (a: 'deactivate' | 'activate' | 'resend-invite' | 'password-reset') => api<StaffUser>(`/users/${id}/${a}`, { method: 'POST' }).then((r) => ({ a, r })),
    onSuccess: ({ a, r }) => {
      if (a === 'deactivate' || a === 'activate') qc.setQueryData(['user', id], r);
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['audit'] });
      setConfirm(null);
      toast.success(t(`actionDone.${a}`));
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tc('error')),
  });

  if (query.isPending) return <div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-64 w-full" /></div>;
  if (!query.data) return <p className="text-sm text-muted-foreground">{t('notFound')}</p>;
  const user = query.data;
  const isMe = user.id === me.id;

  return (
    <>
      <PageHeader
        back={{ href: '/users', label: t('title') }}
        title={
          <span className="flex items-center gap-4">
            <Avatar className="size-12 text-base" src={avatarUrl(user.avatarFileId)} fallback={initials(user.firstName, user.lastName)} />
            <span>
              {fullName(user)}
              <span className="mt-1 flex flex-wrap items-center gap-3 text-sm font-normal text-muted-foreground">
                <span dir="ltr">{user.email}</span>
                <StaffStatusBadge status={user.status} />
                {user.status !== 'INACTIVE' ? <AvailabilityLabel availability={user.availability} onLeave={user.onLeaveToday} /> : null}
              </span>
            </span>
          </span>
        }
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline"><MoreHorizontal />{t('actions')}</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {user.status === 'INVITED' && can('users.update') ? <DropdownMenuItem onSelect={() => action.mutate('resend-invite')}><MailPlus />{t('resendInvite')}</DropdownMenuItem> : null}
              {user.status !== 'INACTIVE' && can('users.update') ? <DropdownMenuItem onSelect={() => action.mutate('password-reset')}><KeyRound />{t('sendPasswordReset')}</DropdownMenuItem> : null}
              {can('leaves.manage') && user.status !== 'INACTIVE' ? <DropdownMenuItem onSelect={() => setAddLeave(true)}><CalendarPlus />{t('addLeave')}</DropdownMenuItem> : null}
              {can('users.deactivate') && !isMe ? (
                <>
                  <DropdownMenuSeparator />
                  {user.status === 'INACTIVE'
                    ? <DropdownMenuItem onSelect={() => setConfirm('activate')}><UserCheck />{t('activate')}</DropdownMenuItem>
                    : <DropdownMenuItem onSelect={() => setConfirm('deactivate')} className="font-semibold"><UserX />{t('deactivate')}</DropdownMenuItem>}
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      <div className="mb-6 grid gap-4 text-sm sm:grid-cols-3">
        <div className="rounded-lg border px-4 py-3"><p className="text-xs text-muted-foreground">{t('col.lastLogin')}</p><p className="mt-1 font-medium">{user.lastLoginAt ? `${relative(user.lastLoginAt)} · ${dateTime(user.lastLoginAt)}` : t('never')}</p></div>
        <div className="rounded-lg border px-4 py-3"><p className="text-xs text-muted-foreground">{t('created')}</p><p className="mt-1 font-medium">{dateTime(user.createdAt)}</p></div>
        <div className="rounded-lg border px-4 py-3"><p className="text-xs text-muted-foreground">{t('col.roles')}</p><p className="mt-1 truncate font-medium">{user.roles.map((r) => r.name).join(', ') || t('noRoles')}</p></div>
      </div>

      <Tabs defaultValue="details">
        <TabsList>
          <TabsTrigger value="details">{t('tab.details')}</TabsTrigger>
          <TabsTrigger value="roles">{t('tab.roles')}</TabsTrigger>
          {can('leaves.view') ? <TabsTrigger value="leave">{t('tab.leave')}</TabsTrigger> : null}
          {can('audit.view') ? <TabsTrigger value="activity">{t('tab.activity')}</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="details"><DetailsTab user={user} /></TabsContent>
        <TabsContent value="roles"><RolesTab user={user} /></TabsContent>
        {can('leaves.view') ? (
          <TabsContent value="leave">
            <Card>
              {can('leaves.manage') && user.status !== 'INACTIVE' ? (
                <div className="flex justify-end border-b p-3"><Button size="sm" onClick={() => setAddLeave(true)}><CalendarPlus />{t('addLeave')}</Button></div>
              ) : null}
              <LeaveTable filters={{ userId: user.id }} showUser={false} />
            </Card>
          </TabsContent>
        ) : null}
        {can('audit.view') ? (
          <TabsContent value="activity"><Card><AuditTable filters={{ entityType: 'StaffUser', entityId: user.id }} pageSize={10} /></Card></TabsContent>
        ) : null}
      </Tabs>

      <AddLeaveDialog open={addLeave} onOpenChange={setAddLeave} userId={user.id} />
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === 'activate' ? t('activateTitle') : t('deactivateTitle')}
        description={confirm === 'activate' ? t('activateBody', { name: fullName(user) }) : t('deactivateBody', { name: fullName(user) })}
        confirmLabel={confirm === 'activate' ? t('activate') : t('deactivate')}
        cancelLabel={tc('cancel')}
        busy={action.isPending}
        onConfirm={() => confirm && action.mutate(confirm)}
      />
    </>
  );
}
