'use client';
import { AlertTriangle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/controls';
import { ApiError } from '@/lib/api';

export function LoadingBlock({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}
    </div>
  );
}

export function ErrorBlock({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const t = useTranslations('common');
  const notFound = error instanceof ApiError && error.status === 404;
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border px-6 py-12 text-center">
      <AlertTriangle className="size-5" />
      <p className="font-medium">{notFound ? t('notFound') : t('loadError')}</p>
      {!notFound && error instanceof Error ? <p className="max-w-md text-sm text-destructive">{error.message}</p> : null}
      {onRetry && !notFound ? <Button variant="outline" size="sm" onClick={onRetry}>{t('retry')}</Button> : null}
    </div>
  );
}

/** A message for the whole form (not tied to one field). */
export function FormAlert({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return <div role="alert" className="rounded-lg border-2 border-destructive px-4 py-3 text-sm font-medium text-destructive">{children}</div>;
}

export function Notice({ title, children, action }: { title: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border-2 border-foreground px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-semibold">{title}</p>
        {children ? <div className="mt-1 text-sm text-muted-foreground">{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
