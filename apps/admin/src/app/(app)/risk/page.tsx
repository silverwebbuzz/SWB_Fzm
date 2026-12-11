'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calculator, Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { MasterPicker } from '@/components/common/master-picker';
import { PageHeader } from '@/components/common/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, ApiError } from '@/lib/api';
import type { RiskAction, RiskConfig, RiskLevel, RiskResult, RiskSettings, RiskSubject } from '@/lib/types';

const LEVELS: RiskLevel[] = ['LOW', 'MEDIUM', 'HIGH'];
const ACTIONS: RiskAction[] = ['STANDARD', 'EDD', 'SECURITY_APPROVAL', 'REJECT'];
const SCREENING = ['NO_MATCH', 'POSSIBLE', 'CONFIRMED'] as const;

function NumberInput({ value, onChange, disabled, min = 0, max = 100, id, label }: { value: number; onChange: (n: number) => void; disabled?: boolean; min?: number; max?: number; id?: string; label?: string }) {
  return <Input id={id} aria-label={label} type="number" min={min} max={max} className="w-24 tabular-nums" value={value} disabled={disabled} onChange={(e) => onChange(Math.max(min, Math.min(max, Math.round(Number(e.target.value) || 0))))} />;
}

function RiskCalculator({ subject }: { subject: RiskSubject }) {
  const t = useTranslations('risk');
  const [countries, setCountries] = useState<string[]>([]);
  const [activities, setActivities] = useState<string[]>([]);
  const [legalForm, setLegalForm] = useState<string | undefined>();
  const [nationality, setNationality] = useState<string | undefined>();
  const [designation, setDesignation] = useState<string | undefined>();
  const [sponsor, setSponsor] = useState('none');
  const [screening, setScreening] = useState('none');
  const calc = useMutation({
    mutationFn: () => api<RiskResult>(`/risk/${subject}/calculate`, {
      method: 'POST',
      json: subject === 'COMPANY'
        ? { countryIds: countries, activityIds: activities, legalFormId: legalForm, screening: screening === 'none' ? undefined : screening }
        : { nationalityId: nationality, designationId: designation, sponsor: sponsor === 'none' ? undefined : sponsor, screening: screening === 'none' ? undefined : screening },
    }),
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t('error')),
  });
  const r = calc.data;
  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><Calculator className="size-4" />{t('calculator')}</CardTitle><CardDescription>{t('calculatorHint')}</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        {subject === 'COMPANY' ? (
          <>
            <Field label={t('in.countries')}><MasterPicker type="country" multiple value={countries} onChange={(v) => setCountries((v as string[]) ?? [])} /></Field>
            <Field label={t('in.activities')}><MasterPicker type="activity" multiple value={activities} onChange={(v) => setActivities((v as string[]) ?? [])} /></Field>
            <Field label={t('in.legalForm')}><MasterPicker type="legal_form" value={legalForm} onChange={(v) => setLegalForm(v as string | undefined)} /></Field>
          </>
        ) : (
          <>
            <Field label={t('in.nationality')}><MasterPicker type="country" value={nationality} onChange={(v) => setNationality(v as string | undefined)} /></Field>
            <Field label={t('in.designation')}><MasterPicker type="designation" value={designation} onChange={(v) => setDesignation(v as string | undefined)} /></Field>
            <Field label={t('in.sponsor')}>
              <Select value={sponsor} onValueChange={setSponsor}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="none">{t('notGiven')}</SelectItem>{LEVELS.map((l) => <SelectItem key={l} value={l}>{t(`level.${l}`)}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          </>
        )}
        <Field label={t('in.screening')}>
          <Select value={screening} onValueChange={setScreening}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="none">{t('notGiven')}</SelectItem>{SCREENING.map((s) => <SelectItem key={s} value={s}>{t(`screen.${s}`)}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Button className="w-full" onClick={() => calc.mutate()} disabled={calc.isPending}><Calculator />{t('calculate')}</Button>
        {r ? (
          <div className="space-y-3 rounded-lg border-2 border-foreground p-4" aria-live="polite">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted-foreground">{t('score')}</span>
              <span className="text-4xl font-semibold tabular-nums">{r.score}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{r.category.label}</Badge>
              <span className="text-sm">{t(`action.${r.category.action}`)}</span>
              <span className="text-xs text-muted-foreground">· {t('reviewEvery', { n: r.category.reviewMonths })}</span>
            </div>
            {r.forced ? <p className="text-xs font-medium">{t('forcedNote')}</p> : null}
            <ul className="space-y-1 border-t pt-3 text-xs">
              {r.breakdown.map((b) => (
                <li key={b.factor} className={b.counted ? 'flex justify-between' : 'flex justify-between text-muted-foreground'}>
                  <span>{t(`factor.${b.factor}`)}</span>
                  <span className="tabular-nums">{b.level ? `${t(`level.${b.level}`)} · ${b.points} × ${b.weight}` : t('notCounted')}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function RiskEditor({ data }: { data: RiskSettings }) {
  const t = useTranslations('risk');
  const qc = useQueryClient();
  const can = useCan();
  const editable = can('risk.manage');
  const [c, setC] = useState<RiskConfig>(data.config);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (!dirty) setC(data.config); }, [data.config, dirty]);
  const upd = (patch: Partial<RiskConfig>) => { setC({ ...c, ...patch }); setDirty(true); };
  const save = useMutation({
    mutationFn: () => api<RiskSettings>(`/risk/${data.subject}`, { method: 'PUT', json: { config: c } }),
    onSuccess: (d) => { toast.success(t('saved')); setDirty(false); qc.setQueryData(['risk', data.subject], d); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t('error')),
  });
  const totalWeight = c.factors.filter((f) => f.enabled).reduce((n, f) => n + f.weight, 0);
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <div className="space-y-6 xl:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">{t('factors')}{!editable ? <Lock className="size-3.5" /> : null}</CardTitle>
            <CardDescription>{t('factorsHint')}</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>{t('factor.title')}</TableHead><TableHead>{t('weight')}</TableHead><TableHead>{t('share')}</TableHead><TableHead>{t('on')}</TableHead></TableRow></TableHeader>
              <TableBody>
                {c.factors.map((f, i) => {
                  const meta = data.factors.some((x) => x.key === f.key);
                  return (
                    <TableRow key={f.key}>
                      <TableCell><p className="font-medium">{t(`factor.${f.key}`)}</p><p className="text-xs text-muted-foreground">{meta ? t(`source.${f.key}`) : null}</p></TableCell>
                      <TableCell><NumberInput label={t('weight')} value={f.weight} disabled={!editable} onChange={(n) => upd({ factors: c.factors.map((x, j) => (j === i ? { ...x, weight: n } : x)) })} /></TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">{f.enabled && totalWeight ? `${Math.round((f.weight / totalWeight) * 100)}%` : '—'}</TableCell>
                      <TableCell><Switch aria-label={t('on')} checked={f.enabled} disabled={!editable} onCheckedChange={(v) => upd({ factors: c.factors.map((x, j) => (j === i ? { ...x, enabled: v } : x)) })} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t('scoring')}</CardTitle><CardDescription>{t('scoringHint')}</CardDescription></CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-wrap items-end gap-4">
              {LEVELS.map((l) => (
                <Field key={l} label={t('pointsFor', { level: t(`level.${l}`) })} htmlFor={`lp-${l}`}>
                  <NumberInput id={`lp-${l}`} value={c.levelPoints[l]} disabled={!editable} onChange={(n) => upd({ levelPoints: { ...c.levelPoints, [l]: n } })} />
                </Field>
              ))}
              <Field label={t('unrated')} hint={t('unratedHint')}>
                <Select value={c.unrated} disabled={!editable} onValueChange={(v) => upd({ unrated: v as RiskConfig['unrated'] })}>
                  <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="IGNORE">{t('ignore')}</SelectItem>{LEVELS.map((l) => <SelectItem key={l} value={l}>{t('countAs', { level: t(`level.${l}`) })}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            </div>
            <Table>
              <TableHeader><TableRow><TableHead>{t('category')}</TableHead><TableHead>{t('upTo')}</TableHead><TableHead>{t('actionLabel')}</TableHead><TableHead>{t('review')}</TableHead></TableRow></TableHeader>
              <TableBody>
                {c.categories.map((cat, i) => {
                  const setCat = (patch: Partial<typeof cat>) => upd({ categories: c.categories.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                  return (
                    <TableRow key={cat.key}>
                      <TableCell>
                        <Input aria-label={t('category')} className="w-40" value={cat.label} disabled={!editable} onChange={(e) => setCat({ label: e.target.value })} />
                        <Input aria-label={t('categoryAr')} dir="rtl" className="mt-1 w-40" value={cat.labelAr ?? ''} disabled={!editable} onChange={(e) => setCat({ labelAr: e.target.value || undefined })} />
                      </TableCell>
                      <TableCell><NumberInput label={t('upTo')} value={cat.upTo} disabled={!editable || i === c.categories.length - 1} onChange={(n) => setCat({ upTo: n })} /></TableCell>
                      <TableCell>
                        <Select value={cat.action} disabled={!editable} onValueChange={(v) => setCat({ action: v as RiskAction })}>
                          <SelectTrigger className="w-56" aria-label={t('actionLabel')}><SelectValue /></SelectTrigger>
                          <SelectContent>{ACTIONS.map((a) => <SelectItem key={a} value={a}>{t(`action.${a}`)}</SelectItem>)}</SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell><NumberInput label={t('review')} min={1} max={120} value={cat.reviewMonths} disabled={!editable} onChange={(n) => setCat({ reviewMonths: n })} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <label className="flex items-center gap-3 text-sm"><Switch checked={c.highFactorForcesTop} disabled={!editable} onCheckedChange={(v) => upd({ highFactorForcesTop: v })} />{t('forceTop')}</label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t('screening')}</CardTitle><CardDescription>{t('screeningHint')}</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap items-end gap-6">
            <Field label={t('matchThreshold')} htmlFor="s-mt"><NumberInput id="s-mt" value={c.screening.matchThreshold} disabled={!editable} onChange={(n) => upd({ screening: { ...c.screening, matchThreshold: n } })} /></Field>
            <Field label={t('autoClear')} htmlFor="s-ac"><NumberInput id="s-ac" value={c.screening.autoClearBelow} disabled={!editable} onChange={(n) => upd({ screening: { ...c.screening, autoClearBelow: n } })} /></Field>
            <Field label={t('rescreen')} htmlFor="s-rs"><NumberInput id="s-rs" min={1} max={60} value={c.screening.rescreenMonths} disabled={!editable} onChange={(n) => upd({ screening: { ...c.screening, rescreenMonths: n } })} /></Field>
            <label className="flex h-9 items-center gap-3 text-sm"><Switch checked={c.screening.ongoing} disabled={!editable} onCheckedChange={(v) => upd({ screening: { ...c.screening, ongoing: v } })} />{t('ongoing')}</label>
          </CardContent>
          <CardFooter className="justify-between border-t pt-4">
            <p className="text-xs text-muted-foreground">{data.isDefault ? t('usingDefaults') : t('integrationNote')}</p>
            {editable ? <Button onClick={() => save.mutate()} disabled={!dirty || save.isPending}>{t('save')}</Button> : null}
          </CardFooter>
        </Card>
      </div>
      <div><RiskCalculator subject={data.subject} /></div>
    </div>
  );
}

export default function RiskPage() {
  const t = useTranslations('risk');
  const [subject, setSubject] = useState<RiskSubject>('COMPANY');
  const company = useQuery({ queryKey: ['risk', 'COMPANY'], queryFn: () => api<RiskSettings>('/risk/COMPANY') });
  const visa = useQuery({ queryKey: ['risk', 'VISA'], queryFn: () => api<RiskSettings>('/risk/VISA') });
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <Tabs value={subject} onValueChange={(v) => setSubject(v as RiskSubject)}>
        <TabsList className="mb-4">
          <TabsTrigger value="COMPANY">{t('company')}</TabsTrigger>
          <TabsTrigger value="VISA">{t('visa')}</TabsTrigger>
        </TabsList>
        <TabsContent value="COMPANY">{company.data ? <RiskEditor data={company.data} /> : <Skeleton className="h-96 w-full" />}</TabsContent>
        <TabsContent value="VISA">{visa.data ? <RiskEditor data={visa.data} /> : <Skeleton className="h-96 w-full" />}</TabsContent>
      </Tabs>
    </>
  );
}
