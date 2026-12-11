'use client';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { AuditTable } from '@/components/common/audit-table';
import { PageHeader } from '@/components/common/page-header';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api } from '@/lib/api';
import { useDebounced } from '@/lib/use-debounce';

export default function AuditPage() {
  const t = useTranslations('audit');
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('all');
  const [entityType, setEntityType] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const q = useDebounced(search);
  const facets = useQuery({ queryKey: ['audit-facets'], queryFn: () => api<{ actions: string[]; entityTypes: string[] }>('/audit/facets') });

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <Card>
        <div className="flex flex-col gap-2 border-b p-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('searchPlaceholder')} className="ps-9" />
          </div>
          <Select value={action} onValueChange={setAction}>
            <SelectTrigger className="lg:w-52"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('allActions')}</SelectItem>
              {facets.data?.actions.map((a) => <SelectItem key={a} value={a}><span className="font-mono text-xs">{a}</span></SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={entityType} onValueChange={setEntityType}>
            <SelectTrigger className="lg:w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('allEntities')}</SelectItem>
              {facets.data?.entityTypes.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="lg:w-40" aria-label={t('from')} />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="lg:w-40" aria-label={t('to')} />
        </div>
        <AuditTable filters={{ search: q || undefined, action: action === 'all' ? undefined : action, entityType: entityType === 'all' ? undefined : entityType, from: from || undefined, to: to || undefined }} />
      </Card>
    </>
  );
}
