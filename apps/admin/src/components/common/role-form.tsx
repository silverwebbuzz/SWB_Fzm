'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/controls';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError } from '@/lib/api';
import type { PermissionModule, Role } from '@/lib/types';
import { fullName } from '@/lib/utils';
import { Field } from './field';
import { useRoles } from './role-picker';
import { StaffStatusBadge } from './status';

const schema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().regex(/^[a-z][a-z0-9_]{2,49}$/),
  group: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300),
  parentId: z.string(),
  permissions: z.array(z.string()),
});
type Form = z.infer<typeof schema>;

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^[^a-z]+/, '').slice(0, 50);

/** Create or edit a role, including its permission matrix. */
export function RoleForm({ role }: { role?: Role }) {
  const t = useTranslations('roles');
  const tf = useTranslations('form');
  const tc = useTranslations('common');
  const router = useRouter();
  const qc = useQueryClient();
  const can = useCan();
  const roles = useRoles();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const catalog = useQuery({ queryKey: ['permissions'], queryFn: () => api<PermissionModule[]>('/roles/permissions') });
  const groups = useQuery({ queryKey: ['role-groups'], queryFn: () => api<string[]>('/roles/groups') });

  const isSuper = role?.code === 'super_admin';
  const editable = can('roles.manage');
  const form = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: role?.name ?? '', code: role?.code ?? '', group: role?.group ?? '', description: role?.description ?? '',
      parentId: role?.parentId ?? 'none', permissions: role?.permissions ?? ['dashboard.view'],
    },
  });
  const { errors, isDirty } = form.formState;
  const selected = form.watch('permissions');

  const save = useMutation({
    mutationFn: (v: Form) => {
      const body = { name: v.name, group: v.group, description: v.description || null, parentId: v.parentId === 'none' ? null : v.parentId, permissions: isSuper ? undefined : v.permissions };
      return role
        ? api<Role>(`/roles/${role.id}`, { method: 'PATCH', json: isSuper ? { name: v.name, group: v.group, description: v.description || null } : body })
        : api<Role>('/roles', { method: 'POST', json: { ...body, code: v.code } });
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['roles'] });
      qc.invalidateQueries({ queryKey: ['role', r.id] });
      qc.invalidateQueries({ queryKey: ['role-groups'] });
      qc.invalidateQueries({ queryKey: ['me'] });
      toast.success(role ? tf('saved') : t('created'));
      if (!role) router.push(`/roles/${r.id}`);
      else form.reset({ name: r.name, code: r.code, group: r.group, description: r.description ?? '', parentId: r.parentId ?? 'none', permissions: r.permissions });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tf('genericError')),
  });

  const remove = useMutation({
    mutationFn: () => api(`/roles/${role!.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['roles'] });
      toast.success(t('deleted'));
      router.push('/roles');
    },
    onError: (e) => {
      setConfirmDelete(false);
      toast.error(e instanceof ApiError ? e.message : tc('error'));
    },
  });

  const toggleModule = (codes: string[], on: boolean) => {
    const set = new Set(selected);
    codes.forEach((c) => (on ? set.add(c) : set.delete(c)));
    form.setValue('permissions', [...set], { shouldDirty: true });
  };

  return (
    <form onSubmit={form.handleSubmit((v) => save.mutate(v))} className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6">
        <Card>
          <CardHeader><CardTitle>{t('section.role')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Field label={t('field.name')} htmlFor="name" error={errors.name && tf('required')}>
              <Input id="name" disabled={!editable} {...form.register('name', { onChange: (e) => { if (!role && !form.getFieldState('code').isDirty) form.setValue('code', slug(e.target.value)); } })} />
            </Field>
            <Field label={t('field.code')} htmlFor="code" error={errors.code && t('codeRule')} hint={role ? t('codeLocked') : t('codeHint')}>
              <Input id="code" dir="ltr" className="font-mono" disabled={!!role || !editable} {...form.register('code')} />
            </Field>
            <Field label={t('field.group')} htmlFor="group" error={errors.group && tf('required')} hint={t('groupHint')}>
              <Input id="group" list="role-groups" disabled={!editable} {...form.register('group')} />
              <datalist id="role-groups">{groups.data?.map((g) => <option key={g} value={g} />)}</datalist>
            </Field>
            <Field label={t('field.parent')} hint={t('parentHint')}>
              <Controller control={form.control} name="parentId" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange} disabled={!editable || isSuper}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t('noParent')}</SelectItem>
                    {roles.data?.filter((r) => r.id !== role?.id).map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              )} />
            </Field>
            <Field label={t('field.description')} htmlFor="description"><Textarea id="description" rows={3} disabled={!editable} {...form.register('description')} /></Field>
          </CardContent>
          {editable ? (
            <CardFooter className="justify-between">
              {role && !role.isSystem ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}><Trash2 />{t('delete')}</Button>
              ) : <span />}
              <Button type="submit" disabled={(!isDirty && !!role) || save.isPending}>{save.isPending ? tf('saving') : role ? tf('save') : t('create')}</Button>
            </CardFooter>
          ) : null}
        </Card>

        {role?.users ? (
          <Card>
            <CardHeader><CardTitle>{t('members', { count: role.users.length })}</CardTitle></CardHeader>
            <CardContent className="p-0">
              {role.users.length ? (
                <ul className="divide-y">
                  {role.users.map((u) => (
                    <li key={u.id}>
                      <Link href={`/users/${u.id}`} className="flex items-center justify-between px-5 py-2.5 text-sm hover:bg-muted/60">
                        <span>{fullName(u)}</span>
                        <StaffStatusBadge status={u.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-5 py-4 text-sm text-muted-foreground">{t('noMembers')}</p>}
            </CardContent>
          </Card>
        ) : null}
      </div>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>{t('section.permissions')}</CardTitle>
          <CardDescription>{isSuper ? t('superAdminAll') : t('permissionsHint', { count: selected.length })}</CardDescription>
        </CardHeader>
        <CardContent className="divide-y p-0">
          {catalog.data?.map((m) => {
            const codes = m.permissions.map((p) => p.code);
            const on = codes.filter((c) => selected.includes(c)).length;
            return (
              <div key={m.module} className="px-5 py-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-semibold">{m.module}</p>
                  {editable && !isSuper ? (
                    <button type="button" className="text-xs underline underline-offset-4" onClick={() => toggleModule(codes, on < codes.length)}>
                      {on < codes.length ? t('selectAll') : t('clearAll')}
                    </button>
                  ) : null}
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {m.permissions.map((p) => (
                    <label key={p.code} className="flex items-start gap-2.5 text-sm">
                      {isSuper ? <Lock className="mt-0.5 size-4 shrink-0" /> : (
                        <Checkbox className="mt-0.5" checked={selected.includes(p.code)} disabled={!editable} onCheckedChange={(c) => toggleModule([p.code], !!c)} />
                      )}
                      <span>
                        <span className="block">{p.description}</span>
                        <span className="font-mono text-[11px] text-muted-foreground">{p.code}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {role ? (
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title={t('deleteTitle')}
          description={t('deleteBody', { name: role.name })}
          confirmLabel={t('delete')}
          cancelLabel={tc('cancel')}
          busy={remove.isPending}
          onConfirm={() => remove.mutate()}
        />
      ) : null}
    </form>
  );
}
