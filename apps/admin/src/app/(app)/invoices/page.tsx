'use client';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Receipt, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { DataTable } from '@/components/common/data-table';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { InvoiceDetail } from '@/components/work/invoice-card';
import { InvoiceStatusBadge } from '@/components/work/registry-badges';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, qs } from '@/lib/api';
import { useDates } from '@/lib/format';
import { useMoney } from '@/lib/money';
import type { InvoiceRow, InvoiceStatus, Page } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';

const STATUSES: InvoiceStatus[] = ['UNPAID', 'PENDING_REVIEW', 'PAID', 'CANCELLED'];

export default function InvoicesPage() {
  const t = useTranslations('registry');
  const money = useMoney();
  const { date } = useDates();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [open, setOpen] = useState<InvoiceRow | null>(null);
  const q = useDebounced(search);
  const list = useQuery({
    queryKey: ['invoices', q, status, page],
    queryFn: () => api<Page<InvoiceRow>>(`/invoices${qs({ search: q, status: status === 'all' ? undefined : status, page, pageSize: 20 })}`),
    placeholderData: (p) => p,
  });
  const columns = useMemo<ColumnDef<InvoiceRow, unknown>[]>(() => [
    { id: 'number', header: t('col.invoice'), cell: ({ row: { original: i } }) => <div><p className="font-mono text-sm font-medium">{i.number}</p><p className="text-xs text-muted-foreground">{t(`purpose.${i.purpose}`)}{i.request ? ` · ${i.request.number}` : ''}</p></div> },
    { id: 'customer', header: t('col.customer'), cell: ({ row: { original: i } }) => i.customer ? <div><p>{i.customer.firstName} {i.customer.lastName}</p><p className="text-xs text-muted-foreground">{i.customer.email}</p></div> : '—' },
    { id: 'issued', header: t('col.issued'), cell: ({ row: { original: i } }) => <span className="text-sm">{date(i.issuedAt)}</span> },
    { id: 'total', header: t('col.total'), cell: ({ row: { original: i } }) => <span className="tabular-nums">{money(i.total)}</span> },
    { id: 'status', header: t('col.status'), cell: ({ row: { original: i } }) => <div className="flex flex-col gap-1"><InvoiceStatusBadge status={i.status} />{i.payments[0] ? <span className="text-xs text-muted-foreground">{t(`method.${i.payments[0].method}`)}</span> : null}</div> },
  ], [t, date, money]);
  return (
    <>
      <PageHeader title={t('invoicesTitle')} description={t('invoicesSubtitle')} />
      <Card>
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('invoiceSearch')} className="ps-9" />
          </div>
          <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
            <SelectTrigger className="sm:w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('allStatuses')}</SelectItem>
              {STATUSES.map((s) => <SelectItem key={s} value={s}>{t(`invoiceStatus.${s}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <DataTable columns={columns} data={list.data?.items ?? []} total={list.data?.total} page={page} pageSize={20} onPageChange={setPage} loading={list.isPending}
          onRowClick={setOpen} empty={<EmptyState icon={Receipt} title={t('noInvoices')} />} />
      </Card>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('invoiceTitle')}</DialogTitle></DialogHeader>
          {open ? <InvoiceDetail invoice={open} showRequest /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
