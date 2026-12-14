'use client';
import { FileCheck2, Loader2, Upload, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, fileUrl, upload, type UploadedFile } from '@/lib/api';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@/lib/utils';

const MAX = 10 * 1024 * 1024;

/** Uploads one file straight away and keeps its id. Shows the file already chosen, if any. */
export function FileInput({ value, onChange, accept = 'application/pdf,image/jpeg,image/png,image/webp', invalid, id, disabled }: {
  value?: string; onChange: (id: string | undefined) => void; accept?: string; invalid?: boolean; id?: string; disabled?: boolean;
}) {
  const t = useTranslations('files');
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<UploadedFile | null>(null);
  const meta = useQuery({ queryKey: ['file', value], queryFn: () => api<UploadedFile>(`/portal/files/${value}`), enabled: !!value && fresh?.id !== value, staleTime: Infinity });
  const current = value ? (fresh?.id === value ? fresh : meta.data) : null;

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.size > MAX) return setError(t('tooBig'));
    setBusy(true);
    try {
      const f = await upload(file);
      setFresh(f);
      onChange(f.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('failed'));
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = '';
    }
  }

  return (
    <div>
      <div className={cn('flex min-h-11 items-center gap-3 rounded-md border border-dashed px-3 py-2', invalid && 'border-2 border-solid border-destructive')}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : current ? <FileCheck2 className="size-4" /> : <Upload className="size-4 text-muted-foreground" />}
        <span className="min-w-0 flex-1 truncate text-sm">
          {busy ? t('uploading') : current ? <a href={fileUrl(current.id)} target="_blank" rel="noreferrer" className="underline underline-offset-4">{current.originalName}</a> : value && meta.isPending ? '…' : <span className="text-muted-foreground">{t('none')}</span>}
        </span>
        {!disabled ? (
          <>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => ref.current?.click()}>{current ? t('replace') : t('choose')}</Button>
            {current ? <Button type="button" variant="ghost" size="icon-sm" aria-label={t('remove')} onClick={() => onChange(undefined)}><X /></Button> : null}
          </>
        ) : null}
        <input ref={ref} id={id} type="file" accept={accept} className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
      </div>
      {error ? <p className="mt-1.5 text-xs font-semibold text-destructive">{error}</p> : <p className="mt-1.5 text-xs text-muted-foreground">{t('hint')}</p>}
    </div>
  );
}
