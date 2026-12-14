'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Ban } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { FormAlert } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { ApiError, api } from '@/lib/api';
import type { RequestDetail } from '@/lib/types';

/** Lets the applicant ask staff to cancel an open request. Staff accept or decline it in the back office. */
export function CancelRequest({ request }: { request: RequestDetail }) {
  const t = useTranslations('request.cancel');
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const send = useMutation({
    mutationFn: () => api<RequestDetail>(`/portal/requests/${request.id}/cancellation`, { method: 'POST', json: { reason: reason.trim() } }),
    onSuccess: (r) => { qc.setQueryData(['request', request.id], r); toast.success(t('sent')); setOpen(false); setReason(''); },
  });
  const fieldError = send.error instanceof ApiError ? send.error.fieldErrors.reason : undefined;

  return (
    <>
      <Button variant="outline" className="w-full" onClick={() => { send.reset(); setOpen(true); }}><Ban />{t('button')}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('title', { number: request.number })}</DialogTitle>
            <DialogDescription>{t('body')}</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
            <Field label={t('reason')} htmlFor="cancel-reason" hint={t('reasonHint')} error={fieldError}>
              <Textarea id="cancel-reason" rows={4} required minLength={5} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <FormAlert>{fieldError ? null : send.error?.message}</FormAlert>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t('keep')}</Button>
              <Button type="submit" disabled={send.isPending || reason.trim().length < 5}>{t('send')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
