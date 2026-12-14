'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CircleAlert, Lock } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/common/page-header';
import { ErrorBlock, LoadingBlock, Notice } from '@/components/common/states';
import { ApplicationStatus } from '@/components/common/status';
import { buttonVariants } from '@/components/ui/button';
import { api, ApiError } from '@/lib/api';
import type { Application, Catalog, Country, StepKey } from '@/lib/types';
import { STEPS } from '@/lib/types';
import { useFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { WizardProvider, type WizardContext } from './context';
import { ActivitiesStep } from './steps/activities';
import { CompanyStep } from './steps/company';
import { ManagersStep } from './steps/managers';
import { PackageStep } from './steps/package';
import { PaymentStep } from './steps/payment';
import { RemarksStep } from './steps/remarks';
import { ReviewStep } from './steps/review';
import { ShareholdersStep } from './steps/shareholders';
import { TermsStep } from './steps/terms';
import { companyName } from './ui';

const isStep = (s: string | null): s is StepKey => !!s && (STEPS as readonly string[]).includes(s);

/** The first step still to answer, or review when everything is answered. */
function firstOpen(app: Application): StepKey {
  if (app.status === 'AWAITING_PAYMENT') return 'payment';
  return STEPS.find((s) => s !== 'payment' && !app.completed.includes(s)) ?? 'review';
}

/** A step can be opened when every earlier answer step is done. */
function reachable(app: Application, step: StepKey) {
  if (step === 'payment') return app.status !== 'DRAFT' || app.can.pay;
  const idx = STEPS.indexOf(step);
  return STEPS.slice(0, idx).every((s) => s === 'payment' || app.completed.includes(s));
}

export function Wizard({ id }: { id: string }) {
  const t = useTranslations('wizard');
  const { money } = useFormat();
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const app = useQuery({ queryKey: ['application', id], queryFn: () => api<Application>(`/portal/applications/${id}`) });
  const catalog = useQuery({ queryKey: ['catalog'], queryFn: () => api<Catalog>('/portal/catalog'), staleTime: 5 * 60_000 });
  const countries = useQuery({ queryKey: ['countries'], queryFn: () => api<Country[]>('/portal/lookups/countries'), staleTime: Infinity });

  const [step, setStep] = useState<StepKey | null>(null);
  const [errors, setErrors] = useState<Record<string, Record<string, string>>>({});
  const [busy, setBusy] = useState(false);

  // Open the step from the address (?step=) or the first one still to answer.
  useEffect(() => {
    if (!app.data || step) return;
    const wanted = params.get('step');
    setStep(isStep(wanted) && reachable(app.data, wanted) ? wanted : firstOpen(app.data));
  }, [app.data, params, step]);

  const go = useCallback((s: StepKey) => {
    setStep(s);
    router.replace(`/apply/${id}?step=${s}`, { scroll: false });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [id, router]);

  const set = useCallback((a: Application) => {
    qc.setQueryData(['application', id], a);
    void qc.invalidateQueries({ queryKey: ['applications'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  }, [id, qc]);

  const ctx = useMemo<WizardContext | null>(() => {
    if (!app.data || !catalog.data || !countries.data || !step) return null;
    const a = app.data;
    const idx = STEPS.indexOf(step);
    const next = () => go(STEPS[Math.min(idx + 1, STEPS.length - 1)]);
    return {
      app: a, catalog: catalog.data, countries: countries.data, busy,
      readOnly: !a.can.edit,
      errors: errors[step] ?? {},
      go, next,
      back: () => (idx > 0 ? go(STEPS[idx - 1]) : router.push('/apply')),
      refresh: () => app.refetch(),
      save: async (data, opts) => {
        setBusy(true);
        try {
          const saved = await api<Application>(`/portal/applications/${id}/steps/${step}`, { method: 'PUT', json: { data } });
          set(saved);
          setErrors((e) => ({ ...e, [step]: {} }));
          if (opts?.exit) {
            toast.success(t('savedExit'));
            router.push('/dashboard');
          } else if (step !== 'review') go(STEPS[idx + 1]);
          return saved;
        } catch (e) {
          if (e instanceof ApiError && e.status === 400) {
            const fe = e.fieldErrors;
            setErrors((x) => ({ ...x, [step]: Object.keys(fe).length ? fe : { _: e.message } }));
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else toast.error(e instanceof Error ? e.message : t('saveFailed'));
          return null;
        } finally {
          setBusy(false);
        }
      },
    };
  }, [app, catalog.data, countries.data, step, busy, errors, go, id, router, set, t]);

  /** Checkout and resubmit report problems by step: show them on each step and open the first. */
  const showStepErrors = useCallback((se: Record<string, Record<string, string>>) => {
    setErrors(se);
    const first = STEPS.find((s) => se[s] && Object.keys(se[s]).length);
    if (first) go(first);
  }, [go]);

  if (app.isPending || catalog.isPending || countries.isPending) return <LoadingBlock rows={8} />;
  if (app.isError) return <ErrorBlock error={app.error} onRetry={() => app.refetch()} />;
  if (catalog.isError || countries.isError) return <ErrorBlock error={catalog.error ?? countries.error} onRetry={() => { void catalog.refetch(); void countries.refetch(); }} />;
  if (!ctx) return <LoadingBlock rows={8} />;
  const a = ctx.app;

  if (a.status === 'CANCELLED') {
    return <ErrorBlock error={new ApiError(404, null)} />;
  }

  const name = companyName(a.data.company);
  return (
    <WizardProvider value={ctx}>
      <PageHeader
        back={{ href: '/apply', label: t('allApplications') }}
        title={name ?? t('newCompany')}
        description={t(`typeLine.${a.type}`)}
        actions={<ApplicationStatus status={a.status} />}
      />
      {a.status === 'SUBMITTED' && a.request && !a.can.amend ? (
        <div className="mb-6">
          <Notice title={t('submittedTitle', { number: a.request.number })} action={<Link href={`/requests/${a.request.id}`} className={buttonVariants({ size: 'sm' })}>{t('track')}</Link>}>{t('submittedBody')}</Notice>
        </div>
      ) : null}
      {a.can.amend && a.request ? (
        <div className="mb-6">
          <Notice title={t('amendTitle')}>{t('amendBody')}</Notice>
        </div>
      ) : null}
      {a.status === 'AWAITING_PAYMENT' && step !== 'payment' ? (
        <div className="mb-6">
          <Notice title={t('lockedTitle')} action={<button type="button" onClick={() => go('payment')} className={buttonVariants({ size: 'sm' })}>{t('toPayment')}</button>}>{t('lockedBody')}</Notice>
        </div>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <nav aria-label={t('stepList')} className="lg:sticky lg:top-32 lg:self-start">
          <ol className="flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
            {STEPS.map((s, i) => {
              const done = s === 'payment' ? a.invoice?.status === 'PAID' || a.status === 'SUBMITTED' : a.completed.includes(s);
              const bad = !!errors[s] && Object.keys(errors[s]).length > 0;
              const can = reachable(a, s);
              const active = s === step;
              return (
                <li key={s} className="shrink-0">
                  <button
                    type="button"
                    disabled={!can}
                    onClick={() => go(s)}
                    aria-current={active ? 'step' : undefined}
                    className={cn('flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-start text-sm transition-colors', active ? 'bg-foreground text-background' : can ? 'hover:bg-muted' : 'cursor-not-allowed text-muted-foreground/60')}
                  >
                    <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold', active ? 'border-background' : done ? 'border-foreground bg-foreground text-background' : '')}>
                      {bad ? <CircleAlert className="size-3.5 text-destructive" /> : done && !active ? <Check className="size-3.5" /> : !can ? <Lock className="size-3" /> : i + 1}
                    </span>
                    <span className="whitespace-nowrap">{t(`steps.${s}.title`)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="mt-4 hidden rounded-xl border px-4 py-3 lg:block">
            <p className="text-xs text-muted-foreground">{t('progress', { done: a.completed.filter((s) => s !== 'payment').length, total: STEPS.length - 1 })}</p>
            <p className="mt-2 text-xs text-muted-foreground">{t('total')}</p>
            <p className="text-lg font-semibold tabular-nums">{money(a.invoice?.total ?? a.quote.total)}</p>
          </div>
        </nav>

        <section className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight">{t(`steps.${step}.title`)}</h2>
          <p className="mt-1 mb-6 text-sm text-muted-foreground">{t(`steps.${step}.body`)}</p>
          <div className="min-w-0">
            {step === 'package' ? <PackageStep key={step} /> : null}
            {step === 'activities' ? <ActivitiesStep key={step} /> : null}
            {step === 'company' ? <CompanyStep key={step} /> : null}
            {step === 'shareholders' ? <ShareholdersStep key={step} /> : null}
            {step === 'managers' ? <ManagersStep key={step} /> : null}
            {step === 'remarks' ? <RemarksStep key={step} /> : null}
            {step === 'terms' ? <TermsStep key={step} /> : null}
            {step === 'review' ? <ReviewStep key={step} onStepErrors={showStepErrors} onDone={set} /> : null}
            {step === 'payment' ? <PaymentStep key={step} onDone={set} /> : null}
          </div>
        </section>
      </div>
    </WizardProvider>
  );
}
