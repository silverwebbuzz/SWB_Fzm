'use client';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, ShieldX } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { use } from 'react';
import { ErrorBlock, LoadingBlock } from '@/components/common/states';
import { PublicFrame } from '@/components/shell/public-frame';
import { api, ApiError } from '@/lib/api';
import { useFormat } from '@/lib/format';
import type { Verification } from '@/lib/types';

export default function VerifyPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const t = useTranslations('verify');
  const ts = useTranslations('status.company');
  const { date, dateTime } = useFormat();
  const q = useQuery({ queryKey: ['verify', code], queryFn: () => api<Verification>(`/public/verify/${encodeURIComponent(code)}`), retry: false });

  return (
    <PublicFrame>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">{t('title')}</h1>
      {q.isPending ? <LoadingBlock rows={3} /> : q.isError ? (
        q.error instanceof ApiError && q.error.status === 404 ? (
          <div role="alert" className="rounded-xl border-2 border-foreground p-6">
            <ShieldX className="mb-3 size-8" />
            <p className="text-lg font-semibold">{t('notFound')}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t('notFoundBody', { code })}</p>
          </div>
        ) : <ErrorBlock error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <div className="space-y-6">
          <div className={q.data.valid ? 'rounded-xl bg-foreground p-6 text-background' : 'rounded-xl border-2 border-foreground p-6'}>
            {q.data.valid ? <BadgeCheck className="mb-3 size-8" /> : <ShieldX className="mb-3 size-8" />}
            <p className="text-lg font-semibold">{q.data.valid ? t('valid') : t('invalid')}</p>
            <p className={q.data.valid ? 'mt-1 text-sm text-background/70' : 'mt-1 text-sm text-muted-foreground'}>
              {q.data.valid ? t('validBody', { issuer: q.data.issuer }) : q.data.revokedAt ? t('revokedBody', { date: date(q.data.revokedAt) }) : t('invalidBody')}
            </p>
          </div>
          <dl className="divide-y rounded-xl border text-sm">
            {[
              [t('document'), q.data.name],
              [t('issuedOn'), dateTime(q.data.issuedAt)],
              [t('issuer'), q.data.issuer],
              [t('reference'), q.data.reference],
              [t('code'), <span key="c" className="font-mono">{q.data.code}</span>],
              ...(q.data.company ? [
                [t('company'), q.data.company.name],
                [t('licence'), q.data.company.licenceNumber ?? '—'],
                [t('companyStatus'), ts(q.data.company.status)],
                [t('expiry'), q.data.company.expiryDate ? date(q.data.company.expiryDate) : '—'],
              ] : []),
              ...(q.data.sha256 ? [[t('fingerprint'), <span key="h" className="font-mono text-xs break-all">{q.data.sha256}</span>]] : []),
            ].map(([k, v], i) => (
              <div key={i} className="grid grid-cols-[160px_1fr] gap-3 px-5 py-3"><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0">{v}</dd></div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">{t('fingerprintHint')}</p>
          <Link href="/verify" className="text-sm underline underline-offset-4">{t('another')}</Link>
        </div>
      )}
    </PublicFrame>
  );
}
