'use client';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ScrollText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, qs } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { AuditEntry, Page } from '@/lib/types';
import { cn } from '@/lib/utils';
import { DataTable } from './data-table';
import { EmptyState } from './page-header';

export interface AuditFilters {
  search?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  from?: string;
  to?: string;
}

function JsonDiff({ before, after }: { before: unknown; after: unknown }) {
  const t = useTranslations('audit');
  const b = (before ?? {}) as Record<string, unknown>;
  const a = (after ?? {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])];
  if (!keys.length) return <p className="text-sm text-muted-foreground">{t('noChanges')}</p>;
  const show = (v: unknown) => (v === undefined ? '—' : typeof v === 'string' ? v : JSON.stringify(v));
  return (
    <div className="overflow-hidden rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted text-xs uppercase tracking-wide text-muted-foreground">
          <tr><th className="px-3 py-2 text-start">{t('field')}</th><th className="px-3 py-2 text-start">{t('before')}</th><th className="px-3 py-2 text-start">{t('after')}</th></tr>
        </thead>
        <tbody>
          {keys.map((k) => {
            const changed = JSON.stringify(b[k]) !== JSON.stringify(a[k]);
            return (
              <tr key={k} className="border-t align-top">
                <td className="px-3 py-2 font-mono text-xs">{k}</td>
                <td className="px-3 py-2 break-all text-muted-foreground">{show(b[k])}</td>
                <td className={cn('px-3 py-2 break-all', changed && 'font-semibold')}>{show(a[k])}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Paginated audit trail; reused on the audit page and on record detail pages. */
export function AuditTable({ filters, pageSize = 20 }: { filters: AuditFilters; pageSize?: number }) {
  const t = useTranslations('audit');
  const { dateTime } = useDates();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AuditEntry | null>(null);
  const key = JSON.stringify(filters);
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setPage(1);
  }

  const query = useQuery({
    queryKey: ['audit', filters, page, pageSize],
    queryFn: () => api<Page<AuditEntry>>(`/audit${qs({ ...filters, from: filters.from ? `${filters.from}T00:00:00+04:00` : undefined, to: filters.to ? `${filters.to}T23:59:59+04:00` : undefined, page, pageSize })}`),
    placeholderData: (prev) => prev,
  });

  const columns = useMemo<ColumnDef<AuditEntry, unknown>[]>(
    () => [
      { id: 'at', header: t('col.time'), size: 170, cell: ({ row: { original: e } }) => <span className="whitespace-nowrap tabular-nums text-muted-foreground">{dateTime(e.at)}</span> },
      { id: 'actor', header: t('col.actor'), cell: ({ row: { original: e } }) => <span className="whitespace-nowrap">{e.actorEmail ?? t('system')}</span> },
      { id: 'action', header: t('col.action'), cell: ({ row: { original: e } }) => <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{e.action}</span> },
      { id: 'summary', header: t('col.summary'), cell: ({ row: { original: e } }) => <span className="line-clamp-1">{e.summary}</span> },
      { id: 'ip', header: t('col.ip'), cell: ({ row: { original: e } }) => <span className="font-mono text-xs text-muted-foreground">{e.ip ?? '—'}</span> },
    ],
    [t, dateTime],
  );

  return (
    <>
      <DataTable
        columns={columns}
        data={query.data?.items ?? []}
        total={query.data?.total}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        loading={query.isPending}
        onRowClick={setOpen}
        empty={<EmptyState icon={ScrollText} title={t('emptyTitle')} description={t('emptyBody')} />}
      />
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="sm:max-w-2xl">
          {open ? (
            <>
              <DialogHeader>
                <DialogTitle>{open.summary}</DialogTitle>
                <DialogDescription>
                  {dateTime(open.at)} · {open.actorEmail ?? t('system')} · <span className="font-mono">{open.action}</span>
                </DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
                <dt className="text-muted-foreground">{t('entity')}</dt><dd className="font-mono text-xs break-all">{open.entityType}{open.entityId ? ` · ${open.entityId}` : ''}</dd>
                <dt className="text-muted-foreground">{t('col.ip')}</dt><dd className="font-mono text-xs">{open.ip ?? '—'}</dd>
                <dt className="text-muted-foreground">{t('requestId')}</dt><dd className="font-mono text-xs break-all">{open.requestId ?? '—'}</dd>
              </dl>
              <JsonDiff before={open.before} after={open.after} />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
