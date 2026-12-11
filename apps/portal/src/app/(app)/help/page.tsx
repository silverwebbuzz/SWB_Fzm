'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ExternalLink, Mail, Phone } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { PageHeader } from '@/components/common/page-header';
import { ErrorBlock, FormAlert, LoadingBlock } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { api, ApiError } from '@/lib/api';
import { localName } from '@/lib/format';
import type { Help } from '@/lib/types';

function Enquiry({ types }: { types: Help['enquiryTypes'] }) {
  const t = useTranslations('help.enquiry');
  const locale = useLocale();
  const [typeId, setTypeId] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const send = useMutation({
    mutationFn: () => api('/portal/enquiries', { method: 'POST', json: { enquiryTypeId: typeId, subject: subject.trim(), message: message.trim() } }),
    onSuccess: () => { toast.success(t('sent')); setSubject(''); setMessage(''); setTypeId(''); },
  });
  const fe = send.error instanceof ApiError ? send.error.fieldErrors : {};
  return (
    <Card>
      <CardHeader><CardTitle>{t('title')}</CardTitle><p className="text-sm text-muted-foreground">{t('subtitle')}</p></CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
          <Field label={t('topic')} htmlFor="enq-type" error={fe.enquiryTypeId}>
            <NativeSelect id="enq-type" required value={typeId} onChange={(e) => setTypeId(e.target.value)}>
              <option value="">{t('choose')}</option>
              {types.map((x) => <option key={x.id} value={x.id}>{localName(locale, x)}</option>)}
            </NativeSelect>
          </Field>
          <Field label={t('subject')} htmlFor="enq-subject" error={fe.subject}><Input id="enq-subject" required minLength={3} maxLength={160} value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
          <Field label={t('message')} htmlFor="enq-msg" error={fe.message} hint={t('messageHint')}><Textarea id="enq-msg" required minLength={10} maxLength={4000} rows={5} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
          <FormAlert>{send.error && !Object.keys(fe).length ? send.error.message : null}</FormAlert>
          <Button type="submit" disabled={send.isPending}>{t('send')}</Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default function HelpPage() {
  const t = useTranslations('help');
  const locale = useLocale();
  const q = useQuery({ queryKey: ['help'], queryFn: () => api<Help>('/portal/help'), staleTime: 5 * 60_000 });
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      {q.isPending ? <LoadingBlock /> : q.isError ? <ErrorBlock error={q.error} onRetry={() => q.refetch()} /> : (
        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          <div className="space-y-6">
            <section>
              <h2 className="mb-3 text-sm font-semibold">{t('faqs')}</h2>
              {q.data.faqs.length ? q.data.faqs.map((cat) => (
                <div key={cat.id} className="mb-5">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{localName(locale, cat)}</p>
                  <div className="divide-y rounded-xl border">
                    {cat.items.map((f) => (
                      <details key={f.id} className="group px-5 py-3">
                        <summary className="cursor-pointer list-none text-sm font-medium marker:hidden">
                          <span className="flex items-center justify-between gap-3">{locale === 'ar' && f.questionAr ? f.questionAr : f.question}<span className="text-muted-foreground transition-transform group-open:rotate-45">+</span></span>
                        </summary>
                        <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{locale === 'ar' && f.answerAr ? f.answerAr : f.answer}</p>
                      </details>
                    ))}
                  </div>
                </div>
              )) : <p className="text-sm text-muted-foreground">{t('noFaqs')}</p>}
            </section>
            {q.data.tutorials.length ? (
              <section>
                <h2 className="mb-3 text-sm font-semibold">{t('tutorials')}</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {q.data.tutorials.map((tu) => (
                    <div key={tu.id} className="rounded-xl border p-4">
                      <p className="text-xs text-muted-foreground">{tu.category}</p>
                      <p className="font-medium">{localName(locale, tu)}</p>
                      {tu.description ? <p className="mt-1 text-sm text-muted-foreground">{tu.description}</p> : null}
                      {tu.url ? <a href={tu.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm underline underline-offset-4">{t('open')}<ExternalLink className="size-3.5" /></a> : null}
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
          <div className="space-y-6">
            <Enquiry types={q.data.enquiryTypes} />
            {q.data.contacts.length ? (
              <Card>
                <CardHeader><CardTitle>{t('contacts')}</CardTitle></CardHeader>
                <ul className="divide-y">
                  {q.data.contacts.map((c) => (
                    <li key={c.id} className="space-y-1 px-5 py-3 text-sm">
                      <p className="font-medium">{c.name}</p>
                      {c.department ? <p className="text-xs text-muted-foreground">{c.department}</p> : null}
                      {c.email ? <a href={`mailto:${c.email}`} className="flex items-center gap-2 underline-offset-4 hover:underline"><Mail className="size-3.5" />{c.email}</a> : null}
                      {c.phone ? <a href={`tel:${c.phone}`} className="flex items-center gap-2 underline-offset-4 hover:underline"><Phone className="size-3.5" />{c.phone}</a> : null}
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
            {q.data.bank.iban ? (
              <Card>
                <CardHeader><CardTitle>{t('bank')}</CardTitle></CardHeader>
                <CardContent>
                  <dl className="space-y-1 text-sm">
                    <div><dt className="text-xs text-muted-foreground">{t('bankName')}</dt><dd>{q.data.bank.name}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">{t('accountName')}</dt><dd>{q.data.bank.accountName}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">IBAN</dt><dd className="font-mono">{q.data.bank.iban}</dd></div>
                    {q.data.bank.swift ? <div><dt className="text-xs text-muted-foreground">SWIFT</dt><dd className="font-mono">{q.data.bank.swift}</dd></div> : null}
                    {q.data.bank.trn ? <div><dt className="text-xs text-muted-foreground">{t('trn')}</dt><dd className="font-mono">{q.data.bank.trn}</dd></div> : null}
                  </dl>
                </CardContent>
              </Card>
            ) : null}
          </div>
        </div>
      )}
    </>
  );
}
