'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, Trash2, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { use, useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/field';
import { PageHeader } from '@/components/common/page-header';
import { ErrorBlock, FormAlert, LoadingBlock } from '@/components/common/states';
import { CompanyStatus } from '@/components/common/status';
import { useMe } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { api, fileUrl } from '@/lib/api';
import { localName, useFormat } from '@/lib/format';
import type { CompanyDetail, CompanyRole, CompanyUser } from '@/lib/types';

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="grid grid-cols-[160px_1fr] gap-3 py-1.5 text-sm"><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 break-words">{v || '—'}</dd></div>
);

function Users({ company }: { company: CompanyDetail }) {
  const t = useTranslations('company.users');
  const tr = useTranslations('companyRoles');
  const me = useMe();
  const qc = useQueryClient();
  const { date } = useFormat();
  const canManage = company.role !== 'MEMBER';
  const [inviting, setInviting] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<CompanyRole>('MEMBER');
  const [removing, setRemoving] = useState<CompanyUser | null>(null);
  const users = useQuery({ queryKey: ['company-users', company.id], queryFn: () => api<CompanyUser[]>(`/portal/companies/${company.id}/users`) });
  const invite = useMutation({
    mutationFn: () => api(`/portal/companies/${company.id}/users`, { method: 'POST', json: { email: email.trim(), role } }),
    onSuccess: () => { toast.success(t('invited', { email })); setInviting(false); setEmail(''); void qc.invalidateQueries({ queryKey: ['company-users', company.id] }); },
  });
  const remove = useMutation({
    mutationFn: (u: CompanyUser) => api(`/portal/companies/${company.id}/users/${u.id}`, { method: 'DELETE' }),
    onSuccess: () => { toast.success(t('removed')); setRemoving(null); void qc.invalidateQueries({ queryKey: ['company-users', company.id] }); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div>
          <CardTitle>{t('title')}</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">{t('subtitle')}</p>
        </div>
        {canManage ? <Button size="sm" onClick={() => { invite.reset(); setInviting(true); }}><UserPlus />{t('invite')}</Button> : null}
      </CardHeader>
      {users.isPending ? <CardContent><LoadingBlock rows={2} /></CardContent> : users.isError ? <CardContent><ErrorBlock error={users.error} /></CardContent> : (
        <ul className="divide-y">
          {users.data.map((u) => (
            <li key={u.id} className="flex items-center gap-3 px-5 py-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{u.customer ? `${u.customer.firstName} ${u.customer.lastName}` : u.invitedEmail}{u.customer?.id === me.id ? ` (${t('you')})` : ''}</span>
                <span className="block text-xs text-muted-foreground">{u.customer?.email ?? t('pending')} · {t('since', { date: date(u.createdAt) })}</span>
              </span>
              <Badge variant={u.role === 'OWNER' ? 'default' : 'outline'}>{tr(u.role)}</Badge>
              {u.pending ? <Badge variant="dashed">{t('invitedBadge')}</Badge> : null}
              {canManage && u.customer?.id !== me.id ? (
                <Button variant="ghost" size="icon-sm" aria-label={t('remove')} onClick={() => setRemoving(u)}><Trash2 /></Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={inviting} onOpenChange={setInviting}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('inviteTitle')}</DialogTitle>
            <DialogDescription>{t('inviteBody', { company: company.name })}</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); invite.mutate(); }}>
            <Field label={t('email')} htmlFor="inv-email">
              <Input id="inv-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label={t('role')} htmlFor="inv-role" hint={t(`roleHint.${role}`)}>
              <NativeSelect id="inv-role" value={role} onChange={(e) => setRole(e.target.value as CompanyRole)}>
                <option value="MEMBER">{tr('MEMBER')}</option>
                <option value="ADMIN">{tr('ADMIN')}</option>
                {company.role === 'OWNER' ? <option value="OWNER">{tr('OWNER')}</option> : null}
              </NativeSelect>
            </Field>
            <FormAlert>{invite.error?.message}</FormAlert>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInviting(false)}>{t('cancel')}</Button>
              <Button type="submit" disabled={invite.isPending}>{t('send')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}
        title={t('removeTitle')} description={t('removeBody', { name: removing?.customer?.email ?? removing?.invitedEmail ?? '' })}
        confirmLabel={t('remove')} cancelLabel={t('cancel')} busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </Card>
  );
}

export default function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('company');
  const tw = useTranslations('wizard');
  const tr = useTranslations('roles');
  const locale = useLocale();
  const { date, aed } = useFormat();
  const q = useQuery({ queryKey: ['company', id], queryFn: () => api<CompanyDetail>(`/portal/companies/${id}`) });
  if (q.isPending) return <LoadingBlock rows={6} />;
  if (q.isError) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data;

  return (
    <>
      <PageHeader
        back={{ href: '/companies', label: t('back') }}
        title={c.name}
        description={c.licenceNumber ? t('licence', { number: c.licenceNumber }) : t('inFormation')}
        actions={<><CompanyStatus status={c.status} /><Link href={`/requests?companyId=${c.id}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>{t('requests')}</Link></>}
      />
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">{t('tabs.overview')}</TabsTrigger>
          <TabsTrigger value="people">{t('tabs.people')}</TabsTrigger>
          <TabsTrigger value="documents">{t('tabs.documents')}</TabsTrigger>
          <TabsTrigger value="users">{t('tabs.users')}</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>{t('licenceTitle')}</CardTitle></CardHeader>
              <CardContent>
                <dl>
                  <Row k={t('licenceNumber')} v={c.licenceNumber} />
                  <Row k={t('licenceType')} v={c.licenceType?.toLowerCase()} />
                  <Row k={t('issueDate')} v={c.issueDate ? date(c.issueDate) : null} />
                  <Row k={t('expiryDate')} v={c.expiryDate ? date(c.expiryDate) : null} />
                  <Row k={t('legalForm')} v={c.legalForm ? localName(locale, c.legalForm) : null} />
                  <Row k={t('package')} v={c.package ? localName(locale, c.package) : null} />
                </dl>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>{t('detailsTitle')}</CardTitle></CardHeader>
              <CardContent>
                <dl>
                  {c.nameAr ? <Row k={t('nameAr')} v={<span dir="rtl">{c.nameAr}</span>} /> : null}
                  <Row k={t('capital')} v={c.shareCapital ? `${aed(c.shareCapital)}${c.shareCount ? ` · ${t('shares', { count: c.shareCount })}` : ''}` : null} />
                  <Row k={t('visas')} v={String(c.visaQuota)} />
                  <Row k={t('card')} v={c.establishmentCard ? t('yes') : t('no')} />
                  <Row k={t('office')} v={c.officeType ? tw(`office.types.${c.officeType}.title`) : null} />
                  <Row k={t('contact')} v={[c.email, c.phone].filter(Boolean).join(' · ')} />
                </dl>
              </CardContent>
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader><CardTitle>{t('activities')}</CardTitle></CardHeader>
              <ul className="divide-y">
                {c.activities.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                    <span>{localName(locale, a)} <span className="text-muted-foreground">({a.code})</span></span>
                    {a.isPrimary ? <Badge>{t('primary')}</Badge> : null}
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </TabsContent>
        <TabsContent value="people">
          <Card>
            <ul className="divide-y">
              {c.people.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{p.name}</span>
                    <span className="block text-xs text-muted-foreground">{[p.country, p.sharePercent ? t('owns', { percent: p.sharePercent }) : null].filter(Boolean).join(' · ')}</span>
                  </span>
                  {p.roles.map((r) => <Badge key={r} variant="outline">{tr(r)}</Badge>)}
                </li>
              ))}
            </ul>
          </Card>
        </TabsContent>
        <TabsContent value="documents">
          <Card>
            {c.documents.length ? (
              <ul className="divide-y">
                {c.documents.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 px-5 py-3">
                    <FileText className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{d.name}</span>
                      <span className="block text-xs text-muted-foreground">{d.requestNumber} · {date(d.createdAt)}{d.verifyCode ? ` · ${d.verifyCode}` : ''}</span>
                    </span>
                    <a href={fileUrl(d.fileId)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline', size: 'sm' })}><Download />{t('download')}</a>
                  </li>
                ))}
              </ul>
            ) : <CardContent><p className="text-sm text-muted-foreground">{t('noDocuments')}</p></CardContent>}
          </Card>
        </TabsContent>
        <TabsContent value="users"><Users company={c} /></TabsContent>
      </Tabs>
    </>
  );
}
