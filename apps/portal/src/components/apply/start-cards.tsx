'use client';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, Building2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { Application } from '@/lib/types';

/** Starts a new company application. The formation type (standard, fast, re-domiciliation) is chosen in its first step. */
export function StartCards({ open }: { open: boolean }) {
  const t = useTranslations('apply.types');
  const router = useRouter();
  const start = useMutation({
    mutationFn: () => api<Application>('/portal/applications', { method: 'POST', json: { type: 'STANDARD' } }),
    onSuccess: (a) => router.push(`/apply/${a.id}`),
    onError: (e) => toast.error(e.message),
  });
  if (!open) return <p className="rounded-xl border border-dashed px-5 py-6 text-sm text-muted-foreground">{t('closed')}</p>;
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <button
        type="button"
        disabled={start.isPending}
        onClick={() => start.mutate()}
        className="group flex flex-col items-start gap-3 rounded-xl border p-5 text-start transition-colors hover:border-foreground disabled:opacity-60"
      >
        <span className="flex size-10 items-center justify-center rounded-full border group-hover:bg-foreground group-hover:text-background"><Building2 className="size-5" /></span>
        <span className="font-semibold">{t('NEW.title')}</span>
        <span className="text-sm text-muted-foreground">{t('NEW.body')}</span>
        <span className="mt-auto inline-flex items-center gap-1 text-sm font-medium">{t('start')}<ArrowRight className="size-4 rtl:rotate-180" /></span>
      </button>
    </div>
  );
}
