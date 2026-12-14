'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { PageHeader } from '@/components/common/page-header';
import { useRules } from '@/components/work/request-actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox, Skeleton, Switch } from '@/components/ui/controls';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError } from '@/lib/api';
import type { BusinessRules } from '@/lib/types';

type Group = keyof BusinessRules;

/** Comma-separated whole numbers, e.g. "60, 30, 7". */
const parseDays = (s: string) => [...new Set(s.split(/[,\s]+/).filter(Boolean).map(Number).filter((n) => Number.isInteger(n) && n > 0))];

function Toggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4 md:col-span-2">
      <div><label htmlFor={id} className="text-sm font-medium">{label}</label>{hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}</div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function Checks({ label, hint, options, value, onChange, labelOf }: { label: string; hint?: string; options: string[]; value: string[]; onChange: (v: string[]) => void; labelOf: (k: string) => string }) {
  return (
    <fieldset className="md:col-span-2">
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {options.map((o) => (
          <label key={o} className="flex items-center gap-2 text-sm">
            <Checkbox checked={value.includes(o)} onCheckedChange={(c) => onChange(c ? [...value, o] : value.filter((x) => x !== o))} />{labelOf(o)}
          </label>
        ))}
      </div>
      {hint ? <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p> : null}
    </fieldset>
  );
}

/** Settings → Business rules: every period, fee rule and approval rule of the corporate services, with defaults. */
export default function RulesPage() {
  const t = useTranslations('rules');
  const qc = useQueryClient();
  const q = useRules();
  const [v, setV] = useState<BusinessRules | null>(null);
  const [days, setDays] = useState('');
  const [reset, setReset] = useState(false);
  useEffect(() => {
    if (q.data) { setV(q.data.rules); setDays(q.data.rules.renewal.reminderDays.join(', ')); }
  }, [q.data]);
  const save = useMutation({
    mutationFn: (body: BusinessRules) => api<BusinessRules>('/tenant/rules', { method: 'PATCH', json: body }),
    onSuccess: () => { toast.success(t('saved')); setReset(false); qc.invalidateQueries({ queryKey: ['business-rules'] }); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t('error')),
  });
  if (!v || !q.data) return <div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-96 w-full" /></div>;
  const d = q.data.defaults;
  const o = q.data.options;
  const set = <G extends Group>(g: G, patch: Partial<BusinessRules[G]>) => setV({ ...v, [g]: { ...v[g], ...patch } });
  const def = (x: string | number) => t('default', { value: String(x) });
  const num = (s: string) => (s === '' ? 0 : Number(s));

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} actions={<Button variant="outline" onClick={() => setReset(true)}>{t('restoreDefaults')}</Button>} />
      <form className="grid items-start gap-6 lg:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ ...v, renewal: { ...v.renewal, reminderDays: parseDays(days) } }); }}>
        <Card>
          <CardHeader><CardTitle>{t('requestsTitle')}</CardTitle><CardDescription>{t('requestsHint')}</CardDescription></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <Field label={t('fastTrackSlaPercent')} htmlFor="ft" hint={`${t('fastTrackSlaPercentHint')} ${def(d.requests.fastTrackSlaPercent)}`}>
              <Input id="ft" type="number" min={10} max={100} value={v.requests.fastTrackSlaPercent} onChange={(e) => set('requests', { fastTrackSlaPercent: num(e.target.value) })} />
            </Field>
            <Field label={t('maxDeferDays')} htmlFor="defer" hint={def(d.requests.maxDeferDays)}>
              <Input id="defer" type="number" min={1} max={365} value={v.requests.maxDeferDays} onChange={(e) => set('requests', { maxDeferDays: num(e.target.value) })} />
            </Field>
            <Toggle id="cancelreq" label={t('customerCanRequestCancellation')} hint={t('customerCanRequestCancellationHint')} checked={v.requests.customerCanRequestCancellation} onChange={(c) => set('requests', { customerCanRequestCancellation: c })} />
            <Toggle id="reason" label={t('reasonRequired')} hint={t('reasonRequiredHint')} checked={v.requests.reasonRequired} onChange={(c) => set('requests', { reasonRequired: c })} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t('renewalTitle')}</CardTitle><CardDescription>{t('renewalHint')}</CardDescription></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <Field label={t('reminderDays')} htmlFor="rem" hint={`${t('reminderDaysHint')} ${def(d.renewal.reminderDays.join(', '))}`}>
              <Input id="rem" dir="ltr" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
            </Field>
            <Field label={t('graceDays')} htmlFor="grace" hint={`${t('graceDaysHint')} ${def(d.renewal.graceDays)}`}>
              <Input id="grace" type="number" min={0} max={365} value={v.renewal.graceDays} onChange={(e) => set('renewal', { graceDays: num(e.target.value) })} />
            </Field>
            <Field label={t('lateFeeCode')} htmlFor="lfc" hint={`${t('lateFeeCodeHint')} ${def(d.renewal.lateFeeCode)}`}>
              <Input id="lfc" dir="ltr" className="font-mono" value={v.renewal.lateFeeCode} onChange={(e) => set('renewal', { lateFeeCode: e.target.value.toUpperCase() })} />
            </Field>
            <Field label={t('lateFeeEvery')} hint={def(t(`every.${d.renewal.lateFeeEvery}`))}>
              <Select value={v.renewal.lateFeeEvery} onValueChange={(x) => set('renewal', { lateFeeEvery: x as BusinessRules['renewal']['lateFeeEvery'] })}>
                <SelectTrigger aria-label={t('lateFeeEvery')}><SelectValue /></SelectTrigger>
                <SelectContent>{(['MONTH', 'DAY', 'ONCE'] as const).map((x) => <SelectItem key={x} value={x}>{t(`every.${x}`)}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label={t('opensDaysBeforeExpiry')} htmlFor="opens" hint={def(d.renewal.opensDaysBeforeExpiry)}>
              <Input id="opens" type="number" min={1} max={365} value={v.renewal.opensDaysBeforeExpiry} onChange={(e) => set('renewal', { opensDaysBeforeExpiry: num(e.target.value) })} />
            </Field>
            <Checks label={t('termYears')} hint={def(d.renewal.termYears.join(', '))} options={['1', '2', '3', '4', '5']} value={v.renewal.termYears.map(String)}
              onChange={(x) => set('renewal', { termYears: x.map(Number).sort((a, b) => a - b) })} labelOf={(k) => t('years', { count: Number(k) })} />
            <Toggle id="block" label={t('blockServicesWhenExpired')} hint={t('blockServicesWhenExpiredHint')} checked={v.renewal.blockServicesWhenExpired} onChange={(c) => set('renewal', { blockServicesWhenExpired: c })} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t('amendmentsTitle')}</CardTitle><CardDescription>{t('amendmentsHint')}</CardDescription></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <Checks label={t('enabledAmendments')} options={o.amendmentTypes} value={v.amendments.enabledTypes} onChange={(x) => set('amendments', { enabledTypes: x })} labelOf={(k) => t(`amendment.${k}`)} />
            <Checks label={t('securityApprovalFor')} hint={t('securityApprovalForHint')} options={o.securityRoles} value={v.amendments.securityApprovalFor} onChange={(x) => set('amendments', { securityApprovalFor: x })} labelOf={(k) => t(`role.${k}`)} />
            <Toggle id="one" label={t('oneOpenAtATime')} hint={t('oneOpenAtATimeHint')} checked={v.amendments.oneOpenAtATime} onChange={(c) => set('amendments', { oneOpenAtATime: c })} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t('liquidationTitle')}</CardTitle><CardDescription>{t('liquidationHint')}</CardDescription></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <Field label={t('noticeDays')} htmlFor="notice" hint={def(d.liquidation.noticeDays)}>
              <Input id="notice" type="number" min={0} max={365} value={v.liquidation.noticeDays} onChange={(e) => set('liquidation', { noticeDays: num(e.target.value) })} />
            </Field>
            <Checks label={t('clearances')} hint={t('clearancesHint')} options={o.clearances} value={v.liquidation.clearances} onChange={(x) => set('liquidation', { clearances: x })} labelOf={(k) => t(`clearance.${k}`)} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t('lettersTitle')}</CardTitle><CardDescription>{t('lettersHint')}</CardDescription></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <Checks label={t('enabledLetters')} options={o.letterTypes} value={v.letters.enabledTypes}
              onChange={(x) => set('letters', { enabledTypes: x, instantTypes: v.letters.instantTypes.filter((i) => x.includes(i)) })} labelOf={(k) => t(`letter.${k}`)} />
            <Checks label={t('instantLetters')} hint={t('instantLettersHint')} options={v.letters.enabledTypes} value={v.letters.instantTypes} onChange={(x) => set('letters', { instantTypes: x })} labelOf={(k) => t(`letter.${k}`)} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t('pricingTitle')}</CardTitle><CardDescription>{t('pricingHint')}</CardDescription></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <Field label={t('priceMatrixMode')} hint={def(t(`priceMode.${d.priceMatrix.mode}`))} className="md:col-span-2">
              <Select value={v.priceMatrix.mode} onValueChange={(x) => set('priceMatrix', { mode: x as BusinessRules['priceMatrix']['mode'] })}>
                <SelectTrigger aria-label={t('priceMatrixMode')}><SelectValue /></SelectTrigger>
                <SelectContent>{(['PRICE_PER_FEE', 'DISCOUNT_PERCENT'] as const).map((x) => <SelectItem key={x} value={x}>{t(`priceMode.${x}`)}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label={t('inspectionsMode')} hint={t('inspectionsModeHint')} className="md:col-span-2">
              <Input value={t('inspectionMode.REQUEST_ONLY')} disabled />
            </Field>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>{t('formationTitle')}</CardTitle><CardDescription>{t('formationHint')}</CardDescription></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <Checks label={t('formationTypes')} hint={t('formationTypesHint')} options={o.formationTypes} value={v.formation.formationTypes} onChange={(x) => set('formation', { formationTypes: x })} labelOf={(k) => t(`formationType.${k}`)} />
            <Field label={t('preferredNames')} htmlFor="r-names" hint={`${t('preferredNamesHint')} ${def(d.formation.preferredNames)}`}>
              <Input id="r-names" type="number" min={1} max={3} value={v.formation.preferredNames} onChange={(e) => set('formation', { preferredNames: num(e.target.value) })} />
            </Field>
            <Field label={t('maxActivities')} htmlFor="r-acts" hint={def(d.formation.maxActivities)}>
              <Input id="r-acts" type="number" min={1} max={30} value={v.formation.maxActivities} onChange={(e) => set('formation', { maxActivities: num(e.target.value) })} />
            </Field>
            <Checks label={t('translationMethods')} hint={t('translationMethodsHint')} options={o.nameTranslations} value={v.formation.translationMethods} onChange={(x) => set('formation', { translationMethods: x })} labelOf={(k) => t(`translation.${k}`)} />
            <Toggle id="r-reserved" label={t('allowReservedName')} hint={t('allowReservedNameHint')} checked={v.formation.allowReservedName} onChange={(x) => set('formation', { allowReservedName: x })} />
            <Toggle id="r-guided" label={t('guidedActivitySelection')} hint={t('guidedActivitySelectionHint')} checked={v.formation.guidedActivitySelection} onChange={(x) => set('formation', { guidedActivitySelection: x })} />
            <Toggle id="r-special" label={t('passportSpecialPageRequired')} hint={t('passportSpecialPageRequiredHint')} checked={v.formation.passportSpecialPageRequired} onChange={(x) => set('formation', { passportSpecialPageRequired: x })} />
            <Toggle id="r-imm" label={t('immigrationQuestions')} hint={t('immigrationQuestionsHint')} checked={v.formation.immigrationQuestions} onChange={(x) => set('formation', { immigrationQuestions: x })} />
            <Field label={t('termsText')} htmlFor="r-terms" hint={t('termsTextHint')} className="md:col-span-2">
              <Textarea id="r-terms" rows={8} value={v.formation.termsText} onChange={(e) => set('formation', { termsText: e.target.value })} />
            </Field>
            <Field label={t('termsTextAr')} htmlFor="r-terms-ar" className="md:col-span-2">
              <Textarea id="r-terms-ar" dir="rtl" rows={8} value={v.formation.termsTextAr} onChange={(e) => set('formation', { termsTextAr: e.target.value })} />
            </Field>
          </CardContent>
        </Card>

        <div className="flex justify-end lg:col-span-2"><Button type="submit" disabled={save.isPending}>{t('save')}</Button></div>
      </form>
      <ConfirmDialog open={reset} onOpenChange={setReset} title={t('restoreTitle')} description={t('restoreBody')} confirmLabel={t('restoreDefaults')} cancelLabel={t('cancel')}
        busy={save.isPending} onConfirm={() => save.mutate(d)} />
    </>
  );
}
