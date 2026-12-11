'use client';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, Building2, Repeat, Zap } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { Application, FormationType } from '@/lib/types';

const TYPES: { type: FormationType; icon: typeof Building2 }[] = [
  { type: 'STANDARD', icon: Building2 },
  { type: 'FAWRI', icon: Zap },
  { type: 'REDOMICILIATION', icon: Repeat },
];

/** The ways to start a company. Each starts a new application and opens the wizard. */
export function StartCards({ open }: { open: boolean }) {
  const t = useTranslations('apply.types');
  const router = useRouter();
  const start = useMutation({
    mutationFn: (type: FormationType) => api<Application>('/portal/applications', { method: 'POST', json: { type } }),
    onSuccess: (a) => router.push(`/apply/${a.id}`),
    onError: (e) => toast.error(e.message),
  });
  if (!open) return <p className="rounded-xl border border-dashed px-5 py-6 text-sm text-muted-foreground">{t('closed')}</p>;
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {TYPES.map(({ type, icon: Icon }) => (
        <button
          key={type}
          type="button"
          disabled={start.isPending}
          onClick={() => start.mutate(type)}
          className="group flex flex-col items-start gap-3 rounded-xl border p-5 text-start transition-colors hover:border-foreground disabled:opacity-60"
        >
          <span className="flex size-10 items-center justify-center rounded-full border group-hover:bg-foreground group-hover:text-background"><Icon className="size-5" /></span>
          <span className="font-semibold">{t(`${type}.title`)}</span>
          <span className="text-sm text-muted-foreground">{t(`${type}.body`)}</span>
          <span className="mt-auto inline-flex items-center gap-1 text-sm font-medium">{t('start')}<ArrowRight className="size-4 rtl:rotate-180" /></span>
        </button>
      ))}
    </div>
  );
}
