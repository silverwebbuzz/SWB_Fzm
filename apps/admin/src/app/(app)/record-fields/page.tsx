'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/common/page-header';
import { FieldList } from '@/components/config/fields-editor';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { api, ApiError } from '@/lib/api';
import type { CustomFieldSet, MasterField, MasterType, RecordEntity } from '@/lib/types';

function FieldSetEditor({ set, types }: { set: CustomFieldSet; types: MasterType[] }) {
  const t = useTranslations('records');
  const tc = useTranslations('config');
  const qc = useQueryClient();
  const can = useCan();
  const readOnly = !can('masters.manage');
  const [fields, setFields] = useState<MasterField[]>(() => structuredClone(set.fields));
  const [group, setGroup] = useState<string[]>(set.groupUpdate);
  const save = useMutation({
    mutationFn: () => api<CustomFieldSet>(`/custom-fields/${set.entity}`, { method: 'PUT', json: { fields, groupUpdate: group.filter((k) => fields.some((f) => f.key === k)) } }),
    onSuccess: () => { toast.success(tc('saved')); qc.invalidateQueries({ queryKey: ['custom-fields'] }); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tc('error')),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t(`entity.${set.entity}`)}</CardTitle>
        <CardDescription>{t(`hint.${set.entity}`)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <FieldList fields={fields} onChange={setFields} readOnly={readOnly} types={types}
          extra={(f) => (
            <label className="flex items-center gap-2"><Checkbox checked={group.includes(f.key)} disabled={readOnly} onCheckedChange={(c) => setGroup(c ? [...group, f.key] : group.filter((k) => k !== f.key))} />{t('groupUpdate')}</label>
          )} />
        <div className="flex items-center justify-between gap-4 border-t pt-4">
          <p className="text-xs text-muted-foreground">{t('groupUpdateHint')}</p>
          {!readOnly ? <Button onClick={() => save.mutate()} disabled={save.isPending}>{tc('save')}</Button> : null}
        </div>
      </CardContent>
    </Card>
  );
}

export default function RecordFieldsPage() {
  const t = useTranslations('records');
  const [tab, setTab] = useState<RecordEntity>('EMPLOYEE');
  const sets = useQuery({ queryKey: ['custom-fields'], queryFn: () => api<CustomFieldSet[]>('/custom-fields') });
  const types = useQuery({ queryKey: ['master-types'], queryFn: () => api<MasterType[]>('/masters/types') });
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      {!sets.data || !types.data ? <Skeleton className="h-64 w-full" /> : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as RecordEntity)}>
          <TabsList className="mb-4">
            {(['EMPLOYEE', 'COMPANY'] as const).map((e) => <TabsTrigger key={e} value={e}>{t(`entity.${e}`)} ({sets.data.find((s) => s.entity === e)?.fields.length ?? 0})</TabsTrigger>)}
          </TabsList>
          {sets.data.map((s) => (
            <TabsContent key={s.entity} value={s.entity}><FieldSetEditor key={s.updatedAt ?? 'new'} set={s} types={types.data} /></TabsContent>
          ))}
        </Tabs>
      )}
    </>
  );
}
