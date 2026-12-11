'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, ExternalLink, KeyRound, Lock, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Field } from '@/components/common/field';
import { PageHeader } from '@/components/common/page-header';
import { useSwitchLocale } from '@/components/shell/topbar';
import { avatarUrl, useMe } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, Switch } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError } from '@/lib/api';
import type { StaffUser } from '@/lib/types';
import { initials } from '@/lib/utils';

const schema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: z.union([z.literal(''), z.string().trim().regex(/^\+?[0-9 ()-]{6,20}$/)]),
});
type Form = z.infer<typeof schema>;

const ACCOUNT_URL = process.env.NEXT_PUBLIC_KEYCLOAK_ACCOUNT_URL ?? 'http://localhost:8180/realms/staff/account';

export default function ProfilePage() {
  const t = useTranslations('profile');
  const tf = useTranslations('form');
  const me = useMe();
  const qc = useQueryClient();
  const locale = useLocale();
  const switchLocale = useSwitchLocale();
  const { theme, setTheme } = useTheme();
  const fileInput = useRef<HTMLInputElement>(null);
  const profile = useQuery({ queryKey: ['me', 'profile'], queryFn: () => api<StaffUser>('/me') });

  const form = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { firstName: me.firstName, lastName: me.lastName, phone: '' } });
  useEffect(() => {
    if (profile.data) form.reset({ firstName: profile.data.firstName, lastName: profile.data.lastName, phone: profile.data.phone ?? '' });
  }, [profile.data, form]);
  const { errors, isDirty } = form.formState;
  const refresh = () => qc.invalidateQueries({ queryKey: ['me'] });

  const save = useMutation({
    mutationFn: (v: Form) => api('/me', { method: 'PATCH', json: { ...v, phone: v.phone || null } }),
    onSuccess: () => { refresh(); toast.success(tf('saved')); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tf('genericError')),
  });
  const availability = useMutation({
    mutationFn: (away: boolean) => api('/me', { method: 'PATCH', json: { availability: away ? 'AWAY' : 'AVAILABLE' } }),
    onSuccess: refresh,
  });
  const avatar = useMutation({
    mutationFn: async (file: File | null) => {
      let fileId: string | null = null;
      if (file) {
        const body = new FormData();
        body.append('file', file);
        fileId = (await api<{ id: string }>('/files', { method: 'POST', body })).id;
      }
      return api('/me/avatar', { method: 'PUT', json: { fileId } });
    },
    onSuccess: () => { refresh(); toast.success(t('photoSaved')); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tf('genericError')),
  });

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <form onSubmit={form.handleSubmit((v) => save.mutate(v))}>
            <Card>
              <CardHeader><CardTitle>{t('details')}</CardTitle></CardHeader>
              <CardContent className="space-y-5">
                <div className="flex items-center gap-4">
                  <Avatar className="size-16 text-lg" src={avatarUrl(me.avatarFileId)} fallback={initials(me.firstName, me.lastName)} />
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f && f.size > 10 * 1024 * 1024) toast.error(t('photoTooBig'));
                      else if (f) avatar.mutate(f);
                      e.target.value = '';
                    }}
                  />
                  <Button type="button" variant="outline" size="sm" disabled={avatar.isPending} onClick={() => fileInput.current?.click()}><Camera />{t('changePhoto')}</Button>
                  {me.avatarFileId ? <Button type="button" variant="ghost" size="sm" onClick={() => avatar.mutate(null)}><Trash2 />{t('removePhoto')}</Button> : null}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t('firstName')} htmlFor="firstName" error={errors.firstName && tf('required')}><Input id="firstName" {...form.register('firstName')} /></Field>
                  <Field label={t('lastName')} htmlFor="lastName" error={errors.lastName && tf('required')}><Input id="lastName" {...form.register('lastName')} /></Field>
                  <Field label={t('email')} hint={t('emailHint')}><Input value={me.email} disabled dir="ltr" /></Field>
                  <Field label={t('phone')} htmlFor="phone" error={errors.phone && tf('invalidPhone')}><Input id="phone" dir="ltr" {...form.register('phone')} /></Field>
                </div>
              </CardContent>
              <CardFooter className="justify-end">
                <Button type="submit" disabled={!isDirty || save.isPending}>{save.isPending ? tf('saving') : tf('save')}</Button>
              </CardFooter>
            </Card>
          </form>

          <Card>
            <CardHeader>
              <CardTitle>{t('access')}</CardTitle>
              <CardDescription>{t('accessHint')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">{me.roles.map((r) => <Badge key={r.id}>{r.name}</Badge>)}</div>
              <div className="flex flex-wrap gap-1.5">{me.permissions.map((p) => <span key={p} className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px]"><Lock className="size-3" />{p}</span>)}</div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>{t('preferences')}</CardTitle></CardHeader>
            <CardContent className="space-y-5">
              <label className="flex items-start justify-between gap-4 text-sm">
                <span><span className="font-medium">{t('away')}</span><span className="block text-xs text-muted-foreground">{t('awayHint')}</span></span>
                <Switch checked={me.availability === 'AWAY'} disabled={availability.isPending} onCheckedChange={(c) => availability.mutate(c)} />
              </label>
              <Field label={t('language')}>
                <Select value={locale} onValueChange={(v) => void switchLocale(v as 'en' | 'ar')}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="ar">العربية</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label={t('theme')}>
                <Select value={theme ?? 'light'} onValueChange={setTheme}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="light">{t('themeLight')}</SelectItem>
                    <SelectItem value="dark">{t('themeDark')}</SelectItem>
                    <SelectItem value="system">{t('themeSystem')}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t('security')}</CardTitle>
              <CardDescription>{t('securityHint')}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" className="w-full">
                <a href={ACCOUNT_URL} target="_blank" rel="noreferrer"><KeyRound />{t('manageSecurity')}<ExternalLink className="size-3.5" /></a>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
