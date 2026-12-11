'use client';
import { X } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';

/** Edits a list of short strings (field keys, template codes). Suggestions appear as a datalist. */
export function ChipsInput({ value, onChange, suggestions = [], placeholder, disabled, id }: { value: string[]; onChange: (v: string[]) => void; suggestions?: { value: string; label?: string }[]; placeholder?: string; disabled?: boolean; id?: string }) {
  const [text, setText] = useState('');
  const listId = `${id ?? 'chips'}-list`;
  const add = (raw: string) => {
    const v = raw.trim();
    if (v && !value.includes(v)) onChange([...value, v]);
    setText('');
  };
  const labelOf = (v: string) => suggestions.find((s) => s.value === v)?.label;
  return (
    <div className={cn('flex min-h-9 flex-wrap items-center gap-1 rounded-md border border-input bg-background px-2 py-1', disabled && 'opacity-60')}>
      {value.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs">
          <span className="font-mono">{v}</span>
          {labelOf(v) ? <span className="text-muted-foreground">{labelOf(v)}</span> : null}
          {!disabled ? <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))}><X className="size-3" /></button> : null}
        </span>
      ))}
      {!disabled ? (
        <>
          <input
            id={id}
            list={listId}
            value={text}
            placeholder={value.length ? '' : placeholder}
            onChange={(e) => {
              const v = e.target.value;
              if (suggestions.some((s) => s.value === v)) add(v);
              else setText(v);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); }
              if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
            }}
            onBlur={() => text && add(text)}
            className="h-7 min-w-24 flex-1 bg-transparent text-sm outline-none"
          />
          <datalist id={listId}>{suggestions.filter((s) => !value.includes(s.value)).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</datalist>
        </>
      ) : null}
    </div>
  );
}
