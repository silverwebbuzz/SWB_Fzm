'use client';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError } from '@/lib/api';

export const toCode = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^[^a-z]+/, '').slice(0, 60);

/** Create dialog for configuration items identified by a code and a name (forms, processes, services, templates). */
export function CreateDialog({
  open, onOpenChange, title, description, endpoint, hrefOf, choice,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  endpoint: string;
  hrefOf: (created: { id: string }) => string;
  /** One extra required select (category, channel). */
  choice?: { name: string; label: string; options: { value: string; label: string }[] };
}) {
  const t = useTranslations('config');
  const router = useRouter();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [extra, setExtra] = useState(choice?.options[0]?.value ?? '');
  const create = useMutation({
    mutationFn: () => api<{ id: string }>(endpoint, { method: 'POST', json: { name, code, ...(choice ? { [choice.name]: extra } : {}), ...(endpoint === '/templates' ? { body: extra === 'DOCUMENT' ? '<p>{{ applicant.name }}</p>' : 'Dear {{ applicant.name }},', subject: extra === 'EMAIL' ? name : undefined } : {}) } }),
    onSuccess: (r) => { onOpenChange(false); router.push(hrefOf(r)); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t('error')),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle>{description ? <DialogDescription>{description}</DialogDescription> : null}</DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <Field label={t('name')} htmlFor="cd-name"><Input id="cd-name" value={name} required minLength={2} onChange={(e) => { setName(e.target.value); if (!codeTouched) setCode(toCode(e.target.value)); }} /></Field>
          <Field label={t('code')} htmlFor="cd-code" hint={t('codeHint')}><Input id="cd-code" dir="ltr" className="font-mono" value={code} required pattern="[a-z][a-z0-9_]{2,59}" onChange={(e) => { setCode(e.target.value); setCodeTouched(true); }} /></Field>
          {choice ? (
            <Field label={choice.label}>
              <Select value={extra} onValueChange={setExtra}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{choice.options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('cancel')}</Button>
            <Button type="submit" disabled={create.isPending}>{t('create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Version picker + status for forms and processes. */
export function VersionBadge({ status }: { status: 'DRAFT' | 'PUBLISHED' | 'RETIRED' }) {
  const t = useTranslations('config.versionStatus');
  const cls = status === 'PUBLISHED' ? 'bg-primary text-primary-foreground border-transparent' : status === 'DRAFT' ? 'border-dashed border-foreground/60' : 'bg-muted text-muted-foreground border-transparent';
  return <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${cls}`}>{t(status)}</span>;
}
