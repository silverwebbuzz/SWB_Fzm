'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import type { Tenant } from '@/lib/types';

const DAYS = [1, 2, 3, 4, 5, 6, 0];

export default function SettingsPage() {
  const t = useTranslations('config');
  const qc = useQueryClient();
  const tenant = useQuery({ queryKey: ['tenant'], queryFn: () => api<Tenant>('/tenant') });
  const [v, setV] = useState<Tenant | null>(null);
  useEffect(() => { if (tenant.data) setV(tenant.data); }, [tenant.data]);
  const save = useMutation({
    mutationFn: () => api<Tenant>('/tenant', { method: 'PATCH', json: { name: v!.name, nameAr: v!.nameAr ?? '', timezone: v!.timezone, workdays: v!.workdays, dayStart: v!.dayStart, dayEnd: v!.dayEnd } }),
    onSuccess: (d) => { toast.success(t('saved')); qc.setQueryData(['tenant'], d); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t('error')),
  });
  if (!v) return null;
  const weekday = (d: number) => new Intl.DateTimeFormat(undefined, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2027, 0, 3 + d)));
  return (
    <>
      <PageHeader title={t('settingsTitle')} description={t('settingsSubtitle')} />
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t('organisation')}</CardTitle><CardDescription>{t('organisationHint', { code: v.code })}</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <Field label={t('name')} htmlFor="tn"><Input id="tn" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
            <Field label={t('nameAr')} htmlFor="ta"><Input id="ta" dir="rtl" value={v.nameAr ?? ''} onChange={(e) => setV({ ...v, nameAr: e.target.value })} /></Field>
            <Field label={t('domains')} hint={t('domainsHint')}><p className="font-mono text-sm">{v.domains.join(', ')}</p></Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t('calendar')}</CardTitle><CardDescription>{t('calendarHint')}</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <Field label={t('timezone')} htmlFor="tz"><Input id="tz" dir="ltr" list="tzs" value={v.timezone} onChange={(e) => setV({ ...v, timezone: e.target.value })} /></Field>
            <datalist id="tzs">{Intl.supportedValuesOf('timeZone').map((z) => <option key={z} value={z} />)}</datalist>
            <Field label={t('workdays')}>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {DAYS.map((d) => (
                  <label key={d} className="flex items-center gap-2 text-sm">
                    <Checkbox checked={v.workdays.includes(d)} onCheckedChange={(c) => setV({ ...v, workdays: c ? [...v.workdays, d] : v.workdays.filter((x) => x !== d) })} />{weekday(d)}
                  </label>
                ))}
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label={t('dayStart')} htmlFor="ds"><Input id="ds" type="time" value={v.dayStart} onChange={(e) => setV({ ...v, dayStart: e.target.value })} /></Field>
              <Field label={t('dayEnd')} htmlFor="de"><Input id="de" type="time" value={v.dayEnd} onChange={(e) => setV({ ...v, dayEnd: e.target.value })} /></Field>
            </div>
            <p className="text-xs text-muted-foreground">{t('holidaysHint')}</p>
          </CardContent>
          <CardFooter className="justify-end"><Button type="submit" disabled={save.isPending}>{t('save')}</Button></CardFooter>
        </Card>
      </form>
    </>
  );
}
