'use client';
import { CalendarPlus, Search } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense, useState } from 'react';
import { AddLeaveDialog, dubaiToday, LeaveTable } from '@/components/common/leave';
import { PageHeader } from '@/components/common/page-header';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useDebounced } from '@/lib/use-debounce';

function Leaves() {
  const t = useTranslations('leaves');
  const params = useSearchParams();
  const router = useRouter();
  const can = useCan();
  const today = dubaiToday();
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState(params.get('today') ? today : '');
  const [to, setTo] = useState(params.get('today') ? today : '');
  const [adding, setAdding] = useState(params.get('add') === '1' && can('leaves.manage'));
  const q = useDebounced(search);

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={can('leaves.manage') ? <Button onClick={() => setAdding(true)}><CalendarPlus />{t('add')}</Button> : null}
      />
      <Card>
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('searchPlaceholder')} className="ps-9" />
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">{t('col.from')}<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" /></label>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">{t('col.to')}<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" /></label>
          <Button variant={from === today && to === today ? 'default' : 'outline'} size="sm" onClick={() => { setFrom(today); setTo(today); }}>{t('today')}</Button>
          {from || to ? <Button variant="ghost" size="sm" onClick={() => { setFrom(''); setTo(''); }}>{t('clear')}</Button> : null}
        </div>
        <LeaveTable filters={{ search: q, from: from || undefined, to: to || undefined }} />
      </Card>
      <AddLeaveDialog open={adding} onOpenChange={(o) => { setAdding(o); if (!o && params.get('add')) router.replace('/leaves'); }} />
    </>
  );
}

export default function LeavesPage() {
  return <Suspense><Leaves /></Suspense>;
}
