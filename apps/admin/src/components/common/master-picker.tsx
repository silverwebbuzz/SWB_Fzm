'use client';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronsUpDown, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Popover as PopoverPrimitive } from 'radix-ui';
import { useState } from 'react';
import { api, qs } from '@/lib/api';
import type { MasterOption } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';
import { cn } from '@/lib/utils';

export const optionLabel = (o: MasterOption, locale: string) => (locale === 'ar' && o.nameAr ? o.nameAr : o.name);

/** Resolves item ids of a master type to their names. */
export function useMasterLabels(type: string | undefined, ids: string[]) {
  const key = [...ids].sort().join(',');
  return useQuery({
    queryKey: ['master-options', type, 'ids', key],
    queryFn: () => api<MasterOption[]>(`/masters/${type}/options${qs({ ids: key })}`),
    enabled: !!type && ids.length > 0,
    staleTime: 5 * 60_000,
  });
}

/** Searchable picker for master data (activities, countries …). Single or multiple. */
export function MasterPicker({
  type, value, onChange, multiple, disabled, invalid, id,
}: {
  type: string;
  value: string | string[] | undefined;
  onChange: (v: string | string[] | undefined) => void;
  multiple?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  id?: string;
}) {
  const t = useTranslations('formRenderer');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const q = useDebounced(search, 200);
  const selected = Array.isArray(value) ? value : value ? [value] : [];
  const labels = useMasterLabels(type, selected);
  const options = useQuery({
    queryKey: ['master-options', type, q],
    queryFn: () => api<MasterOption[]>(`/masters/${type}/options${qs({ search: q })}`),
    enabled: open,
    staleTime: 60_000,
  });
  const nameOf = (id: string) => {
    const o = labels.data?.find((x) => x.id === id) ?? options.data?.find((x) => x.id === id);
    return o ? optionLabel(o, locale) : '…';
  };
  const toggle = (id: string) => {
    if (!multiple) {
      onChange(id);
      setOpen(false);
      return;
    }
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild disabled={disabled}>
        <button
          id={id}
          type="button"
          aria-invalid={invalid || undefined}
          className="flex min-h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-1.5 text-start text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50 aria-invalid:border-2 aria-invalid:border-destructive"
        >
          <span className="flex min-w-0 flex-1 flex-wrap gap-1">
            {selected.length === 0 ? <span className="text-muted-foreground">{t('choose')}</span> : multiple ? (
              selected.map((s) => (
                <span key={s} className="inline-flex items-center gap-1 rounded border px-1.5 text-xs">
                  {nameOf(s)}
                  {!disabled ? <X className="size-3" onClick={(e) => { e.stopPropagation(); toggle(s); }} /> : null}
                </span>
              ))
            ) : <span className="truncate">{nameOf(selected[0])}</span>}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-60" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content align="start" sideOffset={4} className="z-50 w-[var(--radix-popover-trigger-width)] min-w-64 rounded-lg border bg-popover p-1 shadow-md">
          <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('search')} className="mb-1 h-8 w-full rounded-md border bg-transparent px-2 text-sm outline-none" />
          <ul className="max-h-64 overflow-y-auto">
            {options.isPending ? <li className="px-2 py-1.5 text-sm text-muted-foreground">{t('loading')}</li> : null}
            {options.data?.length === 0 ? <li className="px-2 py-1.5 text-sm text-muted-foreground">{t('noMatches')}</li> : null}
            {options.data?.map((o) => (
              <li key={o.id}>
                <button type="button" onClick={() => toggle(o.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-accent">
                  <Check className={cn('size-4 shrink-0', selected.includes(o.id) ? 'opacity-100' : 'opacity-0')} />
                  <span className="flex-1 truncate">{optionLabel(o, locale)}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">{o.code}</span>
                </button>
              </li>
            ))}
          </ul>
          {!multiple && selected.length ? (
            <button type="button" onClick={() => { onChange(undefined); setOpen(false); }} className="mt-1 w-full rounded-md border-t px-2 py-1.5 text-start text-xs text-muted-foreground hover:bg-accent">{t('clear')}</button>
          ) : null}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
