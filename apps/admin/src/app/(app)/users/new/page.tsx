'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Mail } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Field } from '@/components/common/field';
import { PageHeader } from '@/components/common/page-header';
import { RolePicker } from '@/components/common/role-picker';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import type { StaffUser } from '@/lib/types';

const schema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.email(),
  phone: z.union([z.literal(''), z.string().trim().regex(/^\+?[0-9 ()-]{6,20}$/)]),
  designation: z.string().trim().max(120),
  performsTasks: z.boolean(),
  sendInvite: z.boolean(),
  roleIds: z.array(z.string()),
});
type Form = z.infer<typeof schema>;

export default function NewUserPage() {
  const t = useTranslations('users');
  const tf = useTranslations('form');
  const router = useRouter();
  const qc = useQueryClient();
  const can = useCan();
  const form = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { firstName: '', lastName: '', email: '', phone: '', designation: '', performsTasks: true, sendInvite: true, roleIds: [] },
  });
  const { errors } = form.formState;

  const create = useMutation({
    mutationFn: (v: Form) => api<StaffUser & { inviteSent: boolean }>('/users', { method: 'POST', json: { ...v, phone: v.phone || undefined, designation: v.designation || undefined } }),
    onSuccess: (u, v) => {
      qc.invalidateQueries({ queryKey: ['users'] });
      if (v.sendInvite && !u.inviteSent) toast.warning(t('inviteFailed'));
      else toast.success(v.sendInvite ? t('invitedToast', { email: u.email }) : t('createdToast'));
      router.push(`/users/${u.id}`);
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tf('genericError')),
  });

  return (
    <>
      <PageHeader title={t('inviteTitle')} description={t('inviteSubtitle')} back={{ href: '/users', label: t('title') }} />
      <form onSubmit={form.handleSubmit((v) => create.mutate(v))} className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle>{t('section.details')}</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label={t('field.firstName')} htmlFor="firstName" error={errors.firstName && tf('required')}><Input id="firstName" autoFocus {...form.register('firstName')} aria-invalid={!!errors.firstName} /></Field>
              <Field label={t('field.lastName')} htmlFor="lastName" error={errors.lastName && tf('required')}><Input id="lastName" {...form.register('lastName')} aria-invalid={!!errors.lastName} /></Field>
              <Field label={t('field.email')} htmlFor="email" error={errors.email && tf('invalidEmail')} hint={t('emailHint')} className="sm:col-span-2"><Input id="email" type="email" {...form.register('email')} aria-invalid={!!errors.email} /></Field>
              <Field label={t('field.phone')} htmlFor="phone" error={errors.phone && tf('invalidPhone')}><Input id="phone" dir="ltr" placeholder="+971 50 000 0000" {...form.register('phone')} /></Field>
              <Field label={t('field.designation')} htmlFor="designation"><Input id="designation" {...form.register('designation')} /></Field>
            </CardContent>
          </Card>
          {can('users.assign_roles') ? (
            <Card>
              <CardHeader>
                <CardTitle>{t('section.roles')}</CardTitle>
                <CardDescription>{t('rolesHint')}</CardDescription>
              </CardHeader>
              <CardContent>
                <Controller control={form.control} name="roleIds" render={({ field }) => <RolePicker value={field.value} onChange={field.onChange} />} />
              </CardContent>
            </Card>
          ) : null}
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>{t('section.settings')}</CardTitle></CardHeader>
            <CardContent className="space-y-5">
              <Controller control={form.control} name="performsTasks" render={({ field }) => (
                <label className="flex items-start justify-between gap-4 text-sm">
                  <span><span className="font-medium">{t('field.performsTasks')}</span><span className="block text-xs text-muted-foreground">{t('performsTasksHint')}</span></span>
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                </label>
              )} />
              <Controller control={form.control} name="sendInvite" render={({ field }) => (
                <label className="flex items-start justify-between gap-4 text-sm">
                  <span><span className="font-medium">{t('field.sendInvite')}</span><span className="block text-xs text-muted-foreground">{t('sendInviteHint')}</span></span>
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                </label>
              )} />
            </CardContent>
            <CardFooter>
              <Button type="submit" className="w-full" disabled={create.isPending}>
                <Mail />{create.isPending ? tf('saving') : t('inviteSubmit')}
              </Button>
            </CardFooter>
          </Card>
        </div>
      </form>
    </>
  );
}
