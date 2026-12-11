'use client';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Field } from '@/components/common/field';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { MasterField, MasterFieldType, MasterType, Option } from '@/lib/types';

const FIELD_TYPES: MasterFieldType[] = ['text', 'textarea', 'number', 'money', 'boolean', 'date', 'select', 'reference'];
const RESERVED = ['id', 'code', 'name', 'nameAr', 'active', 'sortOrder', 'createdAt', 'updatedAt'];

/**
 * Editor for a list of typed fields (master types, company and employee record fields).
 * `extra` adds controls to each field's option row.
 */
export function FieldList({ fields, onChange: setFields, readOnly, types, extra }: {
  fields: MasterField[];
  onChange: (f: MasterField[]) => void;
  readOnly: boolean;
  types: MasterType[];
  extra?: (f: MasterField, i: number) => ReactNode;
}) {
  const t = useTranslations('masters');
  const tb = useTranslations('builder');
  const set = (i: number, patch: Partial<MasterField>) => setFields(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const setOptions = (i: number, options: Option[]) => set(i, { options });
  return (
    <>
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
                {extra?.(f, i)}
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
    </>
  );
}
