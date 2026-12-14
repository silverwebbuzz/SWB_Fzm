'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/controls';
import { Input, Textarea } from '@/components/ui/input';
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
    mutationFn: () => api<Tenant>('/tenant', {
      method: 'PATCH',
      json: {
        name: v!.name, nameAr: v!.nameAr ?? '', timezone: v!.timezone, workdays: v!.workdays, dayStart: v!.dayStart, dayEnd: v!.dayEnd,
        mailFromName: v!.mailFromName ?? '', mailReplyTo: v!.mailReplyTo ?? '', documentHeader: v!.documentHeader ?? '', documentFooter: v!.documentFooter ?? '',
        vatRate: Number(v!.vatRate ?? 5), trn: v!.trn ?? '', bankName: v!.bankName ?? '', bankAccountName: v!.bankAccountName ?? '', bankIban: (v!.bankIban ?? '').replace(/\s+/g, '').toUpperCase(), bankSwift: v!.bankSwift ?? '', portalUrl: v!.portalUrl ?? '',
      },
    }),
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
        </Card>
        <Card>
          <CardHeader><CardTitle>{t('emailTitle')}</CardTitle><CardDescription>{t('emailHint')}</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <Field label={t('mailFromName')} htmlFor="mf" hint={t('mailFromNameHint')}><Input id="mf" maxLength={80} value={v.mailFromName ?? ''} placeholder={v.name} onChange={(e) => setV({ ...v, mailFromName: e.target.value })} /></Field>
            <Field label={t('mailReplyTo')} htmlFor="mr" hint={t('mailReplyToHint')}><Input id="mr" type="email" dir="ltr" value={v.mailReplyTo ?? ''} onChange={(e) => setV({ ...v, mailReplyTo: e.target.value })} /></Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t('layoutTitle')}</CardTitle><CardDescription>{t('layoutHint')}</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <Field label={t('documentHeader')} htmlFor="dh"><Textarea id="dh" rows={3} dir="ltr" className="font-mono text-xs" maxLength={5000} value={v.documentHeader ?? ''} placeholder={t('headerPlaceholder')} onChange={(e) => setV({ ...v, documentHeader: e.target.value })} /></Field>
            <Field label={t('documentFooter')} htmlFor="df"><Textarea id="df" rows={2} dir="ltr" className="font-mono text-xs" maxLength={5000} value={v.documentFooter ?? ''} placeholder={t('footerPlaceholder')} onChange={(e) => setV({ ...v, documentFooter: e.target.value })} /></Field>
            <p className="text-xs text-muted-foreground">{t('layoutVars')} <Link href="/templates?channel=DOCUMENT" className="underline underline-offset-4">{t('layoutPreview')}</Link></p>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>{t('billingTitle')}</CardTitle><CardDescription>{t('billingHint')}</CardDescription></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <Field label={t('vatRate')} htmlFor="vat" hint={t('vatRateHint')}><Input id="vat" type="number" min={0} max={50} step="0.01" value={v.vatRate ?? 5} onChange={(e) => setV({ ...v, vatRate: e.target.value === '' ? 0 : Number(e.target.value) })} /></Field>
            <Field label={t('trn')} htmlFor="trn" hint={t('trnHint')}><Input id="trn" dir="ltr" inputMode="numeric" maxLength={15} value={v.trn ?? ''} onChange={(e) => setV({ ...v, trn: e.target.value })} /></Field>
            <Field label={t('bankName')} htmlFor="bn"><Input id="bn" value={v.bankName ?? ''} maxLength={120} onChange={(e) => setV({ ...v, bankName: e.target.value })} /></Field>
            <Field label={t('bankAccountName')} htmlFor="ban"><Input id="ban" value={v.bankAccountName ?? ''} maxLength={120} onChange={(e) => setV({ ...v, bankAccountName: e.target.value })} /></Field>
            <Field label={t('bankIban')} htmlFor="iban" hint={t('bankIbanHint')}><Input id="iban" dir="ltr" className="font-mono" value={v.bankIban ?? ''} maxLength={34} onChange={(e) => setV({ ...v, bankIban: e.target.value })} /></Field>
            <Field label={t('bankSwift')} htmlFor="swift"><Input id="swift" dir="ltr" className="font-mono" value={v.bankSwift ?? ''} maxLength={11} onChange={(e) => setV({ ...v, bankSwift: e.target.value })} /></Field>
            <Field label={t('portalUrl')} htmlFor="purl" hint={t('portalUrlHint')} className="md:col-span-2"><Input id="purl" dir="ltr" type="url" value={v.portalUrl ?? ''} placeholder="https://portal.example.ae" onChange={(e) => setV({ ...v, portalUrl: e.target.value })} /></Field>
          </CardContent>
        </Card>
        <div className="flex justify-end lg:col-span-2"><Button type="submit" disabled={save.isPending}>{t('save')}</Button></div>
      </form>
    </>
  );
}
