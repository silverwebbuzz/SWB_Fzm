'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ApiError } from '@/lib/api';
import type { Page, Service } from '@/lib/types';

/** Starts a request: as a test run of a service, or on behalf of a customer. */
export function NewRequestDialog({ open, onOpenChange, serviceId }: { open: boolean; onOpenChange: (o: boolean) => void; serviceId?: string }) {
  const t = useTranslations('work');
  const router = useRouter();
  const can = useCan();
  const [service, setService] = useState(serviceId ?? '');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const services = useQuery({ queryKey: ['services', 'picker'], queryFn: () => api<Page<Service>>('/services?pageSize=100'), enabled: open && !serviceId && can('services.view') });
  const create = useMutation({
    mutationFn: () => api<{ id: string }>('/requests', { method: 'POST', json: { serviceId: serviceId ?? service, applicantName: name, applicantEmail: email || undefined } }),
    onSuccess: (r) => { onOpenChange(false); router.push(`/requests/${r.id}`); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t('error')),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('newRequest')}</DialogTitle><DialogDescription>{t('newRequestBody')}</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          {!serviceId ? (
            <Field label={t('col.service')}>
              <Select value={service} onValueChange={setService}>
                <SelectTrigger><SelectValue placeholder={t('chooseService')} /></SelectTrigger>
                <SelectContent>
                  {services.data?.items.filter((s) => s.processId).map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}{s.active ? '' : ` · ${t('testOnly')}`}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          <Field label={t('applicantName')} htmlFor="an"><Input id="an" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} /></Field>
          <Field label={t('applicantEmail')} htmlFor="ae" hint={t('applicantEmailHint')}><Input id="ae" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('cancel')}</Button>
            <Button type="submit" disabled={create.isPending || !(serviceId ?? service) || name.trim().length < 2}>{t('startDraft')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

