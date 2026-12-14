'use client';
import { FileText, Info, Loader2, Paperclip, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Checkbox } from '@/components/ui/controls';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ApiError } from '@/lib/api';
import type { FileAccept, FormField, FormSchema, Option } from '@/lib/types';
import { cn } from '@/lib/utils';
import { MasterPicker, optionLabel, useMasterLabels } from './master-picker';

export type FormValues = Record<string, unknown>;

export function isVisible(f: FormField, values: FormValues) {
  if (!f.visibleIf) return true;
  const v = values[f.visibleIf.field];
  const arr = Array.isArray(v) ? v : [v];
  return arr.some((x) => f.visibleIf!.equals.some((e) => String(e) === String(x)));
}

const tr = (locale: string, en?: string, ar?: string) => (locale === 'ar' && ar ? ar : en ?? '');
const optLabel = (o: Option, locale: string) => tr(locale, o.label, o.labelAr);

interface FileMeta { id: string; originalName: string }

async function upload(file: File): Promise<FileMeta> {
  const body = new FormData();
  body.append('file', file);
  const res = await fetch('/api/files', { method: 'POST', body, headers: { 'x-swb-csrf': '1' }, credentials: 'same-origin' });
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  return res.json();
}

const ACCEPT_ATTR: Record<FileAccept, string> = { PDF: '.pdf', IMAGE: '.png,.jpg,.jpeg,.webp', PDF_IMAGE: '.pdf,.png,.jpg,.jpeg,.webp' };

function FileInput({ value, onChange, disabled, invalid, id, accept }: { value?: string; onChange: (v?: string) => void; disabled?: boolean; invalid?: boolean; id: string; accept?: FileAccept }) {
  const t = useTranslations('formRenderer');
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState<string | null>(null);
  return (
    <div className={cn('flex min-h-9 items-center gap-2 rounded-md border border-input px-3 py-1.5 text-sm', invalid && 'border-2 border-destructive')}>
      {value ? (
        <a href={`/api/files/${value}/content`} target="_blank" rel="noreferrer" className="inline-flex min-w-0 flex-1 items-center gap-2 underline-offset-4 hover:underline">
          <FileText className="size-4 shrink-0" /><span className="truncate">{name ?? t('uploadedFile')}</span>
        </a>
      ) : <span className="flex-1 text-muted-foreground">{t('noFile')}</span>}
      {!disabled ? (
        <>
          <input ref={ref} id={id} type="file" accept={ACCEPT_ATTR[accept ?? 'PDF_IMAGE']} className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setBusy(true);
            try {
              const meta = await upload(f);
              setName(meta.originalName);
              onChange(meta.id);
            } catch (err) {
              toast.error(err instanceof ApiError ? err.message : t('uploadFailed'));
            } finally {
              setBusy(false);
            }
          }} />
          <button type="button" className="inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline" onClick={() => ref.current?.click()} disabled={busy}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Paperclip className="size-3.5" />}{value ? t('replace') : t('upload')}
          </button>
          {value ? <button type="button" aria-label={t('remove')} onClick={() => { onChange(undefined); setName(null); }}><X className="size-3.5" /></button> : null}
        </>
      ) : null}
    </div>
  );
}

/** Read-only display of one answer. */
function ValueView({ field, value }: { field: FormField; value: unknown }) {
  const t = useTranslations('formRenderer');
  const locale = useLocale();
  const ids = field.type === 'master' ? (Array.isArray(value) ? (value as string[]) : value ? [value as string] : []) : [];
  const masters = useMasterLabels(field.masterType, ids);
  if (value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)) return <span className="text-muted-foreground">—</span>;
  switch (field.type) {
    case 'select':
    case 'radio': {
      const o = field.options?.find((x) => x.value === value);
      return <span>{o ? optLabel(o, locale) : String(value)}</span>;
    }
    case 'multiselect':
      return <span>{(value as string[]).map((v) => { const o = field.options?.find((x) => x.value === v); return o ? optLabel(o, locale) : v; }).join(', ')}</span>;
    case 'checkbox':
      return <span>{value ? t('yes') : t('no')}</span>;
    case 'master':
      return <span>{ids.map((id) => { const o = masters.data?.find((x) => x.id === id); return o ? optionLabel(o, locale) : '…'; }).join(', ')}</span>;
    case 'file':
      return <a href={`/api/files/${value}/content`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 underline underline-offset-4"><FileText className="size-4" />{t('openFile')}</a>;
    case 'textarea':
      return <span className="whitespace-pre-wrap">{String(value)}</span>;
    default:
      return <span>{String(value)}</span>;
  }
}

/**
 * Renders a form built in the form builder. Each field is editable or read-only according to `editable`;
 * `hidden` removes fields, `highlight` marks fields the applicant was asked to fix.
 */
export function FormRenderer({
  schema, values, onChange, errors = {}, editable = () => true, hidden = [], highlight = [], idPrefix = 'f',
}: {
  schema: FormSchema;
  values: FormValues;
  onChange?: (key: string, value: unknown) => void;
  errors?: Record<string, string>;
  editable?: (key: string) => boolean;
  hidden?: string[];
  highlight?: string[];
  idPrefix?: string;
}) {
  const t = useTranslations('formRenderer');
  const locale = useLocale();

  const control = (f: FormField) => {
    const id = `${idPrefix}-${f.key}`;
    const v = values[f.key];
    const set = (x: unknown) => onChange?.(f.key, x);
    const invalid = !!errors[f.key];
    const disabled = !onChange;
    switch (f.type) {
      case 'textarea':
        return <Textarea id={id} rows={4} value={(v as string) ?? ''} placeholder={f.placeholder} aria-invalid={invalid || undefined} onChange={(e) => set(e.target.value)} disabled={disabled} />;
      case 'number':
        return <Input id={id} type="number" inputMode="decimal" value={(v as number | string) ?? ''} min={f.validation?.min} max={f.validation?.max} aria-invalid={invalid || undefined} onChange={(e) => set(e.target.value === '' ? undefined : Number(e.target.value))} disabled={disabled} />;
      case 'date':
        return <Input id={id} type="date" value={(v as string) ?? ''} aria-invalid={invalid || undefined} onChange={(e) => set(e.target.value || undefined)} disabled={disabled} />;
      case 'email':
      case 'phone':
      case 'text':
        return <Input id={id} type={f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : 'text'} dir={f.type === 'text' ? undefined : 'ltr'} value={(v as string) ?? ''} placeholder={f.placeholder} aria-invalid={invalid || undefined} onChange={(e) => set(e.target.value)} disabled={disabled} />;
      case 'select':
        return (
          <Select value={(v as string) ?? ''} onValueChange={set} disabled={disabled}>
            <SelectTrigger id={id} aria-invalid={invalid || undefined}><SelectValue placeholder={t('choose')} /></SelectTrigger>
            <SelectContent>{f.options?.map((o) => <SelectItem key={o.value} value={o.value}>{optLabel(o, locale)}</SelectItem>)}</SelectContent>
          </Select>
        );
      case 'radio':
        return (
          <div role="radiogroup" className="flex flex-wrap gap-x-5 gap-y-2 pt-1">
            {f.options?.map((o) => (
              <label key={o.value} className="inline-flex items-center gap-2 text-sm">
                <input type="radio" name={id} className="size-4 accent-foreground" checked={v === o.value} onChange={() => set(o.value)} disabled={disabled} />
                {optLabel(o, locale)}
              </label>
            ))}
          </div>
        );
      case 'multiselect': {
        const arr = (v as string[]) ?? [];
        return (
          <div className="grid gap-2 pt-1 sm:grid-cols-2">
            {f.options?.map((o) => (
              <label key={o.value} className="inline-flex items-center gap-2 text-sm">
                <Checkbox checked={arr.includes(o.value)} disabled={disabled} onCheckedChange={(c) => set(c ? [...arr, o.value] : arr.filter((x) => x !== o.value))} />
                {optLabel(o, locale)}
              </label>
            ))}
          </div>
        );
      }
      case 'checkbox':
        return (
          <label className="inline-flex items-center gap-2 pt-1 text-sm">
            <Checkbox id={id} checked={!!v} disabled={disabled} onCheckedChange={(c) => set(!!c)} />
            {tr(locale, f.help, f.helpAr) || t('yes')}
          </label>
        );
      case 'master':
        return <MasterPicker id={id} type={f.masterType!} value={v as string | string[] | undefined} multiple={f.multiple} invalid={invalid} disabled={disabled} onChange={set} />;
      case 'file':
        return <FileInput id={id} value={v as string | undefined} invalid={invalid} disabled={disabled} onChange={set} accept={f.accept} />;
      default:
        return null;
    }
  };

  return (
    <div className="space-y-8">
      {schema.sections.map((s) => {
        const fields = s.fields.filter((f) => !hidden.includes(f.key) && isVisible(f, values));
        if (!fields.length) return null;
        return (
          <section key={s.key}>
            <h3 className="mb-1 text-sm font-semibold uppercase tracking-wider">{tr(locale, s.title, s.titleAr)}</h3>
            {s.description ? <p className="mb-3 text-sm text-muted-foreground">{s.description}</p> : <div className="mb-3" />}
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {fields.map((f) => {
                if (f.type === 'info') {
                  return (
                    <div key={f.key} className="flex gap-2 rounded-md border border-dashed p-3 text-sm sm:col-span-2">
                      <Info className="mt-0.5 size-4 shrink-0" />
                      <div><p className="font-medium">{tr(locale, f.label, f.labelAr)}</p>{f.help ? <p className="text-muted-foreground">{tr(locale, f.help, f.helpAr)}</p> : null}</div>
                    </div>
                  );
                }
                const canEdit = !!onChange && editable(f.key);
                const marked = highlight.includes(f.key);
                return (
                  <div key={f.key} className={cn(f.width !== 'half' && 'sm:col-span-2', marked && 'rounded-md border-2 border-foreground p-3')}>
                    <Label htmlFor={`${idPrefix}-${f.key}`} className="mb-1.5">
                      {tr(locale, f.label, f.labelAr)}
                      {f.required && canEdit ? <span aria-hidden>*</span> : null}
                      {marked ? <span className="rounded bg-primary px-1.5 text-[10px] uppercase text-primary-foreground">{t('needsUpdate')}</span> : null}
                    </Label>
                    {canEdit ? control(f) : <div className="min-h-9 py-1.5 text-sm"><ValueView field={f} value={values[f.key]} /></div>}
                    {errors[f.key] ? <p className="mt-1.5 text-xs font-semibold text-destructive">{errors[f.key]}</p> : canEdit && f.help && f.type !== 'checkbox' ? <p className="mt-1.5 text-xs text-muted-foreground">{tr(locale, f.help, f.helpAr)}</p> : null}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Keeps only answers for visible fields, like the server does. */
export function visibleValues(schema: FormSchema, values: FormValues): FormValues {
  const out: FormValues = {};
  for (const f of schema.sections.flatMap((s) => s.fields)) {
    if (f.type === 'info' || !isVisible(f, out)) continue;
    if (values[f.key] !== undefined) out[f.key] = values[f.key];
  }
  return out;
}

export function fieldErrorsOf(e: unknown): Record<string, string> {
  if (e instanceof ApiError && e.body && typeof e.body === 'object' && 'fieldErrors' in e.body) return (e.body as { fieldErrors: Record<string, string> }).fieldErrors;
  return {};
}
