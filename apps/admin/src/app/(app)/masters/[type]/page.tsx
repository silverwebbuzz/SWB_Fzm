'use client';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Database, Download, FileUp, Lock, Plus, Search, Trash2 } from 'lucide-react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/common/data-table';
import { Field } from '@/components/common/field';
import { MasterPicker } from '@/components/common/master-picker';
import { EmptyState, PageHeader } from '@/components/common/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox, Skeleton, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError, qs } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { MasterField, MasterFieldType, MasterItem, MasterType, Option, Page } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';

const FIELD_TYPES: MasterFieldType[] = ['text', 'textarea', 'number', 'money', 'boolean', 'date', 'select', 'reference'];
const RESERVED = ['id', 'code', 'name', 'nameAr', 'active', 'sortOrder', 'createdAt', 'updatedAt'];
interface ImportResult { created: number; updated: number; errors: { row: number; message: string }[]; dryRun: boolean }

function AttributeInput({ f, value, onChange, id }: { f: MasterField; value: unknown; onChange: (v: unknown) => void; id: string }) {
  const t = useTranslations('masters');
  switch (f.type) {
    case 'textarea':
      return <Textarea id={id} rows={2} value={(value as string) ?? ''} maxLength={f.maxLength} onChange={(e) => onChange(e.target.value || undefined)} />;
    case 'number':
    case 'money':
      return <Input id={id} type="number" step={f.type === 'money' ? '0.01' : 'any'} min={f.min} max={f.max} value={value === undefined || value === null ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />;
    case 'boolean':
      return <div className="flex h-9 items-center"><Switch id={id} checked={value === true} onCheckedChange={(c) => onChange(c)} /></div>;
    case 'date':
      return <Input id={id} type="date" dir="ltr" value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value || undefined)} />;
    case 'select':
      return (
        <Select value={(value as string) || undefined} onValueChange={(v) => onChange(v === '__none' ? undefined : v)}>
          <SelectTrigger id={id}><SelectValue placeholder={t('choose')} /></SelectTrigger>
          <SelectContent>
            {!f.required ? <SelectItem value="__none">{t('none')}</SelectItem> : null}
            {(f.options ?? []).map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      );
    case 'reference':
      return <MasterPicker id={id} type={f.refType!} value={value as string | undefined} onChange={(v) => onChange(v)} />;
    default:
      return <Input id={id} value={(value as string) ?? ''} maxLength={f.maxLength} onChange={(e) => onChange(e.target.value || undefined)} />;
  }
}

function ItemDialog({ type, item, open, onOpenChange }: { type: MasterType; item: MasterItem | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations('masters');
  const tc = useTranslations('config');
  const qc = useQueryClient();
  const can = useCan();
  const readOnly = !can('masters.manage');
  const [form, setForm] = useState(() => ({
    code: item?.code ?? '', name: item?.name ?? '', nameAr: item?.nameAr ?? '', sortOrder: item?.sortOrder ?? 0, active: item?.active ?? true,
    attributes: { ...(item?.attributes ?? {}) } as Record<string, unknown>,
  }));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const done = (msg: string) => { toast.success(msg); qc.invalidateQueries({ queryKey: ['master-items', type.key] }); qc.invalidateQueries({ queryKey: ['master-types'] }); onOpenChange(false); };
  const onError = (e: unknown) => toast.error(e instanceof ApiError ? e.message : tc('error'));
  const save = useMutation({
    mutationFn: () => {
      const attributes = Object.fromEntries(Object.entries(form.attributes).filter(([, v]) => v !== undefined && v !== ''));
      const json = { ...form, nameAr: form.nameAr || undefined, attributes };
      return item ? api(`/masters/${type.key}/items/${item.id}`, { method: 'PATCH', json }) : api(`/masters/${type.key}/items`, { method: 'POST', json });
    },
    onSuccess: () => done(tc('saved')), onError,
  });
  const remove = useMutation({ mutationFn: () => api(`/masters/${type.key}/items/${item!.id}`, { method: 'DELETE' }), onSuccess: () => done(t('deleted')), onError: (e) => { setConfirmDelete(false); onError(e); } });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{item ? item.name : t('newItem', { type: type.name })}</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <fieldset disabled={readOnly} className="grid gap-4 sm:grid-cols-2">
            <Field label={t('code')} htmlFor="mi-code"><Input id="mi-code" dir="ltr" className="font-mono" required maxLength={60} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
            <Field label={t('sortOrder')} htmlFor="mi-sort"><Input id="mi-sort" type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) || 0 })} /></Field>
            <Field label={tc('name')} htmlFor="mi-name"><Input id="mi-name" required maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label={tc('nameAr')} htmlFor="mi-name-ar"><Input id="mi-name-ar" dir="rtl" maxLength={200} value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} /></Field>
            {type.fields.map((f) => (
              <Field key={f.key} label={`${f.label}${f.required ? ' *' : ''}`} htmlFor={`mi-${f.key}`} className={f.type === 'textarea' ? 'sm:col-span-2' : undefined}>
                <AttributeInput id={`mi-${f.key}`} f={f} value={form.attributes[f.key]} onChange={(v) => setForm({ ...form, attributes: { ...form.attributes, [f.key]: v } })} />
              </Field>
            ))}
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={form.active} onCheckedChange={(c) => setForm({ ...form, active: c })} />{t('activeHint')}</label>
          </fieldset>
          <DialogFooter className="sm:justify-between">
            {item && !readOnly ? <Button type="button" variant="ghost" onClick={() => setConfirmDelete(true)}><Trash2 />{tc('delete')}</Button> : <span />}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{readOnly ? tc('close') : tc('cancel')}</Button>
              {!readOnly ? <Button type="submit" disabled={save.isPending}>{tc('save')}</Button> : null}
            </div>
          </DialogFooter>
        </form>
        <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} title={t('deleteItemTitle')} description={t('deleteItemBody', { name: item?.name ?? '' })} confirmLabel={tc('delete')} cancelLabel={tc('cancel')} busy={remove.isPending} onConfirm={() => remove.mutate()} />
      </DialogContent>
    </Dialog>
  );
}

function ImportDialog({ type, open, onOpenChange }: { type: MasterType; open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations('masters');
  const tc = useTranslations('config');
  const qc = useQueryClient();
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const run = useMutation({
    mutationFn: (v: { csv: string; dryRun: boolean }) => api<ImportResult>(`/masters/${type.key}/import`, { method: 'POST', json: v }),
    onSuccess: (r) => {
      setResult(r);
      if (!r.dryRun && !r.errors.length) {
        toast.success(t('imported', { created: r.created, updated: r.updated }));
        qc.invalidateQueries({ queryKey: ['master-items', type.key] });
        qc.invalidateQueries({ queryKey: ['master-types'] });
        onOpenChange(false);
      }
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tc('error')),
  });
  const ready = result?.dryRun && !result.errors.length;
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setCsv(null); setResult(null); setFileName(''); } onOpenChange(o); }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader><DialogTitle>{t('importTitle', { type: type.name })}</DialogTitle><DialogDescription>{t('importHint')}</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <Button variant="link" className="h-auto p-0" asChild><a href={`/api/masters/${type.key}/template`} download><Download />{t('downloadTemplate')}</a></Button>
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed p-4 text-sm hover:border-foreground">
            <FileUp className="size-5 shrink-0" />
            <span className="flex-1 truncate">{fileName || t('chooseCsv')}</span>
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              if (f.size > 15_000_000) { toast.error(t('fileTooLarge')); return; }
              setFileName(f.name);
              setResult(null);
              const text = await f.text();
              setCsv(text);
              run.mutate({ csv: text, dryRun: true });
            }} />
          </label>
          {run.isPending ? <Skeleton className="h-16 w-full" /> : result ? (
            <div className="space-y-2 rounded-lg border p-4 text-sm">
              <p className="font-medium">{result.errors.length ? t('checkFailed', { n: result.errors.length }) : t('checkPassed', { created: result.created, updated: result.updated })}</p>
              {result.errors.length ? (
                <ul className="max-h-48 space-y-1 overflow-y-auto text-xs">
                  {result.errors.slice(0, 100).map((e, i) => <li key={i}><span className="font-mono">{t('row', { n: e.row })}</span> · {e.message}</li>)}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{tc('cancel')}</Button>
          <Button disabled={!ready || run.isPending} onClick={() => csv && run.mutate({ csv, dryRun: false })}>{t('import')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FieldsEditor({ type, types }: { type: MasterType; types: MasterType[] }) {
  const t = useTranslations('masters');
  const tb = useTranslations('builder');
  const tc = useTranslations('config');
  const qc = useQueryClient();
  const can = useCan();
  const readOnly = type.isSystem || !can('masters.manage');
  const [fields, setFields] = useState<MasterField[]>(() => structuredClone(type.fields));
  const [meta, setMeta] = useState({ name: type.name, nameAr: type.nameAr ?? '', description: type.description ?? '' });
  const set = (i: number, patch: Partial<MasterField>) => setFields(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const save = useMutation({
    mutationFn: () => api<MasterType>(`/masters/types/${type.key}`, { method: 'PATCH', json: { ...meta, ...(type.isSystem ? {} : { fields }) } }),
    onSuccess: () => { toast.success(tc('saved')); qc.invalidateQueries({ queryKey: ['master-types'] }); qc.invalidateQueries({ queryKey: ['master-type', type.key] }); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : tc('error')),
  });
  const setOptions = (i: number, options: Option[]) => set(i, { options });
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>{tc('details')}</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label={tc('name')}><Input value={meta.name} disabled={!can('masters.manage')} onChange={(e) => setMeta({ ...meta, name: e.target.value })} /></Field>
          <Field label={tc('nameAr')}><Input dir="rtl" value={meta.nameAr} disabled={!can('masters.manage')} onChange={(e) => setMeta({ ...meta, nameAr: e.target.value })} /></Field>
          <Field label={tc('description')} className="sm:col-span-2"><Input value={meta.description} disabled={!can('masters.manage')} onChange={(e) => setMeta({ ...meta, description: e.target.value })} /></Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{t('fields')}{type.isSystem ? <Lock className="size-3.5" /> : null}</CardTitle>
          <CardDescription>{type.isSystem ? t('systemFieldsHint') : t('fieldsHint')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {fields.map((f, i) => (
            <div key={i} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-12">
              <Field label={tb('label')} className="sm:col-span-3"><Input value={f.label} disabled={readOnly} onChange={(e) => set(i, { label: e.target.value })} /></Field>
              <Field label={tb('labelAr')} className="sm:col-span-3"><Input dir="rtl" value={f.labelAr ?? ''} disabled={readOnly} onChange={(e) => set(i, { labelAr: e.target.value || undefined })} /></Field>
              <Field label={tb('key')} className="sm:col-span-2"><Input dir="ltr" className="font-mono" value={f.key} disabled={readOnly} onChange={(e) => set(i, { key: e.target.value.replace(/[^A-Za-z0-9_]/g, '').slice(0, 40) })} /></Field>
              <Field label={tb('typeLabel')} className="sm:col-span-3">
                <Select value={f.type} disabled={readOnly} onValueChange={(v) => set(i, { type: v as MasterFieldType, options: v === 'select' ? f.options ?? [] : undefined, refType: v === 'reference' ? f.refType : undefined })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{FIELD_TYPES.map((x) => <SelectItem key={x} value={x}>{t(`fieldType.${x}`)}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <div className="flex items-end justify-end sm:col-span-1">
                {!readOnly ? <Button variant="ghost" size="icon-sm" onClick={() => setFields(fields.filter((_, j) => j !== i))} aria-label={tb('remove')}><Trash2 /></Button> : null}
              </div>
              {f.type === 'reference' ? (
                <Field label={t('refType')} className="sm:col-span-6">
                  <Select value={f.refType || undefined} disabled={readOnly} onValueChange={(v) => set(i, { refType: v })}>
                    <SelectTrigger><SelectValue placeholder={t('choose')} /></SelectTrigger>
                    <SelectContent>{types.map((x) => <SelectItem key={x.key} value={x.key}>{x.name}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
              ) : null}
              {f.type === 'select' ? (
                <Field label={tb('options')} hint={t('optionsHint')} className="sm:col-span-12">
                  <Textarea rows={3} dir="ltr" className="font-mono text-xs" disabled={readOnly}
                    value={(f.options ?? []).map((o) => (o.label === o.value ? o.value : `${o.value}=${o.label}`)).join('\n')}
                    onChange={(e) => setOptions(i, e.target.value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [v, ...rest] = l.split('='); return { value: v.trim(), label: (rest.join('=') || v).trim() }; }))} />
                </Field>
              ) : null}
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm sm:col-span-12">
                <label className="flex items-center gap-2"><Checkbox checked={!!f.required} disabled={readOnly} onCheckedChange={(c) => set(i, { required: !!c || undefined })} />{tb('required')}</label>
                <label className="flex items-center gap-2"><Checkbox checked={!!f.inList} disabled={readOnly} onCheckedChange={(c) => set(i, { inList: !!c || undefined })} />{t('inList')}</label>
                {RESERVED.includes(f.key) ? <span className="font-medium">{t('reservedKey')}</span> : null}
              </div>
            </div>
          ))}
          {!fields.length ? <p className="py-4 text-center text-sm text-muted-foreground">{t('noFields')}</p> : null}
          {!readOnly ? (
            <Button variant="outline" size="sm" onClick={() => {
              const taken = fields.map((f) => f.key);
              let key = 'field';
              for (let n = 2; taken.includes(key); n++) key = `field${n}`;
              setFields([...fields, { key, label: tb('newField'), type: 'text', inList: true }]);
            }}><Plus />{tb('addField')}</Button>
          ) : null}
        </CardContent>
      </Card>
      {can('masters.manage') ? <div className="flex justify-end"><Button onClick={() => save.mutate()} disabled={save.isPending}>{tc('save')}</Button></div> : null}
    </div>
  );
}

function MasterTypePageInner() {
  const t = useTranslations('masters');
  const tc = useTranslations('config');
  const { type: key } = useParams<{ type: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const can = useCan();
  const { date } = useDates();
  const [tab, setTab] = useState(params.get('tab') === 'fields' ? 'fields' : 'items');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<MasterItem | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const [deletingType, setDeletingType] = useState(false);
  const q = useDebounced(search, 300);
  const types = useQuery({ queryKey: ['master-types'], queryFn: () => api<MasterType[]>('/masters/types') });
  const type = types.data?.find((x) => x.key === key);
  const items = useQuery({
    queryKey: ['master-items', key, q, status, page],
    queryFn: () => api<Page<MasterItem>>(`/masters/${key}/items${qs({ search: q, page, pageSize: 25, active: status === 'all' ? undefined : status === 'active' })}`),
    placeholderData: keepPreviousData,
  });
  const removeType = useMutation({
    mutationFn: () => api(`/masters/types/${key}`, { method: 'DELETE' }),
    onSuccess: () => router.push('/masters'),
    onError: (e) => { setDeletingType(false); toast.error(e instanceof ApiError ? e.message : tc('error')); },
  });

  const columns = useMemo<ColumnDef<MasterItem, unknown>[]>(() => {
    if (!type) return [];
    const extra = type.fields.filter((f) => f.inList).slice(0, 4).map<ColumnDef<MasterItem, unknown>>((f) => ({
      id: f.key,
      header: f.label,
      cell: ({ row: { original: r } }) => {
        const v = r.attributes[f.key];
        if (v === undefined || v === null || v === '') return <span className="text-muted-foreground">—</span>;
        if (f.type === 'reference') return r.labels[f.key] ?? '…';
        if (f.type === 'boolean') return v ? t('yes') : t('no');
        if (f.type === 'select') return f.options?.find((o) => o.value === v)?.label ?? String(v);
        if (f.type === 'date') return date(String(v));
        return <span className="line-clamp-1">{String(v)}</span>;
      },
    }));
    return [
      { id: 'code', header: t('code'), cell: ({ row: { original: r } }) => <span className="font-mono text-xs">{r.code}</span> },
      { id: 'name', header: tc('name'), cell: ({ row: { original: r } }) => <div><p className="font-medium">{r.name}</p>{r.nameAr ? <p className="w-fit text-xs text-muted-foreground" dir="rtl">{r.nameAr}</p> : null}</div> },
      ...extra,
      { id: 'active', header: t('status'), cell: ({ row: { original: r } }) => (r.active ? <Badge variant="outline">{t('active')}</Badge> : <Badge variant="muted">{t('inactive')}</Badge>) },
    ];
  }, [type, t, tc, date]);

  if (types.isPending) return <Skeleton className="h-96 w-full" />;
  if (!type) return <EmptyState icon={Database} title={t('notFound')} />;
  return (
    <>
      <PageHeader back={{ href: '/masters', label: t('title') }} title={type.name} description={type.description ?? <span className="font-mono">{type.key}</span>}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild><a href={`/api/masters/${type.key}/export`} download><Download />{t('export')}</a></Button>
            {can('masters.manage') ? <Button variant="outline" onClick={() => setImporting(true)}><FileUp />{t('import')}</Button> : null}
            {can('masters.manage') ? <Button onClick={() => setEditing('new')}><Plus />{t('addItem')}</Button> : null}
          </div>
        } />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="items">{t('itemsTab', { n: type.itemCount ?? 0 })}</TabsTrigger>
          <TabsTrigger value="fields">{t('fieldsTab')}</TabsTrigger>
        </TabsList>
        <TabsContent value="items">
          <Card>
            <div className="flex flex-col gap-3 border-b p-4 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="ps-9" placeholder={t('search')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
              </div>
              <Select value={status} onValueChange={(v) => { setStatus(v as typeof status); setPage(1); }}>
                <SelectTrigger className="sm:w-44"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('allStatuses')}</SelectItem>
                  <SelectItem value="active">{t('active')}</SelectItem>
                  <SelectItem value="inactive">{t('inactive')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DataTable columns={columns} data={items.data?.items ?? []} total={items.data?.total} page={page} pageSize={25} onPageChange={setPage} loading={items.isPending}
              onRowClick={(r) => setEditing(r)} empty={<EmptyState icon={Database} title={t('noItems')} />} />
          </Card>
        </TabsContent>
        <TabsContent value="fields">
          <FieldsEditor key={`${type.key}-${type.fields.length}`} type={type} types={types.data ?? []} />
          {!type.isSystem && can('masters.manage') ? (
            <Card className="mt-6">
              <CardHeader><CardTitle>{t('deleteType')}</CardTitle><CardDescription>{t('deleteTypeHint')}</CardDescription></CardHeader>
              <CardContent><Button variant="outline" onClick={() => setDeletingType(true)}><Trash2 />{t('deleteType')}</Button></CardContent>
            </Card>
          ) : null}
        </TabsContent>
      </Tabs>
      {editing ? <ItemDialog key={editing === 'new' ? 'new' : editing.id} type={type} item={editing === 'new' ? null : editing} open onOpenChange={(o) => !o && setEditing(null)} /> : null}
      <ImportDialog type={type} open={importing} onOpenChange={setImporting} />
      <ConfirmDialog open={deletingType} onOpenChange={setDeletingType} title={t('deleteType')} description={t('deleteTypeBody', { name: type.name })} confirmLabel={tc('delete')} cancelLabel={tc('cancel')} busy={removeType.isPending} onConfirm={() => removeType.mutate()} />
    </>
  );
}

export default function MasterTypePage() {
  return <Suspense><MasterTypePageInner /></Suspense>;
}
