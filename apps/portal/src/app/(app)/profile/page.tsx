'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { PageHeader } from '@/components/common/page-header';
import { FormAlert } from '@/components/common/states';
import { useMe } from '@/components/session';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import { useFormat } from '@/lib/format';
import type { Me, Preferences } from '@/lib/types';

const PREFS: (keyof Preferences)[] = ['email', 'sms', 'whatsapp', 'marketing'];

export default function ProfilePage() {
  const t = useTranslations('profile');
  const me = useMe();
  const qc = useQueryClient();
  const { date } = useFormat();
  const [firstName, setFirstName] = useState(me.firstName);
  const [lastName, setLastName] = useState(me.lastName);
  const [phone, setPhone] = useState(me.phone ?? '');
  const [prefs, setPrefs] = useState<Preferences>(me.preferences);
  const save = useMutation({
    mutationFn: (body: Partial<Me>) => api<Me>('/portal/me', { method: 'PATCH', json: body }),
    onSuccess: (m) => { qc.setQueryData(['me'], m); toast.success(t('saved')); },
  });
  const fe = save.error instanceof ApiError ? save.error.fieldErrors : {};
  const account = process.env.NEXT_PUBLIC_KEYCLOAK_ACCOUNT_URL;

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle', { date: date(me.createdAt) })} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t('details')}</CardTitle></CardHeader>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate({ firstName: firstName.trim(), lastName: lastName.trim(), phone: phone.trim() }); }}>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('firstName')} htmlFor="pf-first" error={fe.firstName}><Input id="pf-first" required value={firstName} onChange={(e) => setFirstName(e.target.value)} /></Field>
                <Field label={t('lastName')} htmlFor="pf-last" error={fe.lastName}><Input id="pf-last" required value={lastName} onChange={(e) => setLastName(e.target.value)} /></Field>
              </div>
              <Field label={t('email')} htmlFor="pf-email" hint={t('emailHint')}><Input id="pf-email" value={me.email} disabled /></Field>
              <Field label={t('phone')} htmlFor="pf-phone" error={fe.phone}><Input id="pf-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+971 50 000 0000" /></Field>
              <FormAlert>{save.error && !Object.keys(fe).length ? save.error.message : null}</FormAlert>
            </CardContent>
            <CardFooter className="justify-between">
              {account ? <a href={account} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'link', size: 'sm' })}>{t('security')}</a> : <span />}
              <Button type="submit" disabled={save.isPending}>{t('save')}</Button>
            </CardFooter>
          </form>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t('preferences')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {PREFS.map((k) => (
              <label key={k} className="flex cursor-pointer items-start justify-between gap-4">
                <span>
                  <span className="block text-sm font-medium">{t(`prefs.${k}.title`)}</span>
                  <span className="block text-xs text-muted-foreground">{t(`prefs.${k}.body`)}</span>
                </span>
                <Switch checked={prefs[k]} onCheckedChange={(v) => { const next = { ...prefs, [k]: v }; setPrefs(next); save.mutate({ preferences: next }); }} />
              </label>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
