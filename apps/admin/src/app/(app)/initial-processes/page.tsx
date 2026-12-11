'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/common/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardFooter } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/controls';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, ApiError } from '@/lib/api';
import type { InitialProcess, Page, Service } from '@/lib/types';

export default function InitialProcessesPage() {
  const t = useTranslations('initial');
  const tc = useTranslations('config');
  const qc = useQueryClient();
  const can = useCan();
  const editable = can('services.manage');
  const list = useQuery({ queryKey: ['initial-processes'], queryFn: () => api<InitialProcess[]>('/initial-processes') });
  const services = useQuery({ queryKey: ['services'], queryFn: () => api<Page<Service>>('/services?pageSize=100') });
  const [map, setMap] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (list.data && !dirty) setMap(Object.fromEntries(list.data.map((e) => [e.key, e.service?.id ?? 'none']))); }, [list.data, dirty]);
  const save = useMutation({
    mutationFn: () => api<InitialProcess[]>('/initial-processes', { method: 'PUT', json: { services: Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v === 'none' ? null : v])) } }),
    onSuccess: (d) => { toast.success(tc('saved')); setDirty(false); qc.setQueryData(['initial-processes'], d); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tc('error')),
  });
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <Card>
        {!list.data ? <Skeleton className="h-64 w-full" /> : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>{t('journey')}</TableHead><TableHead>{t('service')}</TableHead><TableHead className="w-40">{t('usedFrom')}</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {list.data.map((e) => {
                const svc = services.data?.items.find((s) => s.id === map[e.key]);
                return (
                  <TableRow key={e.key}>
                    <TableCell className="font-medium">{t(`entry.${e.key}`)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Select value={map[e.key] ?? 'none'} disabled={!editable} onValueChange={(v) => { setMap({ ...map, [e.key]: v }); setDirty(true); }}>
                          <SelectTrigger className="w-72" aria-label={t(`entry.${e.key}`)}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">{t('notSet')}</SelectItem>
                            {services.data?.items.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}{s.active ? '' : ` · ${tc('inactive')}`}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        {svc ? <Link href={`/services/${svc.id}`} className="text-xs underline underline-offset-4">{t('open')}</Link> : null}
                        {svc && !svc.active ? <Badge variant="dashed">{tc('inactive')}</Badge> : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{t('phase', { n: e.phase })}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        {editable ? <CardFooter className="justify-between border-t pt-4"><p className="text-xs text-muted-foreground">{t('hint')}</p><Button onClick={() => save.mutate()} disabled={!dirty || save.isPending}>{tc('save')}</Button></CardFooter> : null}
      </Card>
    </>
  );
}
